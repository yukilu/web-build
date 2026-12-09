import os
import re
import threading
import urllib.parse
from typing import Any, Callable

from qiniu import Auth, put_file

from . import secure_store
from .db import iso_now, store
from .errors import ApiError

_state_lock = threading.Lock()
_active_uploads: set[str] = set()
_upload_progress: dict[str, int] = {}


def _config() -> dict[str, Any]:
    settings = store.get_settings()
    return {
        "ak": settings.get("qiniu_ak", ""),
        "sk": secure_store.read_setting(settings.get("qiniu_sk", "")),
        "bucket": settings.get("qiniu_bucket", ""),
        "domain": settings.get("qiniu_domain", ""),
        "prefix": settings.get("qiniu_prefix", ""),
    }


def _normalize_domain(value: str) -> str:
    domain = value.strip().rstrip("/")
    if not domain:
        raise ApiError(400, "请填写七牛云访问域名")
    if not re.match(r"^https?://", domain, re.IGNORECASE):
        domain = f"https://{domain}"
    parsed = urllib.parse.urlparse(domain)
    if not parsed.netloc:
        raise ApiError(400, "七牛云访问域名格式不正确")
    return domain


def _normalize_prefix(value: str) -> str:
    prefix = value.strip().strip("/")
    while "//" in prefix:
        prefix = prefix.replace("//", "/")
    if len(prefix) > 300:
        raise ApiError(400, "存储目录不能超过 300 个字符")
    return prefix


def status() -> dict[str, Any]:
    config = _config()
    return {
        "configured": bool(
            config["ak"]
            and config["sk"]
            and config["bucket"]
            and config["domain"]
        ),
        "ak": config["ak"],
        "bucket": config["bucket"],
        "domain": config["domain"],
        "prefix": config["prefix"],
        "hasSk": bool(config["sk"]),
    }


def save(payload: dict[str, Any]) -> dict[str, Any]:
    ak = str(payload.get("ak") or "").strip()
    sk = str(payload.get("sk") or "").strip()
    bucket = str(payload.get("bucket") or "").strip()
    domain = _normalize_domain(str(payload.get("domain") or ""))
    prefix = _normalize_prefix(str(payload.get("prefix") or ""))

    if not ak:
        raise ApiError(400, "请填写七牛云 AccessKey")
    if len(ak) > 200:
        raise ApiError(400, "AccessKey 长度不正确")
    if sk and len(sk) > 200:
        raise ApiError(400, "SecretKey 长度不正确")
    if not bucket:
        raise ApiError(400, "请填写七牛云 Bucket")
    if len(bucket) > 200:
        raise ApiError(400, "Bucket 长度不正确")
    if len(domain) > 500:
        raise ApiError(400, "访问域名长度不正确")

    current = _config()
    if not sk and not current["sk"]:
        raise ApiError(400, "请填写七牛云 SecretKey")

    values = {
        "qiniu_ak": ak,
        "qiniu_bucket": bucket,
        "qiniu_domain": domain,
        "qiniu_prefix": prefix,
    }
    if sk:
        values["qiniu_sk"] = secure_store.protect(sk)
    store.set_settings(values)
    return status()


def has_active_uploads() -> bool:
    with _state_lock:
        return bool(_active_uploads)


def get_upload_progress(run_id: str) -> int | None:
    with _state_lock:
        return _upload_progress.get(run_id)


def start_upload(run_id: str) -> dict[str, Any]:
    run = store.get_run(run_id)
    if run is None:
        raise ApiError(404, "运行记录不存在")
    if run["status"] != "success":
        raise ApiError(400, "只有打包成功的 ZIP 才能上传")
    if not run.get("archiveName"):
        raise ApiError(400, "该任务没有可上传的 ZIP")
    archive_path = store.get_archive_path(run_id)
    if not archive_path or not os.path.isfile(archive_path):
        raise ApiError(410, "ZIP 文件已被移动或删除")

    config = _config()
    if not (
        config["ak"]
        and config["sk"]
        and config["bucket"]
        and config["domain"]
    ):
        raise ApiError(400, "请先配置七牛云 AccessKey、SecretKey、Bucket 和访问域名")

    with _state_lock:
        if _active_uploads:
            raise ApiError(409, "已有文件正在上传，请稍后再试")
        _active_uploads.add(run_id)
        _upload_progress[run_id] = 0

    store.begin_run_upload(run_id)
    key = (
        f"{config['prefix']}/{run['archiveName']}"
        if config["prefix"]
        else run["archiveName"]
    )
    store.append_run_log(run_id, f"\n[packforge] 正在上传七牛云 · {key}\n")
    worker = threading.Thread(
        target=_execute_upload,
        args=(
            run_id,
            config,
            key,
            archive_path,
            lambda text: store.append_run_log(run_id, text),
        ),
        name=f"qiniu-upload-{run_id}",
        daemon=True,
    )
    worker.start()
    return {"ok": True, "key": key}


