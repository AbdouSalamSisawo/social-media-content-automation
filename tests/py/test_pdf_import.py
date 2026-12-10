"""PDF text extraction, and the PDF branch of material import against a real PostgreSQL."""

from __future__ import annotations

from typing import Any

import pytest
from psycopg.types.json import Jsonb

from services.py import db
from services.py.contracts import MaterialJob
from services.py.ingest import ImportFailure, import_material
from services.py.pdf import PdfExtractionError, extract_pdf_text
from pdf_samples import encrypt_pdf, make_pdf

PAGE_1 = "Acme released version 2 of its scheduler."
PAGE_2 = "It adds timezone support and automatic retries."


# --- extract_pdf_text --------------------------------------------------------

def test_extracts_text_page_by_page_with_metadata() -> None:
    result = extract_pdf_text(make_pdf([PAGE_1, PAGE_2], title="Acme v2 notes"))
    assert result.text == f"{PAGE_1}\n\n{PAGE_2}"
    assert (result.page_count, result.pages_read) == (2, 2)
    assert result.metadata == {"title": "Acme v2 notes"}


def test_reads_at_most_max_pages() -> None:
    result = extract_pdf_text(make_pdf([PAGE_1, PAGE_2, "Third page text here"]), max_pages=1)
    assert result.text == PAGE_1
    assert (result.page_count, result.pages_read) == (3, 1)


def test_opens_pdfs_encrypted_with_an_empty_password() -> None:
    assert extract_pdf_text(encrypt_pdf(make_pdf([PAGE_1]), "")).text == PAGE_1


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (b"%PDF-1.4\nnot really a pdf", "could not be read"),
        (make_pdf(["", ""]), "No selectable text"),
        (encrypt_pdf(make_pdf([PAGE_1]), "secret"), "password-protected"),
    ],
    ids=["damaged", "scanned", "password"],
)
def test_explains_unusable_pdfs(data: bytes, message: str) -> None:
    with pytest.raises(PdfExtractionError, match=message):
        extract_pdf_text(data)


# --- import_material for PDFs ------------------------------------------------

def make_pdf_material(ws: dict[str, Any], *, storage_key: str | None = "originals/ws/2026-12-10/a.pdf", title: str = "Board notes") -> str:
    material_id = db.create_id("mat")
    metadata = {"requestedPlatforms": ["linkedin"]}
    if storage_key:
        metadata["file"] = {"storageKey": storage_key, "fileName": "board-notes.pdf", "bytes": 1234}
    db.execute(
        """
        INSERT INTO materials (id, workspace_id, owner_user_id, source_type, title, metadata)
        VALUES (%s, %s, %s, 'pdf', %s, %s)
        """,
        (material_id, ws["workspace_id"], ws["user_id"], title, Jsonb(metadata)),
        database_url=ws["database_url"],
    )
    return material_id


def job_for(ws: dict[str, Any], material_id: str) -> MaterialJob:
    return MaterialJob(workspaceId=ws["workspace_id"], userId=ws["user_id"], materialId=material_id, platforms=["linkedin"])


def row(ws: dict[str, Any], material_id: str) -> dict[str, Any]:
    return db.fetch_one("SELECT * FROM materials WHERE id = %s", (material_id,), database_url=ws["database_url"])


async def test_imports_a_pdf_from_storage_and_keeps_the_given_title(workspace) -> None:
    material_id = make_pdf_material(workspace)
    reads: list[str] = []

    async def reader(key: str) -> bytes:
        reads.append(key)
        return make_pdf([PAGE_1, PAGE_2], title="Internal title")

    job = job_for(workspace, material_id)
    assert await import_material(job, "t", object_reader=reader, database_url=workspace["database_url"]) is True
    stored = row(workspace, material_id)
    assert stored["status"] == "ready"
    assert stored["title"] == "Board notes"
    assert stored["extracted_text"] == f"{PAGE_1}\n\n{PAGE_2}"
    assert stored["metadata"]["pdf"] == {"pageCount": 2, "pagesRead": 2, "title": "Internal title"}
    # The upload reference survives the import.
    assert stored["metadata"]["file"]["storageKey"] == "originals/ws/2026-12-10/a.pdf"

    runs = db.fetch_all(
        "SELECT step_name, status, message FROM workflow_runs WHERE resource_id = %s ORDER BY created_at",
        (material_id,),
        database_url=workspace["database_url"],
    )
    assert [(r["step_name"], r["status"]) for r in runs] == [("ImportMaterial", "running"), ("ImportMaterial", "completed")]
    assert runs[0]["message"] == "Reading the PDF"

    # Redelivery does not read the file again.
    assert await import_material(job, "t", object_reader=reader, database_url=workspace["database_url"]) is True
    assert reads == ["originals/ws/2026-12-10/a.pdf"]


async def test_a_scanned_pdf_fails_without_retry(workspace) -> None:
    material_id = make_pdf_material(workspace)

    async def reader(key: str) -> bytes:
        return make_pdf([""])

    assert await import_material(job_for(workspace, material_id), "t", object_reader=reader, database_url=workspace["database_url"]) is False
    stored = row(workspace, material_id)
    assert stored["status"] == "failed"
    assert "OCR is not supported yet" in stored["error_message"]


async def test_a_missing_upload_fails_and_a_storage_outage_is_retried(workspace) -> None:
    missing = make_pdf_material(workspace, storage_key=None)
    assert await import_material(job_for(workspace, missing), "t", database_url=workspace["database_url"]) is False
    assert "missing from storage" in row(workspace, missing)["error_message"]

    material_id = make_pdf_material(workspace)

    async def outage(key: str) -> bytes:
        raise ImportFailure("File storage is temporarily unavailable", retryable=True)

    with pytest.raises(ImportFailure):
        await import_material(job_for(workspace, material_id), "t", object_reader=outage, database_url=workspace["database_url"])
    assert row(workspace, material_id)["status"] == "failed"

    async def recovered(key: str) -> bytes:
        return make_pdf([PAGE_1])

    assert await import_material(job_for(workspace, material_id), "t", object_reader=recovered, database_url=workspace["database_url"]) is True
