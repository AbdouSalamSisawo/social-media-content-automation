from dataclasses import replace
from pathlib import Path

import pytest

from services.py.config import get_settings
from services.py.storage import read_object_bytes


def _local(tmp_path: Path):
    root = tmp_path / "storage"
    root.mkdir()
    return root, replace(get_settings(), storage_provider="local", local_storage_dir=str(root))


def test_reads_an_object_written_under_the_root(tmp_path: Path) -> None:
    root, settings = _local(tmp_path)
    target = root / "originals" / "ws_1" / "2026-12-10" / "abc.pdf"
    target.parent.mkdir(parents=True)
    target.write_bytes(b"%PDF-1.7")
    assert read_object_bytes("originals/ws_1/2026-12-10/abc.pdf", settings) == b"%PDF-1.7"


@pytest.mark.parametrize("key", ["../secret.txt", "a/../../secret.txt", "/etc/passwd", "\\windows", "", "../storage-evil/x"])
def test_refuses_keys_outside_the_root(tmp_path: Path, key: str) -> None:
    _, settings = _local(tmp_path)
    (tmp_path / "secret.txt").write_text("no")
    (tmp_path / "storage-evil").mkdir()
    (tmp_path / "storage-evil" / "x").write_text("no")
    with pytest.raises(ValueError):
        read_object_bytes(key, settings)


def test_object_storage_is_addressed_by_path(monkeypatch: pytest.MonkeyPatch) -> None:
    """Oracle's and R2's S3 endpoints serve /bucket/key, not bucket.host/key."""
    import io

    import boto3

    calls = {}

    class FakeClient:
        def get_object(self, Bucket: str, Key: str):
            calls["object"] = (Bucket, Key)
            return {"Body": io.BytesIO(b"data")}

    def fake_client(service: str, **kwargs):
        calls["kwargs"] = kwargs
        return FakeClient()

    monkeypatch.setattr(boto3, "client", fake_client)
    settings = replace(
        get_settings(),
        storage_provider="s3",
        s3_endpoint="https://ns.compat.objectstorage.us-ashburn-1.oraclecloud.com",
        s3_region="us-ashburn-1",
        r2_bucket_name="studio-media",
    )
    assert read_object_bytes("originals/ws_1/a.pdf", settings) == b"data"
    assert calls["object"] == ("studio-media", "originals/ws_1/a.pdf")
    assert calls["kwargs"]["config"].s3 == {"addressing_style": "path"}
    assert calls["kwargs"]["region_name"] == "us-ashburn-1"
