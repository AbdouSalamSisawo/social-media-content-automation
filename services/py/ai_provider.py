"""Unified AI generation provider supporting both OpenAI and Ollama with capability-safe routing."""

from dataclasses import dataclass
import json
import re
from typing import Any, Optional
import requests
from openai import AsyncOpenAI

from services.py.config import Settings, get_settings


@dataclass(frozen=True)
class GenerationResult:
    content: dict[str, Any]
    provider: str
    model: str
    raw_text: str


def _extract_json_object(raw_text: str) -> Optional[dict[str, Any]]:
    cleaned = raw_text.strip()
    # Strip DeepSeek-R1 <think>...</think> blocks or markdown fences if present
    cleaned = re.sub(r"<think>.*?</think>", "", cleaned, flags=re.DOTALL).strip()
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                return None
    return None


def _is_ollama_reachable(base_url: str, timeout: float = 1.5) -> bool:
    try:
        resp = requests.get(f"{base_url.rstrip('/')}/api/tags", timeout=timeout)
        return resp.status_code == 200
    except requests.RequestException:
        return False


def select_text_provider(settings: Settings, preferred_provider: Optional[str] = None) -> tuple[str, str]:
    """Selects ('openai' | 'ollama', model_name) respecting privacy and availability."""
    mode = (preferred_provider or settings.ai_provider or "auto").lower()

    if mode == "ollama":
        if not _is_ollama_reachable(settings.ollama_base_url):
            raise RuntimeError(
                f"Ollama provider requested but server is unreachable at {settings.ollama_base_url}"
            )
        return "ollama", settings.ollama_model

    if mode == "openai":
        if not settings.openai_api_key:
            raise RuntimeError("OpenAI provider requested but OPENAI_API_KEY is not configured")
        return "openai", settings.openai_default_model

    # Auto mode: prefer OpenAI when configured (safe for 8 GB RAM dev laptops); fallback to Ollama
    if settings.openai_api_key and not settings.ollama_local_only:
        return "openai", settings.openai_default_model

    if _is_ollama_reachable(settings.ollama_base_url):
        return "ollama", settings.ollama_model

    if settings.ollama_local_only:
        raise RuntimeError("OLLAMA_LOCAL_ONLY is enabled, but Ollama is not reachable locally.")

    raise RuntimeError("No AI provider available. Configure OPENAI_API_KEY or run a local Ollama server.")


async def generate_structured_json(
    prompt: str,
    *,
    preferred_provider: Optional[str] = None,
    temperature: float = 0.7,
    max_tokens: int = 2000,
    fallback_key: str = "text",
    settings: Optional[Settings] = None,
) -> GenerationResult:
    cfg = settings or get_settings()
    provider, model = select_text_provider(cfg, preferred_provider=preferred_provider)

    if provider == "openai":
        client = AsyncOpenAI(api_key=cfg.openai_api_key)
        response = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=temperature,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
        )
        raw_text = response.choices[0].message.content or ""
    else:
        import ollama  # local import to keep startup light

        client = ollama.Client(host=cfg.ollama_base_url)
        response = client.chat(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            format="json",
            options={"temperature": temperature},
        )
        raw_text = response["message"]["content"]

    parsed = _extract_json_object(raw_text)
    if parsed is None:
        parsed = {fallback_key: raw_text.strip()}

    return GenerationResult(content=parsed, provider=provider, model=model, raw_text=raw_text)
