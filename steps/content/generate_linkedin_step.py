"""Generates the LinkedIn draft for a material. The draft waits for approval."""

from typing import Any

from motia import FlowContext, logger, queue

from services.py.contracts import TOPIC_DRAFT_GENERATED, TOPIC_GENERATE, DraftGenerated, GenerateJob
from services.py.generation import generate_draft
from services.py.queue import enqueue_async

config = {
    "name": "GenerateLinkedInDraft",
    "description": "Writes a LinkedIn draft grounded in the material text",
    "flows": ["content-generation"],
    "triggers": [queue(TOPIC_GENERATE["linkedin"], input=GenerateJob)],
    "enqueues": [TOPIC_DRAFT_GENERATED],
}


async def handler(job: GenerateJob, ctx: FlowContext[Any]) -> None:
    if job.platform != "linkedin":
        logger.warn("Ignoring a job for another platform", {"materialId": job.materialId, "platform": job.platform})
        return
    draft_id = await generate_draft(job, ctx.trace_id)
    logger.info("LinkedIn draft generation finished", {"materialId": job.materialId, "draftId": draft_id})
    if draft_id:
        await enqueue_async(TOPIC_DRAFT_GENERATED, DraftGenerated(workspaceId=job.workspaceId, draftId=draft_id))
