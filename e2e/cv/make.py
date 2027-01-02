"""Writes the PDFs of the CV tests. Everyone and everything in them is invented: example.com and a
Swedish number from the range set aside for fiction. Run: python3 e2e/cv/make.py"""

from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.lib.pdfencrypt import StandardEncryption
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

HERE = Path(__file__).parent

# The unmistakable words that the privacy test looks for stand in `CV` and in marked.ts
NAME = "Quilla Vantongeren"
EMAIL = "quilla.vantongeren@example.com"
PHONE = "070-174 06 05"
STREET = "Zebrakvarnsgatan 47, 123 45 Fiktivstad"
EMPLOYER = "Ombrellon Fictive Dynamics AB"
SENTENCE = "Rehearsed marmalade logistics beside the violet lighthouse every second Thursday."

CV = [
    NAME,
    f"{EMAIL} | {PHONE}",
    STREET,
    "",
    "Experience",
    f"Frontend developer at {EMPLOYER}, 2022 to 2026",
    SENTENCE,
    "Built the booking pages in React and TypeScript with Next.js.",
    "Wrote the service behind them in Node.js with PostgreSQL.",
    "Shipped it with Docker and Kubernetes on AWS.",
    "",
    "Skills",
    "JavaScript, HTML, CSS, Git",
]


def write(name, pages, **options):
    # invariant: the same bytes on every run
    pdf = canvas.Canvas(str(HERE / name), pagesize=A4, invariant=1, **options)
    for lines in pages:
        y = 800
        for line in lines:
            pdf.drawString(56, y, line)
            y -= 18
        pdf.showPage()
    pdf.save()


write("cv.pdf", [CV])
write("locked.pdf", [CV], encrypt=StandardEncryption("open sesame", canPrint=0))
write("no-skills.pdf", [[NAME, "I bake sourdough bread and walk long distances in the rain."]])
write("long.pdf", [CV] + [["A page with nothing more to say."]] * 31)

# a scan: a picture of a page and not one letter of text
from PIL import Image  # noqa: E402

pdf = canvas.Canvas(str(HERE / "scan.pdf"), pagesize=A4, invariant=1)
pdf.drawImage(ImageReader(Image.new("L", (40, 56), 210)), 56, 100, 480, 670)
pdf.showPage()
pdf.save()

# begins as a PDF does, and then stops
(HERE / "broken.pdf").write_bytes((HERE / "cv.pdf").read_bytes()[:300])
