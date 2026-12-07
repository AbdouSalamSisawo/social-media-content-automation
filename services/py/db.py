"""Unified SQLite / PostgreSQL database client and Phase 1-2 repository helpers for Python steps."""

from contextlib import contextmanager
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
from typing import Any, Iterator, Optional
import uuid

from services.py.config import REPO_ROOT, get_settings


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _rewrite_placeholders_for_psycopg(sql: string) -> str:
    in_single_quote = False
    out: list[str] = []
    prev = ""
    for ch in sql:
        if ch == "'" and prev != "\\":
            in_single_quote = not in_single_quote
            out.append(ch)
        elif ch == "?" and not in_single_quote:
            out.append("%s")
        else:
            out.append(ch)
        prev = ch
    return "".join(out)


def _resolve_sqlite_path(database_url: str) -> str:
    raw = database_url.replace("sqlite://", "").replace("sqlite:", "").replace("file:", "")
    if raw == ":memory:":
        return raw
    path = Path(raw)
    if not path.is_absolute():
        path = REPO_ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    return str(path)


@contextmanager
def get_connection(database_url: Optional[str] = None) -> Iterator[tuple[str, Any]]:
    url = database_url or get_settings().database_url
    if url.startswith("postgresql://") or url.startswith("postgres://"):
        import psycopg
        from psycopg.rows import dict_row

        conn = psycopg.connect(url, row_factory=dict_row)
        try:
            yield "postgresql", conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
    else:
        db_path = _resolve_sqlite_path(url)
        conn = sqlite3.connect(db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.execute("PRAGMA busy_timeout=5000;")
        try:
            yield "sqlite", conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def fetch_one(sql: str, params: tuple[Any, ...] = (), database_url: Optional[str] = None) -> Optional[dict[str, Any]]:
    with get_connection(database_url) as (engine, conn):
        if engine == "postgresql":
            cur = conn.execute(_rewrite_placeholders_for_psycopg(sql), params)
            row = cur.fetchone()
            return dict(row) if row else None
        cur = conn.execute(sql, params)
        row = cur.fetchone()
        return dict(row) if row else None


def fetch_all(sql: str, params: tuple[Any, ...] = (), database_url: Optional[str] = None) -> list[dict[str, Any]]:
    with get_connection(database_url) as (engine, conn):
        if engine == "postgresql":
            cur = conn.execute(_rewrite_placeholders_for_psycopg(sql), params)
            return [dict(r) for r in cur.fetchall()]
        cur = conn.execute(sql, params)
        return [dict(r) for r in cur.fetchall()]


def execute(sql: str, params: tuple[Any, ...] = (), database_url: Optional[str] = None) -> int:
    with get_connection(database_url) as (engine, conn):
        if engine == "postgresql":
            cur = conn.execute(_rewrite_placeholders_for_psycopg(sql), params)
            return cur.rowcount
        cur = conn.execute(sql, params)
        return cur.rowcount


def update_material_status(
    material_id: str,
    workspace_id: str,
    *,
    status: str,
    title: Optional[str] = None,
    extracted_text: Optional[str] = None,
    summary: Optional[str] = None,
    metadata: Optional[dict[str, Any]] = None,
    error_message: Optional[str] = None,
    database_url: Optional[str] = None,
) -> None:
    fields = ["status = ?", "updated_at = ?"]
    params: list[Any] = [status, _now_iso()]

    if title is not None:
        fields.append("title = ?")
        params.append(title)
    if extracted_text is not None:
        fields.append("extracted_text = ?")
        params.append(extracted_text)
    if summary is not None:
        fields.append("summary = ?")
        params.append(summary)
    if metadata is not None:
        fields.append("metadata_json = ?")
        params.append(json.dumps(metadata))
    if error_message is not None or status == "ready":
        fields.append("error_message = ?")
        params.append(error_message)

    params.extend([material_id, workspace_id])
    sql = f"UPDATE materials SET {', '.join(fields)} WHERE id = ? AND workspace_id = ?"
    execute(sql, tuple(params), database_url=database_url)


def record_workflow_run(
    *,
    workspace_id: str,
    trace_id: str,
    flow_name: str,
    step_name: str,
    resource_type: Optional[str],
    resource_id: Optional[str],
    status: str,
    progress_pct: int,
    message: str,
    error_message: Optional[str] = None,
    database_url: Optional[str] = None,
) -> str:
    now = _now_iso()
    run_id = f"run_{uuid.uuid4().hex[:16]}"
    completed_at = now if status in ("completed", "failed") else None
    execute(
        """
        INSERT INTO workflow_runs (
          id, workspace_id, trace_id, flow_name, step_name,
          resource_type, resource_id, status, progress_pct,
          message, error_message, started_at, completed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            run_id,
            workspace_id,
            trace_id,
            flow_name,
            step_name,
            resource_type,
            resource_id,
            status,
            progress_pct,
            message,
            error_message,
            now,
            completed_at,
            now,
        ),
        database_url=database_url,
    )
    return run_id
