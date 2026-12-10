"""Upload a finished ZIP to the file-transfer station (FastDFS storage over SSH).

Configuration is read from the file-transfer page .env (SSH host / remote
directory / public URL base). The SSH and sudo passwords are entered in the
upload-settings dialog and stored encrypted (Windows DPAPI) in the local SQLite
settings table.
"""

from __future__ import annotations

import os
import posixpath
import threading
import uuid
from pathlib import Path
from typing import Any, Callable
from urllib.parse import quote

import paramiko

from . import secure_store
from .db import store

DEFAULT_ENV_FILE = Path(r"E:\web-build\file-transfer-page\.env")
KNOWN_HOSTS = Path.home() / ".file-transfer-page" / "known_hosts"
KEY_SSH_PASSWORD = "transfer_ssh_password"
KEY_SUDO_PASSWORD = "transfer_sudo_password"

_state_lock = threading.Lock()
_transfer_progress: dict[str, int] = {}


def get_transfer_progress(run_id: str) -> int | None:
    with _state_lock:
        return _transfer_progress.get(run_id)


class TransferError(RuntimeError):
    pass


class _RememberHostKey(paramiko.MissingHostKeyPolicy):
    def __init__(self, known_hosts_path: Path):
        self.known_hosts_path = known_hosts_path

    def missing_host_key(self, client, hostname, key) -> None:
        self.known_hosts_path.parent.mkdir(parents=True, exist_ok=True)
        client.get_host_keys().add(hostname, key.get_name(), key)
        client.save_host_keys(str(self.known_hosts_path))


def _load_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def _env_file() -> Path:
    return Path(os.environ.get("PACKFORGE_TRANSFER_ENV") or DEFAULT_ENV_FILE)


def _config() -> dict[str, str]:
    return _load_env_file(_env_file())


def _stored_password(key: str) -> str:
    raw = store.get_settings().get(key, "")
    if not raw:
        return ""
    try:
        return secure_store.unprotect(raw)
    except Exception:  # noqa: BLE001 - undecryptable values count as missing
        return ""


def _key_path(config: dict[str, str]) -> str:
    return os.path.expanduser(config.get("SSH_PRIVATE_KEY", "").strip())


def _ssh_password(config: dict[str, str]) -> str:
    return _stored_password(KEY_SSH_PASSWORD) or config.get("SSH_PASSWORD", "")


def _sudo_password(config: dict[str, str]) -> str:
    return _stored_password(KEY_SUDO_PASSWORD) or config.get("SUDO_PASSWORD", "")


def status() -> dict[str, Any]:
    config = _config()
    key_path = _key_path(config)
    has_key = bool(key_path) and os.path.isfile(key_path)
    info: dict[str, Any] = {
        "host": config.get("SSH_HOST", ""),
        "port": config.get("SSH_PORT", "22"),
        "username": config.get("SSH_USERNAME", ""),
        "remoteDirectory": config.get("REMOTE_DIRECTORY", ""),
        "publicUrlBase": config.get("PUBLIC_URL_BASE", ""),
        "hasSshPassword": bool(_ssh_password(config) or has_key),
        "hasSudoPassword": bool(_sudo_password(config)),
    }
    required = ("SSH_HOST", "SSH_USERNAME", "REMOTE_DIRECTORY", "PUBLIC_URL_BASE")
    missing = [name for name in required if not config.get(name)]
    if missing:
        return {
            **info,
            "available": False,
            "reason": f"文件中转站未配置：{_env_file()} 缺少 " + "、".join(missing),
        }
    if not info["hasSshPassword"]:
        return {
            **info,
            "available": False,
            "reason": "未填写 SSH 密码，请在上传设置中填写",
        }
    if not info["hasSudoPassword"]:
        return {
            **info,
            "available": False,
            "reason": "未填写 sudo 密码，请在上传设置中填写",
        }
    return {**info, "available": True, "reason": ""}


def save_credentials(payload: dict[str, Any]) -> dict[str, Any]:
    from .errors import ApiError

    config = _config()
    if not config.get("SSH_HOST") or not config.get("SSH_USERNAME"):
        raise ApiError(400, "文件中转站未配置：缺少 SSH_HOST 或 SSH_USERNAME")
    values: dict[str, str] = {}
    ssh_password = str(payload.get("sshPassword") or "").strip()
    sudo_password = str(payload.get("sudoPassword") or "").strip()
    try:
        if ssh_password:
            values[KEY_SSH_PASSWORD] = secure_store.protect(ssh_password)
        if sudo_password:
            values[KEY_SUDO_PASSWORD] = secure_store.protect(sudo_password)
    except OSError as error:
        raise ApiError(400, f"加密保存失败：{error}") from error
    if values:
        store.set_settings(values)
    return status()


def _connect(config: dict[str, str]) -> paramiko.SSHClient:
    client = paramiko.SSHClient()
    if KNOWN_HOSTS.exists():
        client.load_host_keys(str(KNOWN_HOSTS))
    client.set_missing_host_key_policy(_RememberHostKey(KNOWN_HOSTS))
    try:
        client.connect(
            hostname=config["SSH_HOST"],
            port=int(config.get("SSH_PORT", "22")),
            username=config["SSH_USERNAME"],
            key_filename=_key_path(config) or None,
            password=_ssh_password(config) or None,
            timeout=15,
            auth_timeout=15,
            banner_timeout=15,
            look_for_keys=False,
            allow_agent=False,
        )
    except (OSError, paramiko.SSHException) as error:
        client.close()
        raise TransferError(f"SSH 连接失败：{error}") from error
    return client


