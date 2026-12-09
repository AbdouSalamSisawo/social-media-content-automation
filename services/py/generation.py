"""Draft generation for the content-generation flow.

One job per (material, platform). The draft row is claimed by a stable
generation key before any model call, so a redelivered message neither
creates a second draft nor pays for a second generation. Generated drafts wait
for approval: nothing here schedules or publishes.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Awaitable, Callable, Optional

from psycopg.types.json import Jsonb

from services.py import db
from services.py.ai_provider import AIProviderError, GenerationResult, generate_structured_json
from services.py.contracts import GenerateJob

FLOW_NAME = "content-generation"
PROMPTS_DIR = Path(__file__).resolve().parents[2] / "prompts"
PROMPT_FILES = {"linkedin": "linkedin-prompt.txt", "x": "twitter-prompt.txt"}
STEP_NAMES = {"linkedin": "GenerateLinkedInDraft", "x": "GenerateXDraft"}
STALE_AFTER = "15 minutes"
# Keeps prompts within small-model context windows; the reviewer is told when text was cut.
MAX_SOURCE_CHARS = 24_000
X_MAX_CHARS = 280
LINKEDIN_MAX_CHARS = 3_000

Generator = Callable[[str], Awaitable[GenerationResult]]


class GenerationOutputError(ValueError):
    """The model answered, but not with a usable draft."""


def build_prompt(platform: str, title: str, content: str) -> tuple[str, bool]:
    template = (PROMPTS_DIR / PROMPT_FILES[platform]).read_text(encoding="utf-8")
    truncated = len(content) > MAX_SOURCE_CHARS
    # Substitute content last so text inside the article cannot inject {{title}}.
    prompt = template.replace("{{title}}", title).replace("{{content}}", content[:MAX_SOURCE_CHARS])
    return prompt, truncated


def parse_linkedin(content: dict[str, Any]) -> tuple[str, list[dict[str, str]], list[str]]:
    post = content.get("post") or content.get("text")
    if not isinstance(post, str) or not post.strip():
        raise GenerationOutputError("The model did not return a LinkedIn post")
    post = post.strip()
    warnings = []
    if len(post) > LINKEDIN_MAX_CHARS:
        warnings.append(f"The post is {len(post)} characters; LinkedIn allows {LINKEDIN_MAX_CHARS}.")
    return post, [], warnings


def parse_x(content: dict[str, Any]) -> tuple[str, list[dict[str, str]], list[str]]:
    items = content.get("thread")
    texts: list[str] = []
    if isinstance(items, list):
        for item in items:
            text = item.get("content") if isinstance(item, dict) else item
            if isinstance(text, str) and text.strip():
                texts.append(text.strip())
    elif isinstance(content.get("text"), str) and content["text"].strip():
        texts.append(content["text"].strip())
    if not texts:
        raise GenerationOutputError("The model did not return any X posts")

    warnings = [
        f"Post {i} is {len(text)} characters; X allows {X_MAX_CHARS}."
        for i, text in enumerate(texts, start=1)
        if len(text) > X_MAX_CHARS
    ]
    if len(texts) > 50:
        warnings.append(f"The thread has {len(texts)} posts; Typefully accepts at most 50.")
    return "\n\n".join(texts), [{"text": text} for text in texts], warnings


PARSERS = {"linkedin": parse_linkedin, "x": parse_x}


def _claim_draft(job: GenerateJob, platform: str, material: dict[str, Any], database_url: Optional[str]) -> Optional[str]:
    row = db.fetch_one(
        f"""
        INSERT INTO drafts (
          id, workspace_id, owner_user_id, campaign_id, material_id, platform, title,
          generation_key, generation_status, generation_started_at, approval_status
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'generating', now(), 'draft')
        ON CONFLICT (workspace_id, generation_key) DO UPDATE
           SET generation_status = 'generating', generation_started_at = now(),
               generation_error = NULL, updated_at = now()
         WHERE drafts.generation_status = 'failed'
            OR (drafts.generation_status = 'generating'
                AND drafts.generation_started_at < now() - interval '{STALE_AFTER}')
        RETURNING id
        """,
        (
            db.create_id("drf"),
            job.workspaceId,
            job.userId,
            material["campaign_id"],
            job.materialId,
            platform,
            (material["title"] or "")[:300],
            f"material:{job.materialId}:{platform}",
        ),
        database_url=database_url,
    )
    return row["id"] if row else None


def _fail_draft(job: GenerateJob, draft_id: str, message: str, database_url: Optional[str]) -> None:
    db.execute(
        """
        UPDATE drafts SET generation_status = 'failed', generation_error = %s, updated_at = now()
         WHERE workspace_id = %s AND id = %s
        """,
        (message, job.workspaceId, draft_id),
        database_url=database_url,
    )


_USAGE_SQL = """
INSERT INTO ai_usage_logs (
  id, workspace_id, user_id, campaign_id, task_type, provider, model,
  prompt_tokens, completion_tokens, total_tokens, cost_usd, cost_source
) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
"""


def _usage_params(job: GenerateJob, material: dict[str, Any], result: GenerationResult, task_type: str) -> tuple[Any, ...]:
    usage = result.usage
    return (
        db.create_id("aiu"),
        job.workspaceId,
        job.userId,
        material["campaign_id"],
        task_type,
        result.provider,
        result.model,
        usage.prompt_tokens,
        usage.completion_tokens,
        usage.total_tokens,
        usage.cost_usd,
        usage.cost_source,
    )


def _save_generated(
    job: GenerateJob,
    draft_id: str,
    material: dict[str, Any],
    result: GenerationResult,
    body: str,
    thread: list[dict[str, str]],
    warnings: list[str],
    task_type: str,
    database_url: Optional[str],
) -> None:
    with db.get_connection(database_url) as conn, conn.transaction():
        conn.execute(
            """
            UPDATE drafts
               SET body = %s, thread = %s, warnings = %s, provider = %s, model = %s,
                   generation_status = 'generated', generation_error = NULL,
                   approval_status = 'awaiting_approval', updated_at = now()
             WHERE workspace_id = %s AND id = %s
            """,
            (body, Jsonb(thread), Jsonb(warnings), result.provider, result.model, job.workspaceId, draft_id),
        )
        conn.execute(_USAGE_SQL, _usage_params(job, material, result, task_type))


async def _default_generator(prompt: str) -> GenerationResult:
    return await generate_structured_json(prompt, temperature=0.7, max_tokens=2000)


async def generate_draft(
    job: GenerateJob,
    trace_id: str,
    *,
    generator: Generator = _default_generator,
    database_url: Optional[str] = None,
) -> Optional[str]:
    """Generates one platform draft. Returns the draft id to announce, or None.

    Transient provider failures are re-raised so the queue retries them; the
    draft is marked failed first so the retry can claim it again.
    """
    platform = job.platform
    step_name = STEP_NAMES[platform]

    def run(status: str, progress: int, message: str, error: Optional[str] = None, resource_id: Optional[str] = None) -> None:
        db.record_workflow_run(
            workspace_id=job.workspaceId, trace_id=trace_id, flow_name=FLOW_NAME, step_name=step_name,
            resource_type="draft" if resource_id else "material", resource_id=resource_id or job.materialId,
            status=status, progress_pct=progress, message=message, error_message=error, database_url=database_url,
        )

    material = db.fetch_one(
        """
        SELECT campaign_id, title, status, coalesce(extracted_text, raw_text, '') AS text
          FROM materials WHERE workspace_id = %s AND id = %s
        """,
        (job.workspaceId, job.materialId),
        database_url=database_url,
    )
    if not material:
        return None  # deleted while queued
    if material["status"] != "ready" or not material["text"].strip():
        run("failed", 100, f"{platform} draft not generated", "The material has no imported text yet")
        return None

    draft_id = _claim_draft(job, platform, material, database_url)
    if draft_id is None:
        existing = db.fetch_one(
            "SELECT id, generation_status FROM drafts WHERE workspace_id = %s AND generation_key = %s",
            (job.workspaceId, f"material:{job.materialId}:{platform}"),
            database_url=database_url,
        )
        # Generated by an earlier delivery: announce it again (the sync step is idempotent).
        return existing["id"] if existing and existing["generation_status"] == "generated" else None

    run("running", 20, f"Generating the {platform} draft", resource_id=draft_id)
    prompt, truncated = build_prompt(platform, material["title"] or "Untitled", material["text"])
    try:
        result = await generator(prompt)
    except AIProviderError as exc:
        _fail_draft(job, draft_id, str(exc), database_url)
        run("failed", 100, f"{platform} draft generation failed", str(exc), resource_id=draft_id)
        if exc.retryable:
            raise
        return None
    except Exception:
        _fail_draft(job, draft_id, "Unexpected error during generation", database_url)
        run("failed", 100, f"{platform} draft generation failed", "Unexpected error during generation", resource_id=draft_id)
        raise

    task_type = f"draft_generation:{platform}"
    try:
        if result.content is None:
            raise GenerationOutputError("The model did not return valid JSON")
        body, thread, warnings = PARSERS[platform](result.content)
    except GenerationOutputError as exc:
        # The call was still made (and possibly billed), so record its usage.
        db.execute(_USAGE_SQL, _usage_params(job, material, result, task_type), database_url=database_url)
        _fail_draft(job, draft_id, str(exc), database_url)
        run("failed", 100, f"{platform} draft generation failed", str(exc), resource_id=draft_id)
        return None

    if truncated:
        warnings.append(f"Only the first {MAX_SOURCE_CHARS:,} characters of the material were used.")
    _save_generated(job, draft_id, material, result, body, thread, warnings, task_type, database_url)
    run("completed", 100, f"{platform} draft ready for review", resource_id=draft_id)
    return draft_id
