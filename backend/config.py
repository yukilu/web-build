import os
from pathlib import Path

APP_ROOT = Path.cwd()


def _load_dotenv(path: Path) -> None:
    """Load KEY=VALUE lines from .env without overriding existing env vars."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv(APP_ROOT / ".env")

APP_VERSION = "1.0.0"
DATA_DIR = Path(os.environ.get("PACKFORGE_DATA_DIR") or APP_ROOT / "data")
DATABASE_PATH = Path(os.environ.get("PACKFORGE_DB") or DATA_DIR / "packforge.db")
CLIENT_DIST = Path(
    os.environ.get("PACKFORGE_CLIENT_DIST") or APP_ROOT / "dist"
).resolve()
HOST = os.environ.get("PACKFORGE_HOST") or "0.0.0.0"
LOCAL_URL_HOST = "127.0.0.1"
PORT = int(os.environ.get("PORT") or 4310)
