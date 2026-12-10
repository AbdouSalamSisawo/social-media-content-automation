"""Text extraction from uploaded PDFs (pypdf).

Only PDFs with a text layer are supported. A scanned PDF (images of pages)
yields no text and fails with a clear message: OCR is a later addition.
"""

from __future__ import annotations

import io
import logging
from dataclasses import dataclass, field
from typing import Any

MAX_PAGES = 300
MIN_TEXT_CHARS = 20


class PdfExtractionError(ValueError):
    """The PDF cannot be used as a source. The message is safe to show."""


@dataclass
class PdfText:
    text: str
    page_count: int
    pages_read: int
    metadata: dict[str, Any] = field(default_factory=dict)


def _info(reader: Any) -> dict[str, Any]:
    try:
        info = reader.metadata
    except Exception:  # noqa: BLE001 - a broken info dictionary is not fatal
        return {}
    if not info:
        return {}
    out: dict[str, Any] = {}
    for key, name in (("title", "title"), ("author", "author"), ("subject", "subject")):
        value = getattr(info, name, None)
        if isinstance(value, str) and value.strip():
            out[key] = value.strip()[:300]
    return out


def extract_pdf_text(data: bytes, *, max_pages: int = MAX_PAGES) -> PdfText:
    """Returns the PDF's text, page by page, separated by blank lines.

    Raises PdfExtractionError for files that are not readable PDFs, are
    password-protected, or contain no selectable text.
    """
    from pypdf import PdfReader
    from pypdf.errors import FileNotDecryptedError, PdfReadError

    # pypdf logs every recoverable structural problem; they are not actionable here.
    logging.getLogger("pypdf").setLevel(logging.ERROR)

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            # Many PDFs are "encrypted" with an empty user password only to restrict printing.
            try:
                if not reader.decrypt(""):
                    raise PdfExtractionError("This PDF is password-protected. Remove the password and upload it again.")
            except (FileNotDecryptedError, NotImplementedError) as exc:
                raise PdfExtractionError("This PDF is password-protected. Remove the password and upload it again.") from exc
        page_count = len(reader.pages)
    except PdfExtractionError:
        raise
    except (PdfReadError, ValueError, KeyError, TypeError, OSError) as exc:
        raise PdfExtractionError("This file could not be read as a PDF. It may be damaged.") from exc

    texts: list[str] = []
    pages_read = min(page_count, max_pages)
    for index in range(pages_read):
        try:
            page_text = reader.pages[index].extract_text() or ""
        except Exception:  # noqa: BLE001 - skip a broken page, keep the rest
            continue
        page_text = page_text.strip()
        if page_text:
            texts.append(page_text)

    text = "\n\n".join(texts)
    if len(text) < MIN_TEXT_CHARS:
        raise PdfExtractionError(
            "No selectable text was found in this PDF. It may be a scan; OCR is not supported yet, so paste the text instead."
        )
    return PdfText(text=text, page_count=page_count, pages_read=pages_read, metadata=_info(reader))
