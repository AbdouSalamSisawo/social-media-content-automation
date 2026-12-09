"""PostgreSQL access for Python steps (psycopg 3).

Every helper that touches domain rows takes a workspace_id and includes it in
the WHERE clause, matching the tenant-isolation rule of the TypeScript layer.
"""

from __future__ import annotations

from contextlib import contextmanager
from typing import Any, Iterator, Optional
import uuid

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from services.py.config import get_settings


def create_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:20]}"


@contextmanager
def get_connection(database_url: Optional[str] = None) -> Iterator[psycopg.Connection[dict[str, Any]]]:
    url = database_url or get_settings().database_url
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    if not url.startswith(("postgresql://", "postgres://")):
        raise RuntimeError("DATABASE_URL must be a PostgreSQL connection string")
    # The context manager commits on success and rolls back on error.
    with psycopg.connect(url, row_factory=dict_row) as conn:
        yield conn


def fetch_one(sql: str, params: tuple[Any, ...] = (), database_url: Optional[str] = None) -> Optional[dict[str, Any]]:
    with get_connection(database_url) as conn:
        return conn.execute(sql, params).fetchone()


def fetch_all(sql: str, params: tuple[Any, ...] = (), database_url: Optional[str] = None) -> list[dict[str, Any]]:
    with get_connection(database_url) as conn:
        return conn.execute(sql, params).fetchall()


def execute(sql: str, params: tuple[Any, ...] = (), database_url: Optional[str] = None) -> int:
    with get_connection(database_url) as conn:
        return conn.execute(sql, params).rowcount


_MATERIAL_STATUSES = {"pending", "processing", "ready", "failed"}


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
) -> int:
    """Updates a material's processing state. Returns the number of rows changed."""
    if status not in _MATERIAL_STATUSES:
        raise ValueError(f"Unknown material status: {status}")

    sets = ["status = %s", "updated_at = now()"]
    params: list[Any] = [status]
    for column, value in (("title", title), ("extracted_text", extracted_text), ("summary", summary)):
        if value is not None:
            sets.append(f"{column} = %s")
            params.append(value)
    if metadata is not None:
        sets.append("metadata = %s")
        params.append(Jsonb(metadata))
    # A material that succeeds clears any earlier error.
    if error_message is not None or status == "ready":
        sets.append("error_message = %s")
        params.append(error_message)

    params.extend([workspace_id, material_id])
    return execute(
        f"UPDATE materials SET {', '.join(sets)} WHERE workspace_id = %s AND id = %s",
        tuple(params),
        database_url=database_url,
    )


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
    run_id = create_id("run")
    finished = status in ("completed", "failed")
    execute(
        """
        INSERT INTO workflow_runs (
          id, workspace_id, trace_id, flow_name, step_name, resource_type, resource_id,
          status, progress_pct, message, error_message, completed_at
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CASE WHEN %s THEN now() END)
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
            finished,
        ),
        database_url=database_url,
    )
    return run_id
