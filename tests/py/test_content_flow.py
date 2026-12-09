"""URL import and draft generation against a real PostgreSQL, with fake Firecrawl and AI."""

from __future__ import annotations

import json
from typing import Any

import pytest

from services.py import db
from services.py.ai_provider import AIProviderError, GenerationResult, Usage
from services.py.contracts import GenerateJob, MaterialJob
from services.py.generation import MAX_SOURCE_CHARS, build_prompt, generate_draft, parse_x
from services.py.ingest import ScrapeError, import_url_material

ARTICLE = "Acme released version 2 of its scheduler. It adds timezone support and retries."


def make_material(ws: dict[str, Any], *, source_type: str = "url", status: str = "pending", text: str | None = None) -> str:
    material_id = db.create_id("mat")
    db.execute(
        """
        INSERT INTO materials (id, workspace_id, owner_user_id, source_type, title, source_url, extracted_text, status)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (material_id, ws["workspace_id"], ws["user_id"], source_type, "Acme v2",
         "https://example.com/acme" if source_type == "url" else None, text, status),
        database_url=ws["database_url"],
    )
    return material_id


def job_for(ws: dict[str, Any], material_id: str) -> MaterialJob:
    return MaterialJob(workspaceId=ws["workspace_id"], userId=ws["user_id"], materialId=material_id,
                       platforms=["linkedin", "x"])


def gen_job(ws: dict[str, Any], material_id: str, platform: str) -> GenerateJob:
    return GenerateJob(workspaceId=ws["workspace_id"], userId=ws["user_id"], materialId=material_id, platform=platform)


def material_row(ws: dict[str, Any], material_id: str) -> dict[str, Any]:
    return db.fetch_one("SELECT * FROM materials WHERE id = %s", (material_id,), database_url=ws["database_url"])


# --- URL import -------------------------------------------------------------

async def test_import_stores_text_and_safe_metadata(workspace):
    material_id = make_material(workspace)
    calls = []

    async def scraper(url):
        calls.append(url)
        return f"  {ARTICLE}  ", {"title": "Acme v2 is out", "description": "d", "og_image": "x", "scrape_id": "s"}

    job = job_for(workspace, material_id)
    assert await import_url_material(job, "t", scraper=scraper, database_url=workspace["database_url"]) is True
    row = material_row(workspace, material_id)
    assert row["status"] == "ready" and row["extracted_text"] == ARTICLE and row["title"] == "Acme v2 is out"
    assert row["metadata"]["source"] == {"title": "Acme v2 is out", "description": "d"}

    # A second delivery does not scrape again but still lets generation run.
    assert await import_url_material(job, "t", scraper=scraper, database_url=workspace["database_url"]) is True
    assert calls == ["https://example.com/acme"]


async def test_import_failures_are_recorded_and_only_transient_ones_raise(workspace):
    url_db = workspace["database_url"]

    async def payment(url):
        raise ScrapeError("Firecrawl credits are used up for this account", retryable=False)

    material_id = make_material(workspace)
    assert await import_url_material(job_for(workspace, material_id), "t", scraper=payment, database_url=url_db) is False
    assert material_row(workspace, material_id)["status"] == "failed"

    async def rate_limited(url):
        raise ScrapeError("Firecrawl rate limit reached", retryable=True)

    material_id = make_material(workspace)
    with pytest.raises(ScrapeError):
        await import_url_material(job_for(workspace, material_id), "t", scraper=rate_limited, database_url=url_db)
    row = material_row(workspace, material_id)
    assert row["status"] == "failed" and "rate limit" in row["error_message"]

    # The retry can claim the failed row again.
    async def ok(url):
        return ARTICLE, {}

    assert await import_url_material(job_for(workspace, material_id), "t", scraper=ok, database_url=url_db) is True
    row = material_row(workspace, material_id)
    assert row["status"] == "ready" and row["error_message"] is None and row["title"] == "example.com"


async def test_import_rejects_empty_pages(workspace):
    material_id = make_material(workspace)

    async def empty(url):
        return "   ", {}

    assert await import_url_material(job_for(workspace, material_id), "t", scraper=empty,
                                     database_url=workspace["database_url"]) is False
    assert material_row(workspace, material_id)["error_message"] == "No readable text was found at this address"


# --- Generation ---------------------------------------------------------------

def result(content: dict[str, Any] | None, raw: str = "") -> GenerationResult:
    return GenerationResult(content=content, provider="openai", model="gpt-test", raw_text=raw or json.dumps(content),
                            usage=Usage(100, 50, 150, None, "unknown"))


def drafts_for(ws: dict[str, Any], material_id: str) -> list[dict[str, Any]]:
    return db.fetch_all("SELECT * FROM drafts WHERE material_id = %s ORDER BY platform", (material_id,),
                        database_url=ws["database_url"])


def usage_rows(ws: dict[str, Any]) -> list[dict[str, Any]]:
    return db.fetch_all("SELECT * FROM ai_usage_logs WHERE workspace_id = %s", (ws["workspace_id"],),
                        database_url=ws["database_url"])


async def test_generates_one_awaiting_approval_draft_per_platform_once(workspace):
    material_id = make_material(workspace, status="ready", text=ARTICLE)
    job = gen_job(workspace, material_id, "x")
    prompts = []

    async def generator(prompt):
        prompts.append(prompt)
        return result({"thread": [{"tweetNumber": 1, "content": "Acme v2 is out (1/2)"},
                                  {"tweetNumber": 2, "content": "It adds timezone support (2/2)"}]})

    draft_id = await generate_draft(job, "t", generator=generator, database_url=workspace["database_url"])
    assert draft_id
    again = await generate_draft(job, "t", generator=generator, database_url=workspace["database_url"])
    assert again == draft_id and len(prompts) == 1  # redelivery: no second model call

    [draft] = drafts_for(workspace, material_id)
    assert draft["approval_status"] == "awaiting_approval" and draft["generation_status"] == "generated"
    assert draft["thread"] == [{"text": "Acme v2 is out (1/2)"}, {"text": "It adds timezone support (2/2)"}]
    assert ARTICLE in prompts[0]
    [usage] = usage_rows(workspace)
    assert (usage["total_tokens"], usage["cost_usd"], usage["cost_source"]) == (150, None, "unknown")
    assert usage["task_type"] == "draft_generation:x"


async def test_unusable_output_fails_the_draft_but_records_usage(workspace):
    material_id = make_material(workspace, status="ready", text=ARTICLE)

    async def generator(prompt):
        return result(None, raw="Sure! Here is your post")

    job = gen_job(workspace, material_id, "linkedin")
    assert await generate_draft(job, "t", generator=generator, database_url=workspace["database_url"]) is None
    [draft] = drafts_for(workspace, material_id)
    assert draft["generation_status"] == "failed" and "valid JSON" in draft["generation_error"]
    assert draft["approval_status"] == "draft"
    assert len(usage_rows(workspace)) == 1


async def test_transient_provider_errors_raise_and_can_be_retried(workspace):
    material_id = make_material(workspace, status="ready", text=ARTICLE)
    job = gen_job(workspace, material_id, "linkedin")

    async def flaky(prompt):
        raise AIProviderError("OpenAI is temporarily unavailable", retryable=True)

    with pytest.raises(AIProviderError):
        await generate_draft(job, "t", generator=flaky, database_url=workspace["database_url"])

    async def works(prompt):
        return result({"post": "Acme released version 2 of its scheduler."})

    draft_id = await generate_draft(job, "t", generator=works, database_url=workspace["database_url"])
    [draft] = drafts_for(workspace, material_id)
    assert draft["id"] == draft_id and draft["generation_status"] == "generated"
    assert draft["body"] == "Acme released version 2 of its scheduler."


async def test_does_not_generate_from_a_material_without_text(workspace):
    material_id = make_material(workspace, status="pending")

    async def generator(prompt):
        raise AssertionError("should not be called")

    assert await generate_draft(gen_job(workspace, material_id, "x"), "t", generator=generator,
                                database_url=workspace["database_url"]) is None
    assert drafts_for(workspace, material_id) == []


async def test_other_workspaces_cannot_generate_from_a_material(workspace):
    material_id = make_material(workspace, status="ready", text=ARTICLE)
    foreign = GenerateJob(workspaceId="ws_other", userId=workspace["user_id"], materialId=material_id, platform="x")

    async def generator(prompt):
        raise AssertionError("should not be called")

    assert await generate_draft(foreign, "t", generator=generator, database_url=workspace["database_url"]) is None


# --- Pure helpers -----------------------------------------------------------------

def test_x_posts_over_the_limit_are_flagged_not_cut():
    body, thread, warnings = parse_x({"thread": [{"content": "a" * 300}, {"content": "ok"}]})
    assert thread[0]["text"] == "a" * 300
    assert warnings == ["Post 1 is 300 characters; X allows 280."]


def test_long_material_is_truncated_in_the_prompt_and_reported():
    prompt, truncated = build_prompt("linkedin", "T", "x" * (MAX_SOURCE_CHARS + 10))
    assert truncated and "x" * (MAX_SOURCE_CHARS + 1) not in prompt
    assert "{{content}}" not in prompt and "{{title}}" not in prompt
