"""Unit tests for libmagic + OOXML/ODF ContentInspector allowlist/denylist (T045)."""

from __future__ import annotations

import struct
import zipfile
import zlib
from pathlib import Path

import pytest
from app.config import DEFAULT_ALLOWED_CONTENT_TYPES
from app.infrastructure.content_inspection import ContentInspector, DisallowedContentTypeError


def _make_minimal_png() -> bytes:
    def _chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    idat = zlib.compress(b"\x00\xff\x00\x00")
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", idat)
        + _chunk(b"IEND", b"")
    )


def _make_minimal_jpeg() -> bytes:
    return (
        b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
        b"\xff\xdb\x00\x43\x00" + b"\x08" * 64 + b"\xff\xd9"
    )


def _make_minimal_tiff() -> bytes:
    # Little-endian TIFF header + 1 IFD entry
    return b"II*\x00\x08\x00\x00\x00\x00\x00\x00\x00\x00\x00"


def _write_zip(path: Path, entries: dict[str, bytes]) -> Path:
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, content in entries.items():
            zf.writestr(name, content)
    return path


@pytest.fixture
def inspector() -> ContentInspector:
    return ContentInspector(DEFAULT_ALLOWED_CONTENT_TYPES)


def test_accepts_valid_pdf_images_and_plain_text(
    inspector: ContentInspector, tmp_path: Path
) -> None:
    pdf = tmp_path / "sample.bin"
    pdf.write_bytes(b"%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n")
    assert inspector.inspect_file_sync(pdf) == "application/pdf"

    png = tmp_path / "scan.bin"
    png.write_bytes(_make_minimal_png())
    assert inspector.inspect_file_sync(png) == "image/png"

    jpg = tmp_path / "photo.bin"
    jpg.write_bytes(_make_minimal_jpeg())
    assert inspector.inspect_file_sync(jpg) == "image/jpeg"

    tif = tmp_path / "archive.bin"
    tif.write_bytes(_make_minimal_tiff())
    assert inspector.inspect_file_sync(tif) == "image/tiff"

    txt = tmp_path / "notes.bin"
    txt.write_text("متن سند آرشیوی فارسی و انگلیسی\nLine 2\n", encoding="utf-8")
    assert inspector.inspect_file_sync(txt) == "text/plain"


def test_accepts_verified_ooxml_and_odf_office_containers(
    inspector: ContentInspector, tmp_path: Path
) -> None:
    docx = _write_zip(
        tmp_path / "letter.docx",
        {
            "[Content_Types].xml": b"<Types/>",
            "word/document.xml": b"<w:document/>",
        },
    )
    assert (
        inspector.inspect_file_sync(docx)
        == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )

    xlsx = _write_zip(
        tmp_path / "budget.xlsx",
        {
            "[Content_Types].xml": b"<Types/>",
            "xl/workbook.xml": b"<workbook/>",
        },
    )
    assert (
        inspector.inspect_file_sync(xlsx)
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )

    odt = _write_zip(
        tmp_path / "memo.odt",
        {
            "mimetype": b"application/vnd.oasis.opendocument.text",
            "content.xml": b"<office:document-content/>",
        },
    )
    assert inspector.inspect_file_sync(odt) == "application/vnd.oasis.opendocument.text"


def test_rejects_executables_scripts_html_svg_and_arbitrary_zip(
    inspector: ContentInspector, tmp_path: Path
) -> None:
    # 1. ELF executable spoofed with .pdf extension
    elf = tmp_path / "spoofed_elf.pdf"
    elf.write_bytes(b"\x7fELF\x02\x01\x01\x00" + b"\x00" * 56)
    with pytest.raises(DisallowedContentTypeError):
        inspector.inspect_file_sync(elf)

    # 2. Shell script spoofed with .txt extension
    sh = tmp_path / "spoofed_sh.txt"
    sh.write_text("#!/bin/sh\necho pwned\n", encoding="utf-8")
    with pytest.raises(DisallowedContentTypeError):
        inspector.inspect_file_sync(sh)

    # 3. HTML active content spoofed with .txt extension
    html = tmp_path / "spoofed_html.txt"
    html.write_text("<!DOCTYPE html><html><body><script>alert(1)</script></body></html>")
    with pytest.raises(DisallowedContentTypeError):
        inspector.inspect_file_sync(html)

    # 4. SVG active XML spoofed with .png extension
    svg = tmp_path / "spoofed_svg.png"
    svg.write_text(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
        encoding="utf-8",
    )
    with pytest.raises(DisallowedContentTypeError):
        inspector.inspect_file_sync(svg)

    # 5. Arbitrary non-Office ZIP archive spoofed as .docx
    bad_zip = _write_zip(tmp_path / "arbitrary.docx", {"malware.exe": b"MZ\x90\x00"})
    with pytest.raises(DisallowedContentTypeError):
        inspector.inspect_file_sync(bad_zip)

    # 6. Empty file
    empty = tmp_path / "empty.pdf"
    empty.write_bytes(b"")
    with pytest.raises(DisallowedContentTypeError):
        inspector.inspect_file_sync(empty)