def _run(client: paramiko.SSHClient, command: str, stage: str, timeout: int = 90) -> str:
    stdin, stdout, stderr = client.exec_command(command, timeout=timeout)
    stdin.channel.shutdown_write()
    exit_status = stdout.channel.recv_exit_status()
    out = stdout.read().decode("utf-8", "replace").strip()
    err = stderr.read().decode("utf-8", "replace").strip()
    if exit_status != 0:
        raise TransferError(f"{stage}失败：{err or out or f'退出码 {exit_status}'}")
    return out


def _run_sudo(client: paramiko.SSHClient, command: str, password: str, stage: str) -> None:
    stdin, stdout, stderr = client.exec_command(
        f"sudo -S -p 'Password:' sh -c {_quote(command)}",
        timeout=120,
    )
    stdin.write(password + "\n")
    stdin.flush()
    stdin.channel.shutdown_write()
    exit_status = stdout.channel.recv_exit_status()
    out = stdout.read().decode("utf-8", "replace").strip()
    err = stderr.read().decode("utf-8", "replace").strip()
    if exit_status != 0:
        raise TransferError(f"{stage}失败：{err or out or f'退出码 {exit_status}'}")


def _quote(value: str) -> str:
    return "'" + value.replace("'", "'\"'\"'") + "'"


def _remote_exists(client: paramiko.SSHClient, path: str) -> bool:
    stdin, stdout, _ = client.exec_command(f"test -e {_quote(path)}", timeout=15)
    stdin.channel.shutdown_write()
    return stdout.channel.recv_exit_status() == 0


FDFS_MIN_FILENAME_LEN = 34  # nginx fastdfs-module rejects shorter names with 400


def _pick_name(client: paramiko.SSHClient, remote_dir: str, filename: str) -> str:
    stem, ext = posixpath.splitext(filename)
    extra = ""
    name = filename
    while _remote_exists(client, posixpath.join(remote_dir, name)):
        extra += "_" + uuid.uuid4().hex[:2]
        name = f"{stem}{extra}{ext}"
    missing = FDFS_MIN_FILENAME_LEN - len(name)
    if missing > 0:
        name = f"{stem}{extra}_{uuid.uuid4().hex[: max(missing - 1, 1)]}{ext}"
    return name


def _upload(
    config: dict[str, str],
    archive_path: str,
    filename: str,
    log: Callable[[str], None],
    progress: Callable[[int], None],
) -> str:
    remote_dir = config["REMOTE_DIRECTORY"].rstrip("/")
    max_mb = int(config.get("MAX_FILE_SIZE_MB", "3072") or "3072")
    size = os.path.getsize(archive_path)
    if size > max_mb * 1024 * 1024:
        raise TransferError(f"文件超过中转站上限：{max_mb} MB")

    client = _connect(config)
    temp_path = f"/tmp/packforge-{uuid.uuid4().hex}.zip"
    try:
        final_name = _pick_name(client, remote_dir, filename)
        final_path = posixpath.join(remote_dir, final_name)

        log(f"[packforge] 文件中转 · 正在上传 {format_size(size)} → {final_name}\n")

        def on_progress(transferred: int, total: int) -> None:
            if total > 0:
                progress(min(int(transferred * 100 / total), 100))

        with client.open_sftp() as sftp:
            sftp.put(archive_path, temp_path, callback=on_progress)

        _run_sudo(
            client,
            f"mkdir -p {_quote(remote_dir)} && "
            f"install -m 0644 -- {_quote(temp_path)} {_quote(final_path)}",
            _sudo_password(config),
            "写入中转目录",
        )
        return config["PUBLIC_URL_BASE"].rstrip("/") + "/" + quote(final_name)
    finally:
        try:
            _run(client, f"rm -f -- {_quote(temp_path)}", "清理临时文件", timeout=20)
        except Exception:  # noqa: BLE001 - best effort cleanup
            pass
        client.close()


def format_size(size: int) -> str:
    value = float(size)
    for unit in ("B", "KB", "MB", "GB"):
        if value < 1024 or unit == "GB":
            return f"{value:.1f} {unit}" if unit != "B" else f"{int(value)} B"
        value /= 1024
    return f"{value:.1f} GB"


def upload_archive(
    run_id: str,
    archive_path: str,
    archive_name: str,
    log: Callable[[str], None],
) -> str | None:
    """Upload the ZIP to the transfer station; returns an error message or None."""
    state = status()
    if not state["available"]:
        message = state["reason"]
        log(f"[packforge] 文件中转未执行 · {message}\n")
        return message
    if not os.path.isfile(archive_path):
        message = "ZIP 文件不存在，无法上传"
        log(f"[packforge] 文件中转未执行 · {message}\n")
        return message

    config = _config()
    log(f"\n[packforge] 正在上传文件中转 · {archive_name}\n")

    def update_progress(percent: int) -> None:
        with _state_lock:
            if run_id in _transfer_progress:
                _transfer_progress[run_id] = percent

    with _state_lock:
        _transfer_progress[run_id] = 0
    try:
        url = _upload(config, archive_path, archive_name, log, update_progress)
    except TransferError as error:
        log(f"[packforge] 文件中转上传失败 · {error}\n")
        return str(error)
    except Exception as error:  # noqa: BLE001 - surface any network failure
        log(f"[packforge] 文件中转上传失败 · {error}\n")
        return str(error)
    finally:
        with _state_lock:
            _transfer_progress.pop(run_id, None)

    store.set_run_transfer(run_id, url)
    log(f"[packforge] 文件中转上传完成 · {url}\n")
    return None
