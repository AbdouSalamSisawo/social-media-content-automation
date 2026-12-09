"""URL import for the content-generation flow (Firecrawl v2).

The material row is claimed before scraping so a message delivered twice is
scraped once. A worker that died mid-scrape leaves a 'processing' row; it can
be claimed again after STALE_AFTER.
"""

from __future__ import annotations

import asyncio
from typing import Any, Awaitable, Callable, Optional
from urllib.parse import urlsplit

from services.py import db
from services.py.config import get_settings
from services.py.contracts import MaterialJob

FLOW_NAME = "content-generation"
STEP_NAME = "ImportUrlMaterial"
STALE_AFTER = "10 minutes"
MAX_STORED_CHARS = 200_000


class ScrapeError(RuntimeError):
    def __init__(self, message: str, *, retryable: bool) -> None:
        super().__init__(message)
        self.retryable = retryable


ScrapeResult = tuple[str, dict[str, Any]]  # (markdown, metadata)
Scraper = Callable[[str], Awaitable[ScrapeResult]]


def _firecrawl_scrape_sync(api_key: str, url: str) -> ScrapeResult:
    import firecrawl

    client = firecrawl.Firecrawl(api_key=api_key, max_retries=2)
    try:
        doc = client.scrape(url, formats=["markdown"], only_main_content=True, timeout=60_000)
    except firecrawl.PaymentRequiredError as exc:
        raise ScrapeError("Firecrawl credits are used up for this account", retryable=False) from exc
    except firecrawl.UnauthorizedError as exc:
        raise ScrapeError("Firecrawl rejected the API key", retryable=False) from exc
    except firecrawl.RateLimitError as exc:
        raise ScrapeError("Firecrawl rate limit reached", retryable=True) from exc
    except (firecrawl.RequestTimeoutError, firecrawl.InternalServerError) as exc:
        raise ScrapeError("Firecrawl is temporarily unavailable", retryable=True) from exc
    except firecrawl.WebsiteNotSupportedError as exc:
        raise ScrapeError("Firecrawl does not support this website", retryable=False) from exc
    except (firecrawl.DNSResolutionError, firecrawl.TLSError) as exc:
        raise ScrapeError("The website could not be reached", retryable=False) from exc
    except firecrawl.FirecrawlError as exc:
        status = getattr(exc, "status_code", None)
        retryable = status is None or status >= 500
        raise ScrapeError(f"The page could not be imported (Firecrawl {status or 'error'})", retryable=retryable) from exc

    meta = getattr(doc, "metadata", None)
    metadata = meta.model_dump(exclude_none=True) if hasattr(meta, "model_dump") else dict(meta or {})
    return getattr(doc, "markdown", None) or "", metadata


async def firecrawl_scraper(url: str) -> ScrapeResult:
    api_key = get_settings().firecrawl_api_key
    if not api_key:
        raise ScrapeError("URL import is not configured (FIRECRAWL_API_KEY is not set)", retryable=False)
    return await asyncio.to_thread(_firecrawl_scrape_sync, api_key, url)


_KEPT_METADATA = ("title", "description", "language", "og_site_name", "published_time", "source_url", "status_code")


def _claim(job: MaterialJob, database_url: Optional[str]) -> Optional[dict[str, Any]]:
    return db.fetch_one(
        f"""
        UPDATE materials SET status = 'processing', error_message = NULL, updated_at = now()
         WHERE workspace_id = %s AND id = %s AND source_type = 'url'
           AND (status IN ('pending', 'failed')
                OR (status = 'processing' AND updated_at < now() - interval '{STALE_AFTER}'))
        RETURNING source_url, metadata
        """,
        (job.workspaceId, job.materialId),
        database_url=database_url,
    )


async def import_url_material(
    job: MaterialJob,
    trace_id: str,
    *,
    scraper: Scraper = firecrawl_scraper,
    database_url: Optional[str] = None,
) -> bool:
    """Imports a URL material. Returns True when the material is ready for generation.

    Raises ScrapeError only for transient failures, so the queue retries them.
    """

    def run(status: str, progress: int, message: str, error: Optional[str] = None) -> None:
        db.record_workflow_run(
            workspace_id=job.workspaceId, trace_id=trace_id, flow_name=FLOW_NAME, step_name=STEP_NAME,
            resource_type="material", resource_id=job.materialId, status=status, progress_pct=progress,
            message=message, error_message=error, database_url=database_url,
        )

    claimed = _claim(job, database_url)
    if not claimed:
        current = db.fetch_one(
            "SELECT status FROM materials WHERE workspace_id = %s AND id = %s",
            (job.workspaceId, job.materialId),
            database_url=database_url,
        )
        # Already imported by an earlier delivery: let generation proceed (it is idempotent too).
        return bool(current and current["status"] == "ready")

    url = claimed["source_url"]
    run("running", 10, "Importing the page")
    try:
        markdown, metadata = await scraper(url)
    except ScrapeError as exc:
        db.update_material_status(job.materialId, job.workspaceId, status="failed", error_message=str(exc), database_url=database_url)
        run("failed", 100, "Import failed", str(exc))
        if exc.retryable:
            raise
        return False

    text = markdown.strip()
    if not text:
        message = "No readable text was found at this address"
        db.update_material_status(job.materialId, job.workspaceId, status="failed", error_message=message, database_url=database_url)
        run("failed", 100, "Import failed", message)
        return False

    kept = {key: metadata[key] for key in _KEPT_METADATA if metadata.get(key) not in (None, "", [])}
    truncated = len(text) > MAX_STORED_CHARS
    title = str(kept.get("title") or urlsplit(url).hostname or "Untitled")[:300]
    db.update_material_status(
        job.materialId,
        job.workspaceId,
        status="ready",
        title=title,
        extracted_text=text[:MAX_STORED_CHARS],
        metadata={**(claimed.get("metadata") or {}), "source": kept, "truncated": truncated},
        database_url=database_url,
    )
    run("completed", 100, f"Imported {len(text):,} characters")
    return True
