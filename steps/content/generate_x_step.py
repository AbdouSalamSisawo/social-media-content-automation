"""Generates the X draft for a material. The draft waits for approval."""

from typing import Any

from motia import FlowContext, logger, queue

from services.py.contracts import TOPIC_GENERATE, GenerateJob
from services.py.generation import generate_draft

config = {
    "name": "GenerateXDraft",
    "description": "Writes a X draft grounded in the material text",
    "flows": ["content-generation"],
    "triggers": [queue(TOPIC_GENERATE["x"], input=GenerateJob)],
    "enqueues": [],
}


async def handler(job: GenerateJob, ctx: FlowContext[Any]) -> None:
    if job.platform != "x":
        logger.warn("Ignoring a job for another platform", {"materialId": job.materialId, "platform": job.platform})
        return
    draft_id = await generate_draft(job, ctx.trace_id)
    logger.info("X draft generation finished", {"materialId": job.materialId, "draftId": draft_id})
