from datetime import datetime, timezone
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from services.py.ai_provider import generate_structured_json
from services.py.contracts import GenerateContentInput


config = {
    'type': 'event',
    'name': 'TwitterGenerate',
    'description': 'Generates X (Twitter) thread using configured AI provider (OpenAI or Ollama)',
    'subscribes': ['generate-content'],
    'emits': ['twitter-schedule'],
    'input': GenerateContentInput.model_json_schema(),
    'flows': ['content-generation'],
}


async def handler(input, context):
    prompt_path = REPO_ROOT / 'prompts' / 'twitter-prompt.txt'
    prompt_template = prompt_path.read_text(encoding='utf-8')
    prompt = (
        prompt_template
        .replace('{{title}}', str(input['title']))
        .replace('{{content}}', str(input['content']))
    )

    context.logger.info('Twitter/X content generation started...')
    result = await generate_structured_json(prompt, fallback_key='text')

    context.logger.info(
        f"Twitter/X content generated via {result.provider}/{result.model}"
    )

    source_url = str(input['url'])
    await context.emit({
        'topic': 'twitter-schedule',
        'data': {
            'requestId': input['requestId'],
            'url': source_url,
            'title': input['title'],
            'content': result.content,
            'generatedAt': datetime.now(timezone.utc).isoformat(),
            'originalUrl': source_url,
            'provider': result.provider,
            'model': result.model,
            'metadata': input.get('metadata') or {},
        },
    })
