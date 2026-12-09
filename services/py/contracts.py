"""Queue topic contracts shared with the TypeScript steps (services/ts/contracts.ts).

Messages carry IDs only: material text and drafts are read from PostgreSQL.
contracts/topics.json lists the topics and required fields; tests in both
languages check against it.

iii queues are competing consumers: each message goes to ONE subscriber, so
per-platform work uses one topic per platform.
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

TOPIC_MATERIAL_INGEST = "content.material.ingest"
TOPIC_GENERATE = {"linkedin": "content.generate.linkedin", "x": "content.generate.x"}
TOPIC_DRAFT_GENERATED = "content.draft.generated"

Platform = Literal["linkedin", "x"]


class _Message(BaseModel):
    # Ignore fields added by a newer producer instead of failing the job.
    model_config = ConfigDict(extra="ignore")


class MaterialJob(_Message):
    workspaceId: str = Field(min_length=1, max_length=64)
    userId: str = Field(min_length=1, max_length=64)
    materialId: str = Field(min_length=1, max_length=64)
    platforms: list[Platform] = Field(min_length=1)


class GenerateJob(_Message):
    workspaceId: str = Field(min_length=1, max_length=64)
    userId: str = Field(min_length=1, max_length=64)
    materialId: str = Field(min_length=1, max_length=64)
    platform: Platform


class DraftGenerated(_Message):
    workspaceId: str = Field(min_length=1, max_length=64)
    draftId: str = Field(min_length=1, max_length=64)
