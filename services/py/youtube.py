"""YouTube transcripts as material text (youtube-transcript-api) and the
video title (YouTube's public oEmbed endpoint; no API key needed).

Only the captions YouTube already publishes are used. A video without
captions fails with a clear message: audio transcription is a later addition.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Iterable, Optional

VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
PREFERRED_LANGUAGES = ("en", "en-US", "en-GB")
PARAGRAPH_SECONDS = 60.0
# Non-speech cues such as [Music] or [Applause] add nothing to a post.
_CUE = re.compile(r"\[(?:[A-Za-z][A-Za-z ]{0,30})\]")
_SPACE = re.compile(r"\s+")


class YouTubeImportError(RuntimeError):
    """The video cannot be used as a source. The message is safe to show."""

    def __init__(self, message: str, *, retryable: bool) -> None:
        super().__init__(message)
        self.retryable = retryable


@dataclass
class YouTubeVideo:
    text: str
    language_code: str
    is_generated: bool
    duration_seconds: float
    title: Optional[str] = None
    channel: Optional[str] = None
    metadata: dict[str, Any] = field(default_factory=dict)


def watch_url(video_id: str) -> str:
    return f"https://www.youtube.com/watch?v={video_id}"


def transcript_to_text(snippets: Iterable[Any]) -> tuple[str, float]:
    """Joins caption snippets into paragraphs of about a minute each.

    Returns the text and the time the last caption ends, in seconds.
    """
    paragraphs: list[str] = []
    current: list[str] = []
    paragraph_end = PARAGRAPH_SECONDS
    end = 0.0
    for snippet in snippets:
        start = float(getattr(snippet, "start", 0.0) or 0.0)
        end = max(end, start + float(getattr(snippet, "duration", 0.0) or 0.0))
        text = _SPACE.sub(" ", _CUE.sub(" ", str(getattr(snippet, "text", "") or ""))).strip()
        if not text:
            continue
        if start >= paragraph_end and current:
            paragraphs.append(" ".join(current))
            current = []
            while paragraph_end <= start:
                paragraph_end += PARAGRAPH_SECONDS
        current.append(text)
    if current:
        paragraphs.append(" ".join(current))
    return "\n\n".join(paragraphs), end


def _pick_transcript(transcripts: Any) -> Any:
    """English if there is one (manual before auto-generated), else the first listed."""
    from youtube_transcript_api import NoTranscriptFound

    try:
        return transcripts.find_transcript(PREFERRED_LANGUAGES)
    except NoTranscriptFound:
        # TranscriptList yields manually created transcripts before generated ones.
        first = next(iter(transcripts), None)
        if first is None:
            raise
        return first


def fetch_transcript(video_id: str, *, api: Any = None) -> YouTubeVideo:
    """Fetches the best available transcript. Blocking: run it in a thread."""
    import requests
    from youtube_transcript_api import (
        AgeRestricted,
        CouldNotRetrieveTranscript,
        InvalidVideoId,
        NoTranscriptFound,
        RequestBlocked,
        TranscriptsDisabled,
        VideoUnavailable,
        VideoUnplayable,
        YouTubeRequestFailed,
        YouTubeTranscriptApi,
    )

    if not VIDEO_ID.match(video_id):
        raise YouTubeImportError("This is not a valid YouTube video address", retryable=False)
    client = api or YouTubeTranscriptApi()
    try:
        transcript = _pick_transcript(client.list(video_id))
        fetched = transcript.fetch()
    except TranscriptsDisabled as exc:
        raise YouTubeImportError("Captions are turned off for this video, so there is no transcript to work from", retryable=False) from exc
    except NoTranscriptFound as exc:
        raise YouTubeImportError("This video has no captions to work from", retryable=False) from exc
    except (VideoUnavailable, InvalidVideoId, VideoUnplayable) as exc:
        raise YouTubeImportError("This video is unavailable. It may be private, removed or region-locked", retryable=False) from exc
    except AgeRestricted as exc:
        raise YouTubeImportError("This video is age-restricted, so its transcript cannot be read", retryable=False) from exc
    except RequestBlocked as exc:
        # Usually a cloud server's IP address; retrying from the same machine does not help.
        raise YouTubeImportError("YouTube is blocking transcript requests from this server. Paste the transcript instead", retryable=False) from exc
    except YouTubeRequestFailed as exc:
        raise YouTubeImportError("YouTube did not respond. Trying again shortly", retryable=True) from exc
    except CouldNotRetrieveTranscript as exc:
        raise YouTubeImportError("The transcript could not be read from YouTube", retryable=False) from exc
    except requests.RequestException as exc:
        raise YouTubeImportError("YouTube could not be reached", retryable=True) from exc

    text, duration = transcript_to_text(fetched)
    return YouTubeVideo(
        text=text,
        language_code=str(getattr(fetched, "language_code", "") or transcript.language_code),
        is_generated=bool(getattr(fetched, "is_generated", transcript.is_generated)),
        duration_seconds=round(duration, 1),
    )


def fetch_title(video_id: str, *, session: Any = None, timeout: float = 10.0) -> tuple[Optional[str], Optional[str]]:
    """The video's title and channel name, or (None, None). Never raises."""
    import requests

    http = session or requests
    try:
        res = http.get(
            "https://www.youtube.com/oembed",
            params={"url": watch_url(video_id), "format": "json"},
            timeout=timeout,
        )
        if res.status_code != 200:
            return None, None
        data = res.json()
    except (requests.RequestException, ValueError):
        return None, None
    title = data.get("title") if isinstance(data, dict) else None
    channel = data.get("author_name") if isinstance(data, dict) else None
    return (
        title.strip()[:300] if isinstance(title, str) and title.strip() else None,
        channel.strip()[:200] if isinstance(channel, str) and channel.strip() else None,
    )


def fetch_video(video_id: str) -> YouTubeVideo:
    """Transcript and title of a video. Blocking: run it in a thread."""
    video = fetch_transcript(video_id)
    video.title, video.channel = fetch_title(video_id)
    return video
