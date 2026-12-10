"""YouTube transcripts: selection, formatting, error mapping, and the import branch. No network."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import pytest
import requests
from psycopg.types.json import Jsonb
from youtube_transcript_api import NoTranscriptFound, RequestBlocked, TranscriptsDisabled, VideoUnavailable, YouTubeRequestFailed

from services.py import db
from services.py.contracts import MaterialJob
from services.py.ingest import ImportFailure, import_material
from services.py.youtube import YouTubeImportError, YouTubeVideo, fetch_title, fetch_transcript, transcript_to_text

VIDEO = "dQw4w9WgXcQ"


@dataclass
class Snip:
    text: str
    start: float
    duration: float = 2.0


class FakeFetched(list):
    def __init__(self, snippets: list[Snip], language_code: str, is_generated: bool) -> None:
        super().__init__(snippets)
        self.language_code = language_code
        self.is_generated = is_generated


class FakeTranscript:
    def __init__(self, language_code: str, is_generated: bool, snippets: list[Snip]) -> None:
        self.language_code = language_code
        self.is_generated = is_generated
        self._snippets = snippets

    def fetch(self) -> FakeFetched:
        return FakeFetched(self._snippets, self.language_code, self.is_generated)


class FakeList:
    """Mimics TranscriptList: manual transcripts are listed before generated ones."""

    def __init__(self, *transcripts: FakeTranscript) -> None:
        self._all = sorted(transcripts, key=lambda t: t.is_generated)

    def __iter__(self):
        return iter(self._all)

    def find_transcript(self, codes):
        for code in codes:
            for t in self._all:
                if t.language_code == code:
                    return t
        raise NoTranscriptFound(VIDEO, codes, self)


class FakeApi:
    def __init__(self, result: Any) -> None:
        self.result = result

    def list(self, video_id: str):
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


# --- formatting -------------------------------------------------------------

def test_groups_captions_into_minute_paragraphs_and_drops_cues() -> None:
    text, end = transcript_to_text(
        [
            Snip("[Music]", 0),
            Snip("Welcome to the  launch.", 1),
            Snip("Here is what changed.", 30),
            Snip("[Applause] Version two ships today.", 61),
            Snip("", 90),
            Snip("Thanks for watching.", 185, 3),
        ]
    )
    assert text == "Welcome to the launch. Here is what changed.\n\nVersion two ships today.\n\nThanks for watching."
    assert end == 188


# --- fetch_transcript -------------------------------------------------------

def test_prefers_english_then_falls_back_to_the_first_manual_transcript() -> None:
    en_auto = FakeTranscript("en", True, [Snip("auto english", 0)])
    ms = FakeTranscript("ms", False, [Snip("manual malay", 0)])
    video = fetch_transcript(VIDEO, api=FakeApi(FakeList(ms, en_auto)))
    assert (video.text, video.language_code, video.is_generated) == ("auto english", "en", True)

    fr_auto = FakeTranscript("fr", True, [Snip("auto french", 0)])
    video = fetch_transcript(VIDEO, api=FakeApi(FakeList(fr_auto, ms)))
    assert (video.text, video.language_code, video.is_generated) == ("manual malay", "ms", False)


@pytest.mark.parametrize(
    ("error", "message", "retryable"),
    [
        (TranscriptsDisabled(VIDEO), "Captions are turned off", False),
        (VideoUnavailable(VIDEO), "unavailable", False),
        (RequestBlocked(VIDEO), "blocking transcript requests", False),
        (YouTubeRequestFailed(VIDEO, requests.HTTPError("503")), "did not respond", True),
        (requests.ConnectionError("down"), "could not be reached", True),
    ],
)
def test_maps_library_errors_to_actionable_messages(error: Exception, message: str, retryable: bool) -> None:
    with pytest.raises(YouTubeImportError, match=message) as info:
        fetch_transcript(VIDEO, api=FakeApi(error))
    assert info.value.retryable is retryable


def test_a_video_with_no_transcripts_at_all_has_no_captions() -> None:
    with pytest.raises(YouTubeImportError, match="no captions"):
        fetch_transcript(VIDEO, api=FakeApi(FakeList()))


def test_rejects_malformed_video_ids_before_any_request() -> None:
    with pytest.raises(YouTubeImportError, match="not a valid"):
        fetch_transcript("../../etc", api=FakeApi(AssertionError("must not be called")))


# --- fetch_title ------------------------------------------------------------

class FakeResponse:
    def __init__(self, status_code: int, payload: Any) -> None:
        self.status_code = status_code
        self._payload = payload

    def json(self) -> Any:
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class FakeSession:
    def __init__(self, response: Any) -> None:
        self.response = response
        self.calls: list[dict[str, Any]] = []

    def get(self, url: str, **kwargs: Any) -> Any:
        self.calls.append({"url": url, **kwargs})
        if isinstance(self.response, Exception):
            raise self.response
        return self.response


def test_reads_title_and_channel_from_oembed() -> None:
    session = FakeSession(FakeResponse(200, {"title": " Launch day ", "author_name": "Acme"}))
    assert fetch_title(VIDEO, session=session) == ("Launch day", "Acme")
    assert session.calls[0]["params"]["url"] == f"https://www.youtube.com/watch?v={VIDEO}"


@pytest.mark.parametrize(
    "response",
    [FakeResponse(404, {}), FakeResponse(200, ValueError("not json")), FakeResponse(200, ["x"]), requests.Timeout("slow")],
)
def test_title_lookup_never_fails_the_import(response: Any) -> None:
    assert fetch_title(VIDEO, session=FakeSession(response)) == (None, None)


# --- import_material for YouTube ---------------------------------------------

def make_youtube_material(ws: dict[str, Any], video_id: str = VIDEO) -> str:
    material_id = db.create_id("mat")
    db.execute(
        """
        INSERT INTO materials (id, workspace_id, owner_user_id, source_type, source_url, metadata)
        VALUES (%s, %s, %s, 'youtube', %s, %s)
        """,
        (material_id, ws["workspace_id"], ws["user_id"], f"https://www.youtube.com/watch?v={video_id}",
         Jsonb({"requestedPlatforms": ["x"], "youtube": {"videoId": video_id}})),
        database_url=ws["database_url"],
    )
    return material_id


def job_for(ws: dict[str, Any], material_id: str) -> MaterialJob:
    return MaterialJob(workspaceId=ws["workspace_id"], userId=ws["user_id"], materialId=material_id, platforms=["x"])


def row(ws: dict[str, Any], material_id: str) -> dict[str, Any]:
    return db.fetch_one("SELECT * FROM materials WHERE id = %s", (material_id,), database_url=ws["database_url"])


async def test_imports_a_transcript_with_title_and_details(workspace) -> None:
    material_id = make_youtube_material(workspace)
    requested: list[str] = []

    async def fetcher(video_id: str) -> YouTubeVideo:
        requested.append(video_id)
        return YouTubeVideo(text="Version two ships today.", language_code="en", is_generated=True,
                            duration_seconds=93.5, title="Launch day", channel="Acme")

    job = job_for(workspace, material_id)
    assert await import_material(job, "t", video_fetcher=fetcher, database_url=workspace["database_url"]) is True
    stored = row(workspace, material_id)
    assert stored["status"] == "ready"
    assert stored["title"] == "Launch day"
    assert stored["extracted_text"] == "Version two ships today."
    assert stored["metadata"]["youtube"] == {
        "videoId": VIDEO, "languageCode": "en", "autoGenerated": True, "durationSeconds": 93.5, "channel": "Acme",
    }
    assert await import_material(job, "t", video_fetcher=fetcher, database_url=workspace["database_url"]) is True
    assert requested == [VIDEO]


async def test_a_video_without_captions_fails_and_an_outage_is_retried(workspace) -> None:
    no_captions = make_youtube_material(workspace)

    async def disabled(video_id: str) -> YouTubeVideo:
        raise ImportFailure("Captions are turned off for this video", retryable=False)

    assert await import_material(job_for(workspace, no_captions), "t", video_fetcher=disabled, database_url=workspace["database_url"]) is False
    assert row(workspace, no_captions)["error_message"] == "Captions are turned off for this video"

    flaky = make_youtube_material(workspace)

    async def outage(video_id: str) -> YouTubeVideo:
        raise ImportFailure("YouTube could not be reached", retryable=True)

    with pytest.raises(ImportFailure):
        await import_material(job_for(workspace, flaky), "t", video_fetcher=outage, database_url=workspace["database_url"])
    assert row(workspace, flaky)["status"] == "failed"


async def test_refuses_a_material_without_a_valid_video_id(workspace) -> None:
    material_id = make_youtube_material(workspace, video_id="bad")

    async def never(video_id: str) -> YouTubeVideo:
        raise AssertionError("must not be called")

    assert await import_material(job_for(workspace, material_id), "t", video_fetcher=never, database_url=workspace["database_url"]) is False
    assert "not a valid YouTube" in row(workspace, material_id)["error_message"]
