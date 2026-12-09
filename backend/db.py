import os
import re
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import DATABASE_PATH

SCHEMA = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  project_dir TEXT NOT NULL,
  build_param TEXT NOT NULL DEFAULT '',
  git_branch TEXT NOT NULL DEFAULT '',
  package_dir TEXT NOT NULL,
  output_dir TEXT NOT NULL,
  release_name TEXT NOT NULL DEFAULT '',
  release_suffix TEXT NOT NULL DEFAULT '',
  inner_folder TEXT NOT NULL DEFAULT 'dist_for_client',
  extra_dir TEXT NOT NULL DEFAULT '',
  config_mode TEXT NOT NULL DEFAULT 'all',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  exit_code INTEGER,
  log TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  archive_path TEXT,
  archive_size INTEGER,
  error TEXT,
  upload_status TEXT,
  upload_url TEXT,
  upload_key TEXT,
  upload_error TEXT,
  uploaded_at TEXT,
  transfer_url TEXT
);

CREATE INDEX IF NOT EXISTS idx_runs_project_started
  ON runs(project_id, started_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
"""


def iso_now() -> str:
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def _to_project(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "projectDir": row["project_dir"],
        "branch": row["git_branch"],
        "buildParam": row["build_param"],
        "packageDir": row["package_dir"],
        "outputDir": row["output_dir"],
        "releaseName": row["release_name"],
        "releaseSuffix": row["release_suffix"],
        "innerFolder": row["inner_folder"],
        "extraDir": row["extra_dir"],
        "configMode": row["config_mode"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def _to_run_summary(row: sqlite3.Row) -> dict[str, Any]:
    archive_path = row["archive_path"]
    return {
        "id": row["id"],
        "projectId": row["project_id"],
        "status": row["status"],
        "startedAt": row["started_at"],
        "finishedAt": row["finished_at"],
        "exitCode": row["exit_code"],
        "note": row["note"],
        "archiveName": os.path.basename(archive_path) if archive_path else None,
        "archiveSize": row["archive_size"],
        "error": row["error"],
        "uploadStatus": row["upload_status"],
        "uploadUrl": row["upload_url"],
        "uploadedAt": row["uploaded_at"],
        "transferUrl": row["transfer_url"],
    }


def _to_run(row: sqlite3.Row) -> dict[str, Any]:
    return {
        **_to_run_summary(row),
        "log": row["log"],
        "uploadError": row["upload_error"],
    }


def _to_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "username": row["username"],
        "passwordHash": row["password_hash"],
        "isAdmin": bool(row["is_admin"]),
        "enabled": bool(row["enabled"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


class Store:
    def __init__(self, database_path: Path = DATABASE_PATH) -> None:
        database_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(
            str(database_path),
            timeout=5.0,
            check_same_thread=False,
        )
        self._db.row_factory = sqlite3.Row
        self._db.executescript(SCHEMA)
        self._ensure_project_columns()
        self._ensure_run_columns()
        self._db.commit()

    def _ensure_project_columns(self) -> None:
        columns = {
            row["name"]
            for row in self._db.execute("PRAGMA table_info(projects)").fetchall()
        }
        if "release_name" not in columns:
            self._db.execute(
                "ALTER TABLE projects "
                "ADD COLUMN release_name TEXT NOT NULL DEFAULT ''"
            )
        if "release_suffix" not in columns:
            self._db.execute(
                "ALTER TABLE projects "
                "ADD COLUMN release_suffix TEXT NOT NULL DEFAULT ''"
            )
        if "extra_dir" not in columns:
            self._db.execute(
                "ALTER TABLE projects "
                "ADD COLUMN extra_dir TEXT NOT NULL DEFAULT ''"
            )
        if "inner_folder" not in columns:
            self._db.execute(
                "ALTER TABLE projects "
                "ADD COLUMN inner_folder TEXT NOT NULL DEFAULT ''"
            )
        if "config_mode" not in columns:
            self._db.execute(
                "ALTER TABLE projects "
                "ADD COLUMN config_mode TEXT NOT NULL DEFAULT 'all'"
            )
            if "prune_config" in columns:
                self._db.execute(
                    "UPDATE projects SET config_mode = CASE "
                    "WHEN prune_config = 1 THEN 'defaultAndCjf' ELSE 'all' END"
                )
        if "git_branch" not in columns:
            self._db.execute(
                "ALTER TABLE projects "
                "ADD COLUMN git_branch TEXT NOT NULL DEFAULT ''"
            )
        if "build_param" not in columns:
            self._db.execute(
                "ALTER TABLE projects "
                "ADD COLUMN build_param TEXT NOT NULL DEFAULT ''"
            )
            if "build_command" in columns:
                rows = self._db.execute(
                    "SELECT id, build_command FROM projects"
                ).fetchall()
                for row in rows:
                    match = re.match(
                        r"^npm\s+run\s+build:([A-Za-z0-9][A-Za-z0-9._-]*)\s*$",
                        row["build_command"] or "",
                        re.IGNORECASE,
                    )
                    if match:
                        self._db.execute(
                            "UPDATE projects SET build_param = ? WHERE id = ?",
                            (match.group(1), row["id"]),
                        )

    def _ensure_run_columns(self) -> None:
        columns = {
            row["name"]
            for row in self._db.execute("PRAGMA table_info(runs)").fetchall()
        }
        if "note" not in columns:
            self._db.execute(
                "ALTER TABLE runs ADD COLUMN note TEXT NOT NULL DEFAULT ''"
            )
        if "transfer_url" not in columns:
            self._db.execute("ALTER TABLE runs ADD COLUMN transfer_url TEXT")
        for column in (
            "upload_status",
            "upload_url",
            "upload_key",
            "upload_error",
            "uploaded_at",
        ):
            if column not in columns:
                self._db.execute(
                    f"ALTER TABLE runs ADD COLUMN {column} TEXT"
                )

    def mark_interrupted_runs(self) -> int:
        with self._lock:
            cursor = self._db.execute(
                """
                UPDATE runs
                SET status = 'failed',
                    finished_at = ?,
                    error = COALESCE(error, '服务重启，任务中断'),
                    log = COALESCE(log, '') || ?
                WHERE status = 'running'
                """,
                (
                    iso_now(),
                    "\n[packforge] 服务重新启动，未完成的任务已标记为失败。\n",
                ),
            )
            self._db.commit()
            return cursor.rowcount

    def mark_interrupted_uploads(self) -> int:
        with self._lock:
            cursor = self._db.execute(
                """
                UPDATE runs
                SET upload_status = 'failed',
                    upload_error = COALESCE(upload_error, '服务重启，上传中断')
                WHERE upload_status = 'uploading'
                """
            )
            self._db.commit()
            return cursor.rowcount

    def get_settings(self) -> dict[str, str]:
        with self._lock:
            rows = self._db.execute("SELECT key, value FROM settings").fetchall()
        return {row["key"]: row["value"] for row in rows}

    def set_settings(self, values: dict[str, str]) -> None:
        with self._lock:
            self._db.executemany(
                """
                INSERT INTO settings (key, value) VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                list(values.items()),
            )
            self._db.commit()

    def begin_run_upload(self, run_id: str) -> None:
        with self._lock:
            self._db.execute(
                """
                UPDATE runs
                SET upload_status = 'uploading', upload_error = NULL,
                    upload_url = NULL, upload_key = NULL, uploaded_at = NULL
                WHERE id = ?
                """,
                (run_id,),
            )
            self._db.commit()

    def finish_run_upload(
        self,
        run_id: str,
        *,
        status: str,
        upload_url: str | None,
        upload_key: str | None,
        upload_error: str | None,
        uploaded_at: str | None,
    ) -> None:
        with self._lock:
            self._db.execute(
                """
                UPDATE runs
                SET upload_status = ?, upload_url = ?, upload_key = ?,
                    upload_error = ?, uploaded_at = ?
                WHERE id = ?
                """,
                (
                    status,
                    upload_url,
                    upload_key,
                    upload_error,
                    uploaded_at,
                    run_id,
                ),
            )
            self._db.commit()

    def set_run_transfer(self, run_id: str, url: str) -> None:
        with self._lock:
            self._db.execute(
                "UPDATE runs SET transfer_url = ? WHERE id = ?",
                (url, run_id),
            )
            self._db.commit()

    def append_run_log(self, run_id: str, text: str) -> None:
        with self._lock:
            self._db.execute(
                "UPDATE runs SET log = COALESCE(log, '') || ? WHERE id = ?",
                (text, run_id),
            )
            self._db.commit()

    def list_projects(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._db.execute(
                """
                SELECT p.*,
                       r.id AS last_run_id,
                       r.status AS last_run_status,
                       r.started_at AS last_run_started_at,
                       r.finished_at AS last_run_finished_at,
                       r.exit_code AS last_run_exit_code,
                       r.archive_path AS last_run_archive_path,
                       r.archive_size AS last_run_archive_size,
                       r.error AS last_run_error
                FROM projects p
                LEFT JOIN runs r ON r.id = (
                  SELECT id FROM runs
                  WHERE project_id = p.id
                  ORDER BY started_at DESC, rowid DESC
                  LIMIT 1
                )
                ORDER BY p.created_at ASC, p.rowid ASC
                """
            ).fetchall()

        projects: list[dict[str, Any]] = []
        for row in rows:
            project = _to_project(row)
            if row["last_run_id"] and row["last_run_status"]:
                last_run = {
                    "id": row["last_run_id"],
                    "projectId": row["id"],
                    "status": row["last_run_status"],
                    "startedAt": row["last_run_started_at"],
                    "finishedAt": row["last_run_finished_at"],
                    "exitCode": row["last_run_exit_code"],
                    "archiveName": (
                        os.path.basename(row["last_run_archive_path"])
                        if row["last_run_archive_path"]
                        else None
                    ),
                    "archiveSize": row["last_run_archive_size"],
                    "error": row["last_run_error"],
                }
            else:
                last_run = None
            projects.append({**project, "lastRun": last_run})
        return projects

    def get_project(self, project_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._db.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
        return _to_project(row) if row else None

    def create_project(self, project: dict[str, str]) -> dict[str, Any]:
        project_id = str(uuid.uuid4())
        now = iso_now()
        with self._lock:
            self._db.execute(
                """
                INSERT INTO projects
                  (id, name, project_dir, build_param, git_branch,
                   package_dir, output_dir, release_name, release_suffix,
                   inner_folder, extra_dir, config_mode, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    project_id,
                    project["name"],
                    project["projectDir"],
                    project["buildParam"],
                    project["branch"],
                    project["packageDir"],
                    project["outputDir"],
                    project["releaseName"],
                    project["releaseSuffix"],
                    project["innerFolder"],
                    project["extraDir"],
                    project["configMode"],
                    now,
                    now,
                ),
            )
            self._db.commit()
        project_row = self.get_project(project_id)
        assert project_row is not None
        return project_row

    def update_project(
        self, project_id: str, project: dict[str, str]
    ) -> dict[str, Any] | None:
        with self._lock:
            cursor = self._db.execute(
                """
                UPDATE projects
                SET name = ?, project_dir = ?, build_param = ?,
                    git_branch = ?, package_dir = ?, output_dir = ?,
                    release_name = ?, release_suffix = ?, inner_folder = ?,
                    extra_dir = ?, config_mode = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    project["name"],
                    project["projectDir"],
                    project["buildParam"],
                    project["branch"],
                    project["packageDir"],
                    project["outputDir"],
                    project["releaseName"],
                    project["releaseSuffix"],
                    project["innerFolder"],
                    project["extraDir"],
                    project["configMode"],
                    iso_now(),
                    project_id,
                ),
            )
            self._db.commit()
        return self.get_project(project_id) if cursor.rowcount > 0 else None

    def delete_project(self, project_id: str) -> bool:
        with self._lock:
            cursor = self._db.execute(
                "DELETE FROM projects WHERE id = ?", (project_id,)
            )
            self._db.commit()
            return cursor.rowcount > 0

    def list_runs(self, project_id: str, limit: int = 30) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._db.execute(
                """
                SELECT id, project_id, status, started_at, finished_at,
                       exit_code, note, archive_path, archive_size, error,
                       upload_status, upload_url, uploaded_at, transfer_url
                FROM runs
                WHERE project_id = ?
                ORDER BY started_at DESC, rowid DESC
                LIMIT ?
                """,
                (project_id, limit),
            ).fetchall()
        return [_to_run_summary(row) for row in rows]

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._db.execute(
                "SELECT * FROM runs WHERE id = ?", (run_id,)
            ).fetchone()
        return _to_run(row) if row else None

    def get_archive_path(self, run_id: str) -> str | None:
        with self._lock:
            row = self._db.execute(
                "SELECT archive_path FROM runs WHERE id = ?", (run_id,)
            ).fetchone()
        return row["archive_path"] if row else None

    def create_run(
        self,
        run_id: str,
        project_id: str,
        started_at: str,
        log: str,
        note: str = "",
    ) -> dict[str, Any]:
        with self._lock:
            self._db.execute(
                """
                INSERT INTO runs (id, project_id, status, started_at, log, note)
                VALUES (?, ?, 'running', ?, ?, ?)
                """,
                (run_id, project_id, started_at, log, note),
            )
            self._db.commit()
        run = self.get_run(run_id)
        assert run is not None
        return run

    def finish_run(
        self,
        run_id: str,
        *,
        status: str,
        finished_at: str,
        exit_code: int | None,
        log: str,
        archive_path: str | None,
        archive_size: int | None,
        error: str | None,
    ) -> dict[str, Any]:
        with self._lock:
            self._db.execute(
                """
                UPDATE runs
                SET status = ?, finished_at = ?, exit_code = ?, log = ?,
                    archive_path = ?, archive_size = ?, error = ?
                WHERE id = ?
                """,
                (
                    status,
                    finished_at,
                    exit_code,
                    log,
                    archive_path,
                    archive_size,
                    error,
                    run_id,
                ),
            )
            self._db.commit()
        run = self.get_run(run_id)
        assert run is not None
        return run

    def find_user_by_username(self, username: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._db.execute(
                "SELECT * FROM users WHERE username = ?", (username,)
            ).fetchone()
        return _to_user(row) if row else None

    def get_user(self, user_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._db.execute(
                "SELECT * FROM users WHERE id = ?", (user_id,)
            ).fetchone()
        return _to_user(row) if row else None

    def list_users(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._db.execute(
                """
                SELECT * FROM users
                ORDER BY is_admin DESC, created_at ASC, rowid ASC
                """
            ).fetchall()
        return [_to_user(row) for row in rows]

    def find_admin(self) -> dict[str, Any] | None:
        with self._lock:
            row = self._db.execute(
                "SELECT * FROM users WHERE is_admin = 1 LIMIT 1"
            ).fetchone()
        return _to_user(row) if row else None

    def create_user(
        self, username: str, password_hash: str, is_admin: bool = False
    ) -> dict[str, Any]:
        user_id = str(uuid.uuid4())
        now = iso_now()
        with self._lock:
            self._db.execute(
                """
                INSERT INTO users
                  (id, username, password_hash, is_admin, enabled,
                   created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, ?, ?)
                """,
                (user_id, username, password_hash, 1 if is_admin else 0, now, now),
            )
            self._db.commit()
        user = self.get_user(user_id)
        assert user is not None
        return user

    def update_user(
        self, user_id: str, *, username: str, enabled: bool
    ) -> dict[str, Any] | None:
        with self._lock:
            cursor = self._db.execute(
                """
                UPDATE users
                SET username = ?, enabled = ?, updated_at = ?
                WHERE id = ?
                """,
                (username, 1 if enabled else 0, iso_now(), user_id),
            )
            self._db.commit()
        return self.get_user(user_id) if cursor.rowcount > 0 else None

    def delete_user(self, user_id: str) -> bool:
        with self._lock:
            cursor = self._db.execute(
                "DELETE FROM users WHERE id = ?", (user_id,)
            )
            self._db.commit()
            return cursor.rowcount > 0

    def update_user_password(self, user_id: str, password_hash: str) -> None:
        with self._lock:
            self._db.execute(
                "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                (password_hash, iso_now(), user_id),
            )
            self._db.commit()

    def create_session(
        self, token: str, user_id: str, expires_at: str
    ) -> None:
        with self._lock:
            self._db.execute(
                """
                INSERT INTO sessions (token, user_id, created_at, expires_at)
                VALUES (?, ?, ?, ?)
                """,
                (token, user_id, iso_now(), expires_at),
            )
            self._db.commit()

    def get_session_user(self, token: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._db.execute(
                """
                SELECT s.expires_at, u.*
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ?
                """,
                (token,),
            ).fetchone()
        if row is None:
            return None
        return {**_to_user(row), "expiresAt": row["expires_at"]}

    def delete_session(self, token: str) -> None:
        with self._lock:
            self._db.execute(
                "DELETE FROM sessions WHERE token = ?", (token,)
            )
            self._db.commit()

    def delete_user_sessions(
        self, user_id: str, except_token: str | None = None
    ) -> None:
        with self._lock:
            if except_token:
                self._db.execute(
                    "DELETE FROM sessions WHERE user_id = ? AND token != ?",
                    (user_id, except_token),
                )
            else:
                self._db.execute(
                    "DELETE FROM sessions WHERE user_id = ?", (user_id,)
                )
            self._db.commit()

    def delete_expired_sessions(self, now: str) -> None:
        with self._lock:
            self._db.execute(
                "DELETE FROM sessions WHERE expires_at <= ?", (now,)
            )
            self._db.commit()

    def close(self) -> None:
        with self._lock:
            self._db.close()


store = Store()
