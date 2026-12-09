"""Enqueueing from async Python steps.

Motia's Python `enqueue` is synchronous and refuses to run on the event-loop
thread, so async handlers send it to a worker thread.
"""

from __future__ import annotations

import asyncio
from typing import Any

from pydantic import BaseModel


async def enqueue_async(topic: str, data: BaseModel | dict[str, Any]) -> None:
    from motia import enqueue  # imported lazily so services stay importable in tests

    payload = data.model_dump() if isinstance(data, BaseModel) else data
    await asyncio.to_thread(enqueue, {"topic": topic, "data": payload})