def auto_upload(
    run_id: str,
    archive_path: str,
    archive_name: str,
    log: Callable[[str], None],
) -> str | None:
    """Synchronous upload used right after packaging; returns an error or None."""
    config = _config()
    if not (
        config["ak"]
        and config["sk"]
        and config["bucket"]
        and config["domain"]
    ):
        message = "请先配置七牛云 AccessKey、SecretKey、Bucket 和访问域名"
        _mark_auto_failed(run_id, message, log)
        return message
    if not os.path.isfile(archive_path):
        message = "ZIP 文件不存在，无法上传"
        _mark_auto_failed(run_id, message, log)
        return message

    with _state_lock:
        if _active_uploads:
            message = "已有文件正在上传，自动上传未执行"
            _mark_auto_failed(run_id, message, log)
            return message
        _active_uploads.add(run_id)
        _upload_progress[run_id] = 0

    store.begin_run_upload(run_id)
    key = f"{config['prefix']}/{archive_name}" if config["prefix"] else archive_name
    log(f"\n[packforge] 正在上传七牛云 · {key}\n")
    _execute_upload(run_id, config, key, archive_path, log)
    run = store.get_run(run_id) or {}
    if run.get("uploadStatus") == "success":
        return None
    return run.get("uploadError") or "七牛云上传失败"


def _mark_auto_failed(
    run_id: str, message: str, log: Callable[[str], None]
) -> None:
    log(f"[packforge] 自动上传未执行 · {message}\n")
    try:
        store.finish_run_upload(
            run_id,
            status="failed",
            upload_url=None,
            upload_key=None,
            upload_error=f"自动上传未执行：{message}",
            uploaded_at=None,
        )
    except Exception:  # noqa: BLE001 - the packaging result is still valid
        pass


def _execute_upload(
    run_id: str,
    config: dict[str, Any],
    key: str,
    archive_path: str,
    log_line: Callable[[str], None],
) -> None:
    try:
        auth = Auth(config["ak"], config["sk"])
        token = auth.upload_token(config["bucket"], key, 3600)
        last_reported = -1

        def on_progress(uploaded_size: int, total_size: int) -> None:
            nonlocal last_reported
            if total_size <= 0:
                return
            percent = min(99, int(uploaded_size * 100 / total_size))
            if percent <= last_reported:
                return
            last_reported = percent
            with _state_lock:
                if run_id in _active_uploads:
                    _upload_progress[run_id] = percent

        result, info = put_file(
            token,
            key,
            archive_path,
            progress_handler=on_progress,
            version="v2",
        )
        uploaded_key = (result or {}).get("key") if isinstance(result, dict) else None
        if info is not None and info.ok() and uploaded_key == key:
            url = f"{config['domain']}/{urllib.parse.quote(key, safe='/')}"
            store.finish_run_upload(
                run_id,
                status="success",
                upload_url=url,
                upload_key=key,
                upload_error=None,
                uploaded_at=iso_now(),
            )
            log_line(f"[packforge] 七牛云上传完成 · {url}\n")
        else:
            detail = ""
            if info is not None:
                detail = f"HTTP {info.status_code}"
                if info.error:
                    detail = f"{detail} · {info.error}"
            store.finish_run_upload(
                run_id,
                status="failed",
                upload_url=None,
                upload_key=None,
                upload_error=f"七牛云上传失败（{detail or '未知错误'}）",
                uploaded_at=None,
            )
            log_line(f"[packforge] 七牛云上传失败 · {detail or '未知错误'}\n")
    except Exception as error:  # noqa: BLE001 - report any SDK failure to the UI
        store.finish_run_upload(
            run_id,
            status="failed",
            upload_url=None,
            upload_key=None,
            upload_error=f"七牛云上传失败：{error}",
            uploaded_at=None,
        )
        log_line(f"[packforge] 七牛云上传失败 · {error}\n")
    finally:
        with _state_lock:
            _active_uploads.discard(run_id)
            _upload_progress.pop(run_id, None)
