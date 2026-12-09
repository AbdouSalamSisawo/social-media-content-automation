from __future__ import annotations

from typing import Any

import pytest

from services.py import db


def _insert_material(ws: dict[str, Any]) -> str:
    material_id = db.create_id("mat")
    db.execute(
        "INSERT INTO materials (id, workspace_id, owner_user_id, source_type) VALUES (%s, %s, %s, 'url')",
        (material_id, ws["workspace_id"], ws["user_id"]),
        database_url=ws["database_url"],
    )
    return material_id


def test_update_material_status_sets_fields_and_jsonb(workspace: dict[str, Any]) -> None:
    material_id = _insert_material(workspace)
    changed = db.update_material_status(
        material_id,
        workspace["workspace_id"],
        status="ready",
        title="Article",
        extracted_text="body",
        metadata={"author": "Someone", "tags": ["a", "b"]},
        database_url=workspace["database_url"],
    )
    assert changed == 1
    row = db.fetch_one("SELECT * FROM materials WHERE id = %s", (material_id,), database_url=workspace["database_url"])
    assert row is not None
    assert row["status"] == "ready"
    assert row["metadata"] == {"author": "Someone", "tags": ["a", "b"]}
    assert row["error_message"] is None


def test_update_material_status_is_scoped_to_workspace(workspace: dict[str, Any]) -> None:
    material_id = _insert_material(workspace)
    changed = db.update_material_status(
        material_id, "ws_someone_else", status="failed", error_message="x", database_url=workspace["database_url"]
    )
    assert changed == 0


def test_update_material_status_rejects_unknown_status(workspace: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        db.update_material_status("mat_x", workspace["workspace_id"], status="done", database_url=workspace["database_url"])


def test_record_workflow_run_sets_completion_time_only_when_finished(workspace: dict[str, Any]) -> None:
    common = dict(
        workspace_id=workspace["workspace_id"],
        trace_id="trace",
        flow_name="ingestion",
        step_name="Scrape",
        resource_type="material",
        resource_id="mat_1",
        message="",
        database_url=workspace["database_url"],
    )
    running = db.record_workflow_run(status="running", progress_pct=10, **common)
    done = db.record_workflow_run(status="completed", progress_pct=100, **common)
    rows = {
        r["id"]: r
        for r in db.fetch_all(
            "SELECT id, completed_at FROM workflow_runs WHERE id = ANY(%s)",
            ([running, done],),
            database_url=workspace["database_url"],
        )
    }
    assert rows[running]["completed_at"] is None
    assert rows[done]["completed_at"] is not None


def test_get_connection_rejects_non_postgres_urls() -> None:
    with pytest.raises(RuntimeError):
        with db.get_connection("sqlite:./x.db"):
            pass
