"""Source import for the content-generation flow.

Turns a material into plain text by source type: a web page (Firecrawl v2),
an uploaded PDF (pypdf) or a YouTube video's captions. The material row is claimed before any work so a
message delivered twice is processed once. A worker that died mid-import
leaves a 'processing' row; it can be claimed again after STALE_AFTER.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Optional
from urllib.parse import urlsplit

from services.py import db
from services.py.config import get_settings
from services.py.contracts import MaterialJob
from services.py.pdf import PdfExtractionError, extract_pdf_text
from services.py.storage import read_object_bytes
from services.py.youtube import VIDEO_ID, YouTubeImportError, YouTubeVideo, fetch_video

FLOW_NAME = "content-generation"
STEP_NAME = "ImportMaterial"
STALE_AFTER = "10 minutes"
MAX_STORED_CHARS = 200_000


class ImportFailure(RuntimeError):
    """A source could not be imported. The message is safe to show the user.

    retryable=True means the cause is probably temporary (rate limit, outage),
    so the queue should deliver the job again.
    """

    def __init__(self, message: str, *, retryable: bool) -> None:
        super().__init__(message)
        self.retryable = retryable


ScrapeResult = tuple[str, dict[str, Any]]  # (markdown, metadata)
Scraper = Callable[[str], Awaitable[ScrapeResult]]
ObjectReader = Callable[[str], Awaitable[bytes]]
VideoFetcher = Callable[[str], Awaitable[YouTubeVideo]]


def _firecrawl_scrape_sync(api_key: str, url: str) -> ScrapeResult:
    import firecrawl

    client = firecrawl.Firecrawl(api_key=api_key, max_retries=2)
    try:
        doc = client.scrape(url, formats=["markdown"], only_main_content=True, timeout=60_000)
    except firecrawl.PaymentRequiredError as exc:
        raise ImportFailure("Firecrawl credits are used up for this account", retryable=False) from exc
    except firecrawl.UnauthorizedError as exc:
        raise ImportFailure("Firecrawl rejected the API key", retryable=False) from exc
    except firecrawl.RateLimitError as exc:
        raise ImportFailure("Firecrawl rate limit reached", retryable=True) from exc
    except (firecrawl.RequestTimeoutError, firecrawl.InternalServerError) as exc:
        raise ImportFailure("Firecrawl is temporarily unavailable", retryable=True) from exc
    except firecrawl.WebsiteNotSupportedError as exc:
        raise ImportFailure("Firecrawl does not support this website", retryable=False) from exc
    except (firecrawl.DNSResolutionError, firecrawl.TLSError) as exc:
        raise ImportFailure("The website could not be reached", retryable=False) from exc
    except firecrawl.FirecrawlError as exc:
        status = getattr(exc, "status_code", None)
        retryable = status is None or status >= 500
        raise ImportFailure(f"The page could not be imported (Firecrawl {status or 'error'})", retryable=retryable) from exc

    meta = getattr(doc, "metadata", None)
    metadata = meta.model_dump(exclude_none=True) if hasattr(meta, "model_dump") else dict(meta or {})
    return getattr(doc, "markdown", None) or "", metadata


async def firecrawl_scraper(url: str) -> ScrapeResult:
    api_key = get_settings().firecrawl_api_key
    if not api_key:
        raise ImportFailure("URL import is not configured (FIRECRAWL_API_KEY is not set)", retryable=False)
    return await asyncio.to_thread(_firecrawl_scrape_sync, api_key, url)


_KEPT_METADATA = ("title", "description", "language", "og_site_name", "published_time", "source_url", "status_code")

# Source types this module imports. Pasted text needs no import.
IMPORTABLE_SOURCES = ("url", "pdf", "youtube")


@dataclass
class Extracted:
    text: str
    title: str
    metadata: dict[str, Any] = field(default_factory=dict)


async def storage_reader(key: str) -> bytes:
    try:
        return await asyncio.to_thread(read_object_bytes, key)
    except (FileNotFoundError, ValueError) as exc:
        raise ImportFailure("The uploaded file is missing from storage. Upload it again.", retryable=False) from exc
    except Exception as exc:  # noqa: BLE001 - object storage outages are worth a retry
        raise ImportFailure("File storage is temporarily unavailable", retryable=True) from exc


async def _extract_url(row: dict[str, Any], scraper: Scraper) -> Extracted:
    url = row["source_url"]
    markdown, metadata = await scraper(url)
    kept = {key: metadata[key] for key in _KEPT_METADATA if metadata.get(key) not in (None, "", [])}
    title = str(kept.get("title") or urlsplit(url).hostname or "Untitled")
    return Extracted(text=markdown, title=title, metadata={"source": kept})


async def _extract_pdf(row: dict[str, Any], reader: ObjectReader) -> Extracted:
    file = (row.get("metadata") or {}).get("file") or {}
    key = file.get("storageKey")
    if not isinstance(key, str) or not key:
        raise ImportFailure("The uploaded file is missing from storage. Upload it again.", retryable=False)
    data = await reader(key)
    try:
        pdf = await asyncio.to_thread(extract_pdf_text, data)
    except PdfExtractionError as exc:
        raise ImportFailure(str(exc), retryable=False) from exc
    # The title the user gave (or the file name) wins over the PDF's own metadata.
    title = row.get("title") or pdf.metadata.get("title") or "Untitled PDF"
    return Extracted(
        text=pdf.text,
        title=title,
        metadata={"pdf": {"pageCount": pdf.page_count, "pagesRead": pdf.pages_read, **pdf.metadata}},
    )


async def youtube_fetcher(video_id: str) -> YouTubeVideo:
    try:
        return await asyncio.to_thread(fetch_video, video_id)
    except YouTubeImportError as exc:
        raise ImportFailure(str(exc), retryable=exc.retryable) from exc


async def _extract_youtube(row: dict[str, Any], fetcher: VideoFetcher) -> Extracted:
    video_id = ((row.get("metadata") or {}).get("youtube") or {}).get("videoId")
    if not isinstance(video_id, str) or not VIDEO_ID.match(video_id):
        raise ImportFailure("This is not a valid YouTube video address", retryable=False)
    video = await fetcher(video_id)
    details: dict[str, Any] = {
        "videoId": video_id,
        "languageCode": video.language_code,
        "autoGenerated": video.is_generated,
        "durationSeconds": video.duration_seconds,
    }
    if video.channel:
        details["channel"] = video.channel
    return Extracted(text=video.text, title=video.title or f"YouTube video {video_id}", metadata={"youtube": details})


def _claim(job: MaterialJob, database_url: Optional[str]) -> Optional[dict[str, Any]]:
    return db.fetch_one(
        f"""
        UPDATE materials SET status = 'processing', error_message = NULL, updated_at = now()
         WHERE workspace_id = %s AND id = %s AND source_type = ANY(%s)
           AND (status IN ('pending', 'failed')
                OR (status = 'processing' AND updated_at < now() - interval '{STALE_AFTER}'))
        RETURNING source_type, source_url, title, metadata
        """,
        (job.workspaceId, job.materialId, list(IMPORTABLE_SOURCES)),
        database_url=database_url,
    )


_STARTED = {"url": "Importing the page", "pdf": "Reading the PDF", "youtube": "Fetching the video transcript"}
_EMPTY = {
    "url": "No readable text was found at this address",
    "pdf": "No readable text was found in this PDF",
    "youtube": "The video's captions contain no text",
}


async def import_material(
    job: MaterialJob,
    trace_id: str,
    *,
    scraper: Scraper = firecrawl_scraper,
    object_reader: ObjectReader = storage_reader,
    video_fetcher: VideoFetcher = youtube_fetcher,
    database_url: Optional[str] = None,
) -> bool:
    """Imports a material's text. Returns True when it is ready for generation.

    Raises ImportFailure only for transient failures, so the queue retries them.
    """

    def run(status: str, progress: int, message: str, error: Optional[str] = None) -> None:
        db.record_workflow_run(
            workspace_id=job.workspaceId, trace_id=trace_id, flow_name=FLOW_NAME, step_name=STEP_NAME,
            resource_type="material", resource_id=job.materialId, status=status, progress_pct=progress,
            message=message, error_message=error, database_url=database_url,
        )

    def fail(message: str) -> None:
        db.update_material_status(job.materialId, job.workspaceId, status="failed", error_message=message, database_url=database_url)
        run("failed", 100, "Import failed", message)

    claimed = _claim(job, database_url)
    if not claimed:
        current = db.fetch_one(
            "SELECT status FROM materials WHERE workspace_id = %s AND id = %s",
            (job.workspaceId, job.materialId),
            database_url=database_url,
        )
        # Already imported by an earlier delivery: let generation proceed (it is idempotent too).
        return bool(current and current["status"] == "ready")

    source_type = claimed["source_type"]
    run("running", 10, _STARTED[source_type])
    try:
        if source_type == "url":
            extracted = await _extract_url(claimed, scraper)
        elif source_type == "pdf":
            extracted = await _extract_pdf(claimed, object_reader)
        else:
            extracted = await _extract_youtube(claimed, video_fetcher)
    except ImportFailure as exc:
        fail(str(exc))
        if exc.retryable:
            raise
        return False

    text = extracted.text.strip()
    if not text:
        fail(_EMPTY[source_type])
        return False

    truncated = len(text) > MAX_STORED_CHARS
    db.update_material_status(
        job.materialId,
        job.workspaceId,
        status="ready",
        title=extracted.title[:300],
        extracted_text=text[:MAX_STORED_CHARS],
        metadata={**(claimed.get("metadata") or {}), **extracted.metadata, "truncated": truncated},
        database_url=database_url,
    )
    run("completed", 100, f"Imported {len(text):,} characters")
    return True
