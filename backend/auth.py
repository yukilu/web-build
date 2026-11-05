import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from .db import iso_now, store
from .errors import ApiError

PBKDF2_ITERATIONS = 210_000
SESSION_TTL = timedelta(days=7)
COOKIE_NAME = "packforge_session"


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt),
        PBKDF2_ITERATIONS,
    )
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, iterations, salt, digest = stored.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        computed = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            bytes.fromhex(salt),
            int(iterations),
        )
        return hmac.compare_digest(computed.hex(), digest)
    except (ValueError, TypeError):
        return False


def public_user(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": user["id"],
        "username": user["username"],
        "isAdmin": user["isAdmin"],
        "enabled": user["enabled"],
        "createdAt": user["createdAt"],
    }


def ensure_default_admin() -> None:
    if store.find_admin() is not None:
        return
    username = os.environ.get("PACKFORGE_ADMIN_USERNAME", "").strip()
    password = os.environ.get("PACKFORGE_ADMIN_PASSWORD", "").strip()
    random_username = not username
    random_password = not password
    if random_username:
        username = f"u{secrets.token_hex(4)}"
    if random_password:
        password = secrets.token_urlsafe(9)
    store.create_user(username, hash_password(password), is_admin=True)

    if random_username or random_password:
        if random_password:
            detail = f"，随机密码：{password}"
        else:
            detail = "（密码取自 .env）"
        print(
            f"[packforge] 已创建超级管理员账号 {username}{detail}；"
            "请记录，登录后可在账号管理中修改，或在首次启动前通过 .env 的 "
            "PACKFORGE_ADMIN_USERNAME / PACKFORGE_ADMIN_PASSWORD 指定",
            flush=True,
        )


def _session_expiry() -> str:
    expires = datetime.now(timezone.utc) + SESSION_TTL
    return (
        expires.isoformat(timespec="milliseconds").replace("+00:00", "Z")
    )


def login(username: str, password: str) -> tuple[dict[str, Any], str]:
    store.delete_expired_sessions(iso_now())
    user = store.find_user_by_username(username)
    if user is None or not verify_password(password, user["passwordHash"]):
        raise ApiError(401, "用户名或密码不正确")
    if not user["enabled"]:
        raise ApiError(403, "该账号已被禁用，请联系管理员")
    token = secrets.token_urlsafe(32)
    store.create_session(token, user["id"], _session_expiry())
    return public_user(user), token


def logout(token: str | None) -> None:
    if token:
        store.delete_session(token)


def session_user(token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    user = store.get_session_user(token)
    if user is None:
        return None
    if user["expiresAt"] <= iso_now():
        store.delete_session(token)
        return None
    if not user["enabled"]:
        store.delete_session(token)
        return None
    return public_user(user)


def _validate_username(value: str) -> str:
    username = value.strip()
    if not username:
        raise ApiError(400, "请填写用户名")
    if len(username) > 32:
        raise ApiError(400, "用户名不能超过 32 个字符")
    if any(char.isspace() for char in username):
        raise ApiError(400, "用户名不能包含空格")
    return username


def _validate_password(value: str) -> str:
    password = value or ""
    if len(password) < 6:
        raise ApiError(400, "密码至少需要 6 个字符")
    if len(password) > 100:
        raise ApiError(400, "密码不能超过 100 个字符")
    return password


def create_user(username: str, password: str) -> dict[str, Any]:
    name = _validate_username(username)
    secret = _validate_password(password)
    if store.find_user_by_username(name) is not None:
        raise ApiError(409, "用户名已存在")
    user = store.create_user(name, hash_password(secret))
    return public_user(user)


def update_user(
    user_id: str, username: str, enabled: bool
) -> dict[str, Any]:
    target = store.get_user(user_id)
    if target is None:
        raise ApiError(404, "账号不存在")
    if target["isAdmin"]:
        raise ApiError(400, "超级管理员账号不可修改")
    name = _validate_username(username)
    existing = store.find_user_by_username(name)
    if existing is not None and existing["id"] != user_id:
        raise ApiError(409, "用户名已存在")
    updated = store.update_user(user_id, username=name, enabled=enabled)
    if updated is None:
        raise ApiError(404, "账号不存在")
    if not enabled:
        store.delete_user_sessions(user_id)
    return public_user(updated)


def delete_user(user_id: str) -> None:
    target = store.get_user(user_id)
    if target is None:
        raise ApiError(404, "账号不存在")
    if target["isAdmin"]:
        raise ApiError(400, "超级管理员账号不可删除")
    store.delete_user(user_id)


def reset_password(
    *,
    target_id: str,
    operator: dict[str, Any],
    password: str,
    current_password: str,
    current_token: str | None,
) -> dict[str, Any]:
    target = store.get_user(target_id)
    if target is None:
        raise ApiError(404, "账号不存在")
    secret = _validate_password(password)
    if target["id"] == operator["id"]:
        if not current_password:
            raise ApiError(400, "重置自己的密码需要输入原密码")
        operator_row = store.get_user(operator["id"])
        if operator_row is None or not verify_password(
            current_password, operator_row["passwordHash"]
        ):
            raise ApiError(400, "原密码不正确")
    store.update_user_password(target_id, hash_password(secret))
    store.delete_user_sessions(target_id, except_token=current_token)
    return public_user(target)
