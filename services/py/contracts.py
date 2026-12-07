"""Canonical Pydantic event contracts shared with TypeScript Motia steps."""

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, HttpUrl


class ScrapeArticleInput(BaseModel):
    requestId: str = Field(min_length=1)
    url: HttpUrl
    timestamp: int
    workspaceId: Optional[str] = None
    campaignId: Optional[str] = None


class GenerateContentInput(BaseModel):
    requestId: str = Field(min_length=1)
    url: HttpUrl
    title: str = Field(min_length=1)
    content: str = Field(min_length=1)
    timestamp: int
    metadata: dict[str, Any] = Field(default_factory=dict)
    workspaceId: Optional[str] = None
    campaignId: Optional[str] = None


class ScheduleDraftInput(BaseModel):
    requestId: str = Field(min_length=1)
    url: HttpUrl
    title: str
    content: dict[str, Any]
    generatedAt: str
    originalUrl: str
    provider: Optional[str] = None
    model: Optional[str] = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class MaterialIngestEvent(BaseModel):
    materialId: str = Field(min_length=1)
    workspaceId: str = Field(min_length=1)
    ownerUserId: str = Field(min_length=1)
    campaignId: Optional[str] = None
    sourceType: Literal["url", "text", "pdf", "youtube", "image", "video"]
    sourceUrl: Optional[str] = None
    rawText: Optional[str] = None
    storageKey: Optional[str] = None
    mimeType: Optional[str] = None
    fileName: Optional[str] = None
