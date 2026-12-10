"""Imports a material (web page, PDF or YouTube video) as text, then queues draft generation."""

from typing import Any

from motia import FlowContext, logger, queue

from services.py.contracts import TOPIC_GENERATE, TOPIC_MATERIAL_INGEST, GenerateJob, MaterialJob
from services.py.ingest import import_material
from services.py.queue import enqueue_async

config = {
    "name": "ImportMaterial",
    "description": "Extracts the text of a web page (Firecrawl), an uploaded PDF (pypdf) or a YouTube transcript and stores it on the material",
    "flows": ["content-generation"],
    "triggers": [queue(TOPIC_MATERIAL_INGEST, input=MaterialJob)],
    "enqueues": list(TOPIC_GENERATE.values()),
}


async def handler(job: MaterialJob, ctx: FlowContext[Any]) -> None:
    ready = await import_material(job, ctx.trace_id)
    logger.info("Material import finished", {"materialId": job.materialId, "ready": ready})
    if not ready:
        return
    # One message per platform: iii delivers each message to a single subscriber.
    for platform in dict.fromkeys(job.platforms):
        await enqueue_async(
            TOPIC_GENERATE[platform],
            GenerateJob(workspaceId=job.workspaceId, userId=job.userId, materialId=job.materialId, platform=platform),
        )
