"""Text generation through OpenAI or a local Ollama server, with usage reporting.

Every call returns token usage and a cost with its source, so the studio can
record AI spend without presenting a guess as a charge: OpenAI responses carry
no price, so their cost is 'unknown' unless a price is configured; Ollama runs
locally and costs nothing per call.
"""

from __future__ import annotations

import asyncio
import json
import re
from dataclasses import dataclass
from typing import Any, Optional

import openai
import requests

from services.py.config import Settings, get_settings


class AIProviderError(RuntimeError):
    """A generation call failed. `retryable` is True for transient failures."""

    def __init__(self, message: str, *, retryable: bool) -> None:
        super().__init__(message)
        self.retryable = retryable


@dataclass(frozen=True)
class Usage:
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    cost_usd: Optional[float] = None
    # One of: provider_reported, estimated, local_no_cost, unknown.
    cost_source: str = "unknown"


@dataclass(frozen=True)
class GenerationResult:
    content: Optional[dict[str, Any]]
    provider: str
    model: str
    raw_text: str
    usage: Usage


def extract_json_object(raw_text: str) -> Optional[dict[str, Any]]:
    """Parses a JSON object from model output, ignoring reasoning blocks and code fences."""
    cleaned = re.sub(r"<think>.*?</think>", "", raw_text or "", flags=re.DOTALL).strip()
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL).strip()
    candidates = [cleaned]
    match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
    if match:
        candidates.append(match.group(0))
    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict):
            return parsed
    return None


def _is_ollama_reachable(base_url: str, timeout: float = 1.5) -> bool:
    try:
        return requests.get(f"{base_url.rstrip('/')}/api/tags", timeout=timeout).status_code == 200
    except requests.RequestException:
        return False


def select_text_provider(settings: Settings, preferred_provider: Optional[str] = None) -> tuple[str, str]:
    """Returns ('openai' | 'ollama', model). Blocking: call it off the event loop."""
    mode = (preferred_provider or settings.ai_provider or "auto").lower()

    if mode == "ollama":
        if not _is_ollama_reachable(settings.ollama_base_url):
            raise AIProviderError("Ollama is selected but not reachable", retryable=True)
        return "ollama", settings.ollama_model

    if mode == "openai":
        if not settings.openai_api_key:
            raise AIProviderError("OpenAI is selected but OPENAI_API_KEY is not set", retryable=False)
        return "openai", settings.openai_default_model

    # Auto: OpenAI when configured (and local-only is off), otherwise Ollama.
    if settings.openai_api_key and not settings.ollama_local_only:
        return "openai", settings.openai_default_model
    if _is_ollama_reachable(settings.ollama_base_url):
        return "ollama", settings.ollama_model
    if settings.ollama_local_only:
        raise AIProviderError("OLLAMA_LOCAL_ONLY is on, but Ollama is not reachable", retryable=True)
    raise AIProviderError("No AI provider is available. Set OPENAI_API_KEY or run Ollama.", retryable=False)


def _openai_cost(settings: Settings, prompt_tokens: int, completion_tokens: int) -> tuple[Optional[float], str]:
    if settings.openai_input_usd_per_1m is None or settings.openai_output_usd_per_1m is None:
        return None, "unknown"
    cost = (
        prompt_tokens * settings.openai_input_usd_per_1m + completion_tokens * settings.openai_output_usd_per_1m
    ) / 1_000_000
    return round(cost, 6), "estimated"


_OPENAI_RETRYABLE = (openai.RateLimitError, openai.APITimeoutError, openai.APIConnectionError, openai.InternalServerError)


async def _generate_openai(settings: Settings, model: str, prompt: str, temperature: float, max_tokens: int):
    client = openai.AsyncOpenAI(api_key=settings.openai_api_key, max_retries=2, timeout=120)
    try:
        response = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=temperature,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
        )
    except _OPENAI_RETRYABLE as exc:
        raise AIProviderError(f"OpenAI is temporarily unavailable ({type(exc).__name__})", retryable=True) from exc
    except openai.APIStatusError as exc:
        # Messages from OpenAI never contain the API key; keep them short.
        raise AIProviderError(f"OpenAI rejected the request (HTTP {exc.status_code})", retryable=False) from exc
    finally:
        await client.close()

    raw_text = response.choices[0].message.content or ""
    usage = response.usage
    prompt_tokens = usage.prompt_tokens if usage else 0
    completion_tokens = usage.completion_tokens if usage else 0
    cost, source = _openai_cost(settings, prompt_tokens, completion_tokens)
    return raw_text, Usage(prompt_tokens, completion_tokens, prompt_tokens + completion_tokens, cost, source)


def _generate_ollama(settings: Settings, model: str, prompt: str, temperature: float):
    import ollama  # imported here: only needed when Ollama is used

    try:
        response = ollama.Client(host=settings.ollama_base_url, timeout=300).chat(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            format="json",
            options={"temperature": temperature},
        )
    except ollama.ResponseError as exc:
        raise AIProviderError(f"Ollama rejected the request: {str(exc)[:200]}", retryable=False) from exc
    except Exception as exc:  # connection errors from httpx
        raise AIProviderError("Ollama is not reachable", retryable=True) from exc

    prompt_tokens = int(response.get("prompt_eval_count") or 0)
    completion_tokens = int(response.get("eval_count") or 0)
    usage = Usage(prompt_tokens, completion_tokens, prompt_tokens + completion_tokens, 0.0, "local_no_cost")
    return response["message"]["content"] or "", usage


async def generate_structured_json(
    prompt: str,
    *,
    preferred_provider: Optional[str] = None,
    temperature: float = 0.7,
    max_tokens: int = 2000,
    settings: Optional[Settings] = None,
) -> GenerationResult:
    """Generates a JSON object. `content` is None when the output was not valid JSON."""
    cfg = settings or get_settings()
    provider, model = await asyncio.to_thread(select_text_provider, cfg, preferred_provider)

    if provider == "openai":
        raw_text, usage = await _generate_openai(cfg, model, prompt, temperature, max_tokens)
    else:
        raw_text, usage = await asyncio.to_thread(_generate_ollama, cfg, model, prompt, temperature)

    return GenerationResult(
        content=extract_json_object(raw_text), provider=provider, model=model, raw_text=raw_text, usage=usage
    )
