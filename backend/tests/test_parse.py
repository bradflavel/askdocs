from pathlib import Path

import pytest
from reportlab.pdfgen import canvas

from app.documents import parse
from app.documents.parse import (
    FallbackParserUnavailable,
    NoTextLayerError,
    parse_document,
    should_fallback_to_unstructured,
)


def make_pdf(path: Path, pages: list[str]) -> Path:
    c = canvas.Canvas(str(path))
    for text in pages:
        if text:
            c.drawString(72, 720, text)
        c.showPage()
    c.save()
    return path


def test_short_text_is_trusted():
    assert should_fallback_to_unstructured([(1, "Invoice 42. Total $10.")]) is False


def test_no_text_falls_back():
    assert should_fallback_to_unstructured([(1, ""), (2, "   ")]) is True


def test_mostly_empty_pages_fall_back():
    pages = [(1, "Cover page")] + [(i, "") for i in range(2, 6)]
    assert should_fallback_to_unstructured(pages) is True


def test_short_pdf_ingests(tmp_path):
    pdf = make_pdf(tmp_path / "invoice.pdf", ["Invoice 42. Total due: $10.00."])
    pages = parse_document(pdf)
    assert "Invoice 42" in pages[0][1]


def test_keeps_pypdf_text_when_fallback_missing(tmp_path, monkeypatch):
    def unavailable(path):
        raise FallbackParserUnavailable("not installed")

    monkeypatch.setattr(parse, "parse_pdf_unstructured", unavailable)
    pdf = make_pdf(tmp_path / "mixed.pdf", ["Short note", "", ""])
    pages = parse_document(pdf)
    assert "Short note" in pages[0][1]


def test_scanned_pdf_gets_clear_error(tmp_path, monkeypatch):
    def unavailable(path):
        raise FallbackParserUnavailable("not installed")

    monkeypatch.setattr(parse, "parse_pdf_unstructured", unavailable)
    pdf = make_pdf(tmp_path / "scan.pdf", ["", ""])
    with pytest.raises(NoTextLayerError):
        parse_document(pdf)
