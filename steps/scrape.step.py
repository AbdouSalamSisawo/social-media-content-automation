from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from firecrawl import FirecrawlApp
from services.py.config import get_settings
from services.py.contracts import ScrapeArticleInput


config = {
    'type': 'event',
    'name': 'ScrapeArticle',
    'description': 'Scrapes article content using Firecrawl',
    'subscribes': ['scrape-article'],
    'emits': ['generate-content'],
    'input': ScrapeArticleInput.model_json_schema(),
    'flows': ['content-generation'],
}


def _extract_scrape_fields(scrape_result) -> tuple[bool, str, dict, str | None]:
    if isinstance(scrape_result, dict):
        success = bool(scrape_result.get('success', True))
        markdown = scrape_result.get('markdown') or ''
        metadata = scrape_result.get('metadata') or {}
        error = scrape_result.get('error')
        return success, markdown, metadata, error

    success = bool(getattr(scrape_result, 'success', True))
    markdown = getattr(scrape_result, 'markdown', None) or ''
    metadata = getattr(scrape_result, 'metadata', None) or {}
    if not isinstance(metadata, dict) and hasattr(metadata, 'model_dump'):
        metadata = metadata.model_dump()
    error = getattr(scrape_result, 'error', None)
    return success, markdown, metadata, error


async def handler(input, context):
    settings = get_settings()
    if not settings.firecrawl_api_key:
        raise RuntimeError('FIRECRAWL_API_KEY is not configured')

    target_url = str(input['url'])
    context.logger.info(f"Scraping article: {target_url}")

    app = FirecrawlApp(api_key=settings.firecrawl_api_key)
    scrape_result = app.scrape_url(target_url)

    success, content, metadata, error = _extract_scrape_fields(scrape_result)
    if not success:
        raise RuntimeError(f"Firecrawl scraping failed: {error or 'Unknown error'}")

    if not content.strip():
        raise RuntimeError(f"Firecrawl returned empty markdown content for {target_url}")

    title = (metadata.get('title') if isinstance(metadata, dict) else None) or 'Untitled Article'
    context.logger.info(f"Successfully scraped: {title} ({len(content)} characters)")

    await context.emit({
        'topic': 'generate-content',
        'data': {
            'requestId': input['requestId'],
            'url': target_url,
            'title': title,
            'content': content,
            'timestamp': input['timestamp'],
            'metadata': metadata if isinstance(metadata, dict) else {},
            'workspaceId': input.get('workspaceId'),
            'campaignId': input.get('campaignId'),
        },
    })
