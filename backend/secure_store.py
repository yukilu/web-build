"""Windows DPAPI helpers for secrets stored in the local SQLite database.

Values are encrypted per Windows user with CryptProtectData, so the file
contents cannot be decrypted by another account or on another machine.
"""

from __future__ import annotations

import base64
import ctypes
import sys
from ctypes import wintypes

PREFIX = "dpapi:"


class _DataBlob(ctypes.Structure):
    _fields_ = [
        ("cbData", wintypes.DWORD),
        ("pbData", ctypes.POINTER(ctypes.c_char)),
    ]


def _to_blob(data: bytes) -> "_DataBlob":
    buffer = ctypes.create_string_buffer(data, len(data))
    return _DataBlob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))


def _require_windows() -> None:
    if sys.platform != "win32":
        raise OSError("DPAPI 仅在 Windows 上可用")


def _protect_bytes(data: bytes) -> bytes:
    _require_windows()
    blob_in = _to_blob(data)
    blob_out = _DataBlob()
    ok = ctypes.windll.crypt32.CryptProtectData(
        ctypes.byref(blob_in),
        None,
        None,
        None,
        None,
        0,
        ctypes.byref(blob_out),
    )
    if not ok:
        raise OSError(f"CryptProtectData 失败（错误码 {ctypes.GetLastError()}）")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(blob_out.pbData)


def _unprotect_bytes(data: bytes) -> bytes:
    _require_windows()
    blob_in = _to_blob(data)
    blob_out = _DataBlob()
    ok = ctypes.windll.crypt32.CryptUnprotectData(
        ctypes.byref(blob_in),
        None,
        None,
        None,
        None,
        0,
        ctypes.byref(blob_out),
    )
    if not ok:
        raise OSError(f"CryptUnprotectData 失败（错误码 {ctypes.GetLastError()}）")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(blob_out.pbData)


def protect(text: str) -> str:
    token = base64.b64encode(_protect_bytes(text.encode("utf-8"))).decode("ascii")
    return PREFIX + token


def unprotect(value: str) -> str:
    if not value:
        return ""
    payload = value[len(PREFIX):] if value.startswith(PREFIX) else value
    return _unprotect_bytes(base64.b64decode(payload)).decode("utf-8")


def is_encrypted(value: str) -> bool:
    return value.startswith(PREFIX)


def read_setting(value: str) -> str:
    """Decrypt a stored setting; plaintext legacy values pass through."""
    if not value or not is_encrypted(value):
        return value
    return unprotect(value)


def migrate_in_place(keys: tuple[str, ...]) -> None:
    """One-time migration: encrypt legacy plaintext values for the given keys."""
    from .db import store

    settings = store.get_settings()
    updates: dict[str, str] = {}
    for key in keys:
        value = settings.get(key, "")
        if value and not is_encrypted(value):
            updates[key] = protect(value)
    if updates:
        store.set_settings(updates)
