"""Storage reader/writer for Python ingestion and media steps (Local FS + Cloudflare R2/S3)."""

from pathlib import Path
from typing import Optional

from services.py.config import REPO_ROOT, Settings, get_settings


def _resolve_local_root(settings: Settings) -> Path:
    path = Path(settings.local_storage_dir)
    if not path.is_absolute():
        path = REPO_ROOT / path
    path.mkdir(parents=True, exist_ok=True)
    return path


def _safe_local_path(root: Path, key: str) -> Path:
    cleaned = key.lstrip("/\\")
    full = (root / cleaned).resolve()
    if not str(full).startswith(str(root.resolve())):
        raise ValueError("Invalid storage key path traversal")
    return full


def read_object_bytes(storage_key: str, settings: Optional[Settings] = None) -> bytes:
    cfg = settings or get_settings()
    if cfg.storage_provider in ("r2", "s3"):
        import boto3

        endpoint = cfg.s3_endpoint or f"https://{cfg.r2_account_id}.r2.cloudflarestorage.com"
        client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=cfg.r2_access_key_id,
            aws_secret_access_key=cfg.r2_secret_access_key,
            region_name=cfg.s3_region or "auto",
        )
        obj = client.get_object(Bucket=cfg.r2_bucket_name, Key=storage_key)
        return obj["Body"].read()

    root = _resolve_local_root(cfg)
    return _safe_local_path(root, storage_key).read_bytes()
