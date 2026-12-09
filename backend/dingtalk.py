import base64
import hashlib
import hmac
import json
import time
import urllib.parse
import urllib.request
from datetime import datetime
from typing import Any

from . import secure_store
from .db import store
from .errors import ApiError

TITLE_COLOR = "#1677ff"
START_COLOR = "#000000"


def _config() -> dict[str, Any]:
    settings = store.get_settings()
    return {
        "enabled": settings.get("dingtalk_enabled", "0") == "1",
        "webhook": settings.get("dingtalk_webhook", ""),
        "secret": secure_store.read_setting(settings.get("dingtalk_secret", "")),
    }


def _heading(title: str) -> str:
    """Colored heading for the notification body."""
    return f'### <font color="{TITLE_COLOR}">{title}</font>'


def _compose(lines: list[str]) -> str:
    """Heading as its own block, remaining fields joined with tight <br> breaks."""
    return lines[0] + "\n" + "<br>".join(lines[1:])


def status() -> dict[str, Any]:
    config = _config()
    return {
        "enabled": config["enabled"],
        "webhook": config["webhook"],
        "hasSecret": bool(config["secret"]),
    }


def _normalize_webhook(raw: Any) -> str:
    return "".join(str(raw or "").split())


def _validate_webhook(webhook: str) -> str:
    if len(webhook) > 1000:
        raise ApiError(400, "Webhook 地址过长")
    parsed = urllib.parse.urlparse(webhook)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ApiError(400, "Webhook 地址格式不正确")
    return webhook


def _validate_secret(secret: str) -> str:
    if not secret:
        return secret
    if secret.startswith("http") or not secret.startswith("SEC") or len(secret) < 20:
        raise ApiError(
            400,
            "加签密钥格式不正确：应是以 SEC 开头的机器人密钥，"
            "Webhook 地址不能填在这里",
        )
    if len(secret) > 200:
        raise ApiError(400, "加签密钥长度不正确")
    return secret


def save(payload: dict[str, Any]) -> dict[str, Any]:
    enabled = bool(payload.get("enabled"))
    webhook = _normalize_webhook(payload.get("webhook"))
    secret = str(payload.get("secret") or "").strip()

    if webhook:
        _validate_webhook(webhook)
    if enabled and not webhook:
        raise ApiError(400, "启用通知前请填写钉钉机器人 Webhook 地址")
    if secret:
        _validate_secret(secret)
    elif _config()["secret"]:
        _validate_secret(_config()["secret"])

    values = {
        "dingtalk_enabled": "1" if enabled else "0",
        "dingtalk_webhook": webhook,
    }
    if secret:
        values["dingtalk_secret"] = secure_store.protect(secret)
    store.set_settings(values)
    return status()


def test(payload: dict[str, Any]) -> None:
    webhook = _normalize_webhook(payload.get("webhook"))
    secret = str(payload.get("secret") or "").strip()
    current = _config()
    webhook = webhook or current["webhook"]
    secret = secret or current["secret"]
    if not webhook:
        raise ApiError(400, "请先填写 Webhook 地址")
    _validate_webhook(webhook)
    _validate_secret(secret)
    title = "前端通知测试"
    lines = [
        _heading(title),
        f"时间：{_format_time()}",
        "收到这条消息说明配置可用",
    ]
    message = {
        "msgtype": "markdown",
        "markdown": {"title": title, "text": _compose(lines)},
    }
    error = _post(_sign_url(webhook, secret), message)
    if error:
        raise ApiError(400, f"发送失败：{error}")


def _sign_url(webhook: str, secret: str) -> str:
    if not secret:
        return webhook
    timestamp = str(round(time.time() * 1000))
    string_to_sign = f"{timestamp}\n{secret}"
    digest = hmac.new(
        secret.encode("utf-8"),
        string_to_sign.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    sign = urllib.parse.quote_plus(base64.b64encode(digest))
    separator = "&" if "?" in webhook else "?"
    return f"{webhook}{separator}timestamp={timestamp}&sign={sign}"


def _post(url: str, payload: dict[str, Any]) -> str:
    data = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            body = response.read().decode("utf-8", "replace")
    except Exception as error:  # noqa: BLE001 - surface any network failure
        return str(error)
    try:
        result = json.loads(body)
    except ValueError:
        return f"响应格式不正确：{body[:120]}"
    errcode = result.get("errcode")
    if errcode not in (0, None):
        return f"{errcode} · {result.get('errmsg', '')}".strip()
    return ""


def _format_duration(started_at: str | None, finished_at: str | None) -> str:
    if not started_at or not finished_at:
        return ""
    try:
        start = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
        end = datetime.fromisoformat(finished_at.replace("Z", "+00:00"))
        seconds = max(0, int((end - start).total_seconds()))
    except ValueError:
        return ""
    minutes, rest = divmod(seconds, 60)
    if minutes:
        return f"{minutes} 分 {rest} 秒"
    return f"{rest} 秒"


def _format_time() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def notify_start(project_name: str, note: str = "") -> str | None:
    """Return None when disabled, "" when sent, otherwise the error message."""
    config = _config()
    if not config["enabled"] or not config["webhook"]:
        return None
    title = "前端构建"
    lines = [
        _heading(title),
        f"项目：{project_name or '未命名项目'}",
        f'状态：<font color="{START_COLOR}">开始</font>',
    ]
    if note:
        lines.append(f"备注：{note}")
    lines.append(f"时间：{_format_time()}")
    payload = {
        "msgtype": "markdown",
        "markdown": {"title": title, "text": _compose(lines)},
    }
    return _post(_sign_url(config["webhook"], config["secret"]), payload)


def notify_run(run: dict[str, Any], project_name: str) -> str | None:
    """Return None when disabled, "" when sent, otherwise the error message."""
    config = _config()
    if not config["enabled"] or not config["webhook"]:
        return None
    success = run.get("status") == "success"
    title = "前端构建"
    color = "#00b42a" if success else "#f5222d"
    label = "成功" if success else "失败"
    status = f'<font color="{color}">{label}</font>'
    lines = [
        _heading(title),
        f"项目：{project_name or '未命名项目'}",
        f"状态：{status}",
    ]
    if run.get("note"):
        lines.append(f"备注：{run['note']}")
    duration = _format_duration(run.get("startedAt"), run.get("finishedAt"))
    if duration:
        lines.append(f"用时：{duration}")
    if not success and run.get("error"):
        lines.append(f"原因：{run['error']}")
    if run.get("uploadUrl"):
        lines.append(f"七牛：{run['uploadUrl']}")
    elif run.get("archiveName"):
        lines.append(f"zip：{run['archiveName']}")
    if run.get("transferUrl"):
        lines.append(f"文件中转：{run['transferUrl']}")
    lines.append(f"时间：{_format_time()}")
    payload = {
        "msgtype": "markdown",
        "markdown": {"title": title, "text": _compose(lines)},
    }
    return _post(_sign_url(config["webhook"], config["secret"]), payload)
