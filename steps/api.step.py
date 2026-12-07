from pathlib import Path
import sys
import time
from pydantic import BaseModel, HttpUrl

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


class RequestBody(BaseModel):
    url: HttpUrl
    workspaceId: str | None = None
    campaignId: str | None = None


class SuccessResponse(BaseModel):
    message: str
    requestId: str
    url: str
    status: str


class ErrorResponse(BaseModel):
    error: str


config = {
    'type': 'api',
    'name': 'ContentGenerationAPI',
    'description': 'Triggers content generation from article URL',
    'path': '/generate-content',
    'method': 'POST',
    'bodySchema': RequestBody.model_json_schema(),
    'responseSchema': {
        200: SuccessResponse.model_json_schema(),
        400: ErrorResponse.model_json_schema(),
    },
    'emits': ['scrape-article'],
    'flows': ['content-generation'],
}


async def handler(req, context):
    body = req.get('body') or {}
    url = str(body.get('url', '')).strip()
    if not url:
        return {'status': 400, 'body': {'error': 'A valid article URL is required'}}

    context.logger.info('Starting content generation workflow...')

    await context.emit({
        'topic': 'scrape-article',
        'data': {
            'requestId': context.trace_id,
            'url': url,
            'timestamp': int(time.time() * 1000),
            'workspaceId': body.get('workspaceId'),
            'campaignId': body.get('campaignId'),
        },
    })

    return {
        'status': 200,
        'body': {
            'message': 'Content generation started',
            'requestId': context.trace_id,
            'url': url,
            'status': 'processing',
        },
    }
