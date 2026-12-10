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
