"""Lazy-validated application configuration for Python Motia steps and services."""

from dataclasses import dataclass
from typing import Optional
from pathlib import Path
import os
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(REPO_ROOT / ".env")


@dataclass(frozen=True)
class Settings:
    env: str
    database_url: str
    storage_provider: str
    local_storage_dir: str
    r2_account_id: str
    r2_access_key_id: str
    r2_secret_access_key: str
    r2_bucket_name: str
    r2_public_base_url: str
    s3_endpoint: str
    s3_region: str
    ai_provider: str
    openai_api_key: str
    openai_default_model: str
    openai_fast_model: str
    openai_vision_model: str
    ollama_base_url: str
    ollama_model: str
    ollama_local_only: bool
    # Optional OpenAI prices (USD per 1M tokens). When unset, costs are recorded as 'unknown'.
    openai_input_usd_per_1m: Optional[float]
    openai_output_usd_per_1m: Optional[float]
    firecrawl_api_key: str
    max_image_upload_bytes: int
    max_pdf_upload_bytes: int
    max_video_upload_bytes: int


def _optional_float(name: str) -> Optional[float]:
    raw = os.getenv(name, "").strip()
    if not raw:
        return None
    value = float(raw)
    if value < 0:
        raise ValueError(f"{name} must not be negative")
    return value


def get_settings() -> Settings:
    return Settings(
        env=os.getenv("NODE_ENV", "development"),
        database_url=os.getenv("DATABASE_URL", ""),
        storage_provider=os.getenv("STORAGE_PROVIDER", "local"),
        local_storage_dir=os.getenv("LOCAL_STORAGE_DIR", "./storage"),
        r2_account_id=os.getenv("R2_ACCOUNT_ID", ""),
        r2_access_key_id=os.getenv("R2_ACCESS_KEY_ID", ""),
        r2_secret_access_key=os.getenv("R2_SECRET_ACCESS_KEY", ""),
        r2_bucket_name=os.getenv("R2_BUCKET_NAME", ""),
        r2_public_base_url=os.getenv("R2_PUBLIC_BASE_URL", ""),
        s3_endpoint=os.getenv("S3_ENDPOINT", ""),
        s3_region=os.getenv("S3_REGION", "auto"),
        ai_provider=os.getenv("AI_PROVIDER", "auto"),
        openai_api_key=os.getenv("OPENAI_API_KEY", ""),
        openai_default_model=os.getenv("OPENAI_DEFAULT_MODEL", "gpt-4o"),
        openai_fast_model=os.getenv("OPENAI_FAST_MODEL", "gpt-4o-mini"),
        openai_vision_model=os.getenv("OPENAI_VISION_MODEL", "gpt-4o"),
        ollama_base_url=os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
        ollama_model=os.getenv("OLLAMA_MODEL", "deepseek-r1:1.5b"),
        ollama_local_only=os.getenv("OLLAMA_LOCAL_ONLY", "false").lower() == "true",
        openai_input_usd_per_1m=_optional_float("OPENAI_INPUT_USD_PER_1M"),
        openai_output_usd_per_1m=_optional_float("OPENAI_OUTPUT_USD_PER_1M"),
        firecrawl_api_key=os.getenv("FIRECRAWL_API_KEY", ""),
        max_image_upload_bytes=int(os.getenv("MAX_IMAGE_UPLOAD_MB", "25")) * 1024 * 1024,
        max_pdf_upload_bytes=int(os.getenv("MAX_PDF_UPLOAD_MB", "25")) * 1024 * 1024,
        max_video_upload_bytes=int(os.getenv("MAX_VIDEO_UPLOAD_MB", "500")) * 1024 * 1024,
    )
