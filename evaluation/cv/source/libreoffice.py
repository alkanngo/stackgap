"""Writes three CVs as .docx (python-docx) and prints them to PDF with LibreOffice."""

import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Mm, Pt, RGBColor

import libreoffice_text as text

OUT = Path(__file__).resolve().parent.parent / "pdf"


def document(font, size, accent, footer):
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Mm(210), Mm(297)
    section.left_margin = section.right_margin = Mm(22)
    section.top_margin = section.bottom_margin = Mm(18)
    for name in ("Normal", "Title", "Heading 1", "Heading 2", "List Bullet"):
        style = doc.styles[name]
        style.font.name = font
        style.element.get_or_add_rPr().get_or_add_rFonts().attrib.clear()
        style.element.rPr.rFonts.set(
            "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}ascii", font
        )
        style.element.rPr.rFonts.set(
            "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}hAnsi", font
        )
        if name.startswith(("Title", "Heading")):
            style.font.color.rgb = RGBColor.from_string(accent)
    doc.styles["Normal"].font.size = Pt(size)
    line = section.footer.paragraphs[0]
    line.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = line.add_run(footer)
    run.font.size = Pt(7.5)
    return doc


def fill(doc, blocks):
    for kind, value in blocks:
        if kind == "title":
            doc.add_heading(value, 0)
        elif kind == "h1":
            doc.add_heading(value, 1)
        elif kind == "h2":
            doc.add_heading(value, 2)
        elif kind == "p":
            doc.add_paragraph(value)
        elif kind == "bullets":
            for item in value:
                doc.add_paragraph(item, style="List Bullet")
        elif kind == "lines":
            # One entry per line, a level at a tab stop.
            for left, right in value:
                paragraph = doc.add_paragraph()
                paragraph.paragraph_format.space_after = Pt(0)
                paragraph.paragraph_format.tab_stops.add_tab_stop(Mm(70))
                paragraph.add_run(f"{left}\t– {right}")
        elif kind == "break":
            doc.add_page_break()


with tempfile.TemporaryDirectory() as tmp:
    files = []
    for name, font, size, accent, footer, blocks in text.CVS:
        doc = document(font, size, accent, footer)
        fill(doc, blocks)
        path = Path(tmp) / f"{name}.docx"
        doc.save(path)
        files.append(str(path))
    subprocess.run(
        [
            "soffice",
            f"-env:UserInstallation=file://{tmp}/profile",
            "--headless",
            "--convert-to",
            "pdf",
            "--outdir",
            str(OUT),
            *files,
        ],
        check=True,
        stdout=sys.stderr,
    )
