import json
from pathlib import Path
from typing import get_args

from services.py import contracts

SPEC = json.loads((Path(__file__).resolve().parents[2] / "contracts" / "topics.json").read_text(encoding="utf-8"))

MODELS = {
    contracts.TOPIC_MATERIAL_INGEST: contracts.MaterialJob,
    contracts.TOPIC_GENERATE["linkedin"]: contracts.GenerateJob,
    contracts.TOPIC_GENERATE["x"]: contracts.GenerateJob,
    contracts.TOPIC_DRAFT_GENERATED: contracts.DraftGenerated,
}


def test_topics_match_the_shared_spec():
    assert sorted(SPEC["topics"]) == sorted(MODELS)
    for topic, model in MODELS.items():
        assert sorted(model.model_fields) == sorted(SPEC["topics"][topic]["required"])
        assert all(field.is_required() for field in model.model_fields.values())


def test_platforms_match_the_shared_spec():
    assert sorted(get_args(contracts.Platform)) == sorted(SPEC["platforms"])
    assert sorted(contracts.TOPIC_GENERATE) == sorted(SPEC["platforms"])


def test_messages_ignore_unknown_fields_and_reject_bad_platforms():
    job = contracts.MaterialJob.model_validate(
        {"workspaceId": "ws", "userId": "u", "materialId": "m", "platforms": ["x"], "future": 1}
    )
    assert job.platforms == ["x"]
    try:
        contracts.MaterialJob.model_validate({"workspaceId": "ws", "userId": "u", "materialId": "m", "platforms": ["myspace"]})
    except ValueError:
        pass
    else:
        raise AssertionError("unknown platform accepted")
