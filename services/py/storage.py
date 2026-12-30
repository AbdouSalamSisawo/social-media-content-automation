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
    # Keys are written by services/ts/storage/provider.ts and never start with
    # a separator. is_relative_to also rejects sibling folders that share the
    # root's name as a prefix (storage-evil/ next to storage/).
    if not key or key.startswith(("/", "\\")) or ".." in key.replace("\\", "/").split("/"):
        raise ValueError("Invalid storage key")
    base = root.resolve()
    full = (base / key).resolve()
    if full == base or not full.is_relative_to(base):
        raise ValueError("Invalid storage key")
    return full


def read_object_bytes(storage_key: str, settings: Optional[Settings] = None) -> bytes:
    cfg = settings or get_settings()
    if cfg.storage_provider in ("r2", "s3"):
        import boto3
        from botocore.config import Config

        endpoint = cfg.s3_endpoint or f"https://{cfg.r2_account_id}.r2.cloudflarestorage.com"
        client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=cfg.r2_access_key_id,
            aws_secret_access_key=cfg.r2_secret_access_key,
            region_name=cfg.s3_region or "auto",
            # Custom endpoints (R2, Oracle, MinIO) are addressed by path, as in
            # services/ts/storage/provider.ts; boto3 would otherwise put the
            # bucket in the host name, which such endpoints do not serve.
            config=Config(s3={"addressing_style": "path"}),
        )
        obj = client.get_object(Bucket=cfg.r2_bucket_name, Key=storage_key)
        return obj["Body"].read()

    root = _resolve_local_root(cfg)
    return _safe_local_path(root, storage_key).read_bytes()
