from __future__ import annotations

import os
import uuid
from typing import Any, Iterator

import pytest

from services.py import db


@pytest.fixture(scope="session")
def database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL not set; run the suite with `npm run test:py`")
    return url


@pytest.fixture
def workspace(database_url: str) -> Iterator[dict[str, Any]]:
    """A fresh user and workspace, removed after the test."""
    suffix = uuid.uuid4().hex[:10]
    user_id, ws_id = f"usr_{suffix}", f"ws_{suffix}"
    db.execute(
        "INSERT INTO users (id, email, name, password_hash) VALUES (%s, %s, 'Py Test', 'scrypt$x$y')",
        (user_id, f"{suffix}@example.test"),
        database_url=database_url,
    )
    db.execute(
        "INSERT INTO workspaces (id, name, slug, owner_user_id) VALUES (%s, 'Py', %s, %s)",
        (ws_id, f"py-{suffix}", user_id),
        database_url=database_url,
    )
    yield {"user_id": user_id, "workspace_id": ws_id, "database_url": database_url}
    db.execute("DELETE FROM workspaces WHERE id = %s", (ws_id,), database_url=database_url)
    db.execute("DELETE FROM users WHERE id = %s", (user_id,), database_url=database_url)
