"""Writes the PDFs of the reader's tests: python3 make.py (needs reportlab). All invented."""

import io
import os

from reportlab.lib import pdfencrypt
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen import canvas

HERE = os.path.dirname(os.path.abspath(__file__))


def page(name, draw, **options):
    c = canvas.Canvas(os.path.join(HERE, name), pagesize=A4, invariant=1, **options)
    draw(c)
    c.save()


def lines(c, x, y, rows, size=10, step=15):
    c.setFont("Helvetica", size)
    for row in rows:
        c.drawString(x, y, row)
        y -= step


def plain(c):
    lines(
        c,
        60,
        780,
        [
            "Kim Exempelsson",
            "kim@example.com",
            "",
            "Experience",
            "Backend developer at Påhittat Bolag, 2021 to 2024",
            "Built services in Python and PostgreSQL, deployed with Docker.",
            "Worked on ranking models with machine",
            "learning and Kubernetes.",
            "",
            "Skills",
            "C#, C++, .NET, TypeScript",
        ],
    )


SIDE = ["Skills", "Python", "Docker", "Terraform", "Interests", "Baking"]
MAIN = [
    "Experience",
    "Developer at Fictive Works",
    "Ran the payment services on",
    "Kubernetes and wrote Spring",
    "Boot applications in Java.",
    "Mentored two new colleagues.",
]


def columns(c):
    # Row by row, as many editors write it; the gutter is narrow on the last row.
    c.setFont("Helvetica", 10)
    for i, (side, main) in enumerate(zip(SIDE, MAIN)):
        y = 780 - 15 * i
        c.drawString(50, y, side)
        c.drawString(200, y, main)


def spaced(c):
    # A glyph at a time, and the same through the character-spacing operator.
    c.setFont("Helvetica", 14)
    for row, words in enumerate(["JavaScript React", "Docker Linux"]):
        x = 60
        for letter in words:
            if letter != " ":
                c.drawString(x, 780 - 30 * row, letter)
            x += pdfmetrics.stringWidth(letter, "Helvetica", 14) + 4
    text = c.beginText(60, 700)
    text.setFont("Helvetica", 12)
    text.setCharSpace(3)
    text.textLine("TypeScript and GraphQL")
    c.drawText(text)


def image(c):
    from PIL import Image

    buffer = io.BytesIO()
    Image.new("L", (40, 60), 200).save(buffer, "PNG")
    buffer.seek(0)
    c.drawImage(ImageReader(buffer), 60, 300, 400, 500)


def many(c):
    for number in range(1, 33):
        lines(c, 60, 780, [f"Page {number} of the portfolio", "Skills: Python"])
        c.showPage()


def turned(c):
    lines(c, 60, 780, ["Kim Exempelsson", "Portfolio"])
    c.saveState()
    c.translate(300, 100)
    c.rotate(90)
    lines(c, 0, 0, ["Skills", "Python", "Docker", "Wrote services in Kotlin."])
    c.restoreState()


def form(c):
    lines(c, 60, 780, ["Application form with typed fields", "Your skills"])
    c.acroForm.textfield(name="skills", value="Terraform, Linux", x=60, y=700, width=300)


def table(c):
    # A centred title over a table: its start must not be taken for a column's.
    c.setFont("Helvetica-Bold", 18)
    c.drawCentredString(A4[0] / 2, 790, "Alma Exempel")
    lines(c, 72, 750, ["Skills"])
    rows = [("Languages", "C#, TypeScript"), ("Frameworks", ".NET, React"), ("Databases", "MongoDB, Redis")]
    for i, (label, value) in enumerate(rows):
        lines(c, 72, 730 - 18 * i, [label])
        lines(c, 212, 730 - 18 * i, [value])
    lines(c, 72, 660, ["Hobbies"])
    lines(c, 72, 640, ["Brewing Java coffee, playing Go, Rust restoration, Swift birdwatching, Docker the dog"])


def cid(c):
    # A named CJK encoding without a Unicode map: reading it needs pdf.js's cMap files.
    pdfmetrics.registerFont(UnicodeCIDFont("HeiseiMin-W3"))
    c.setFont("HeiseiMin-W3", 12)
    c.drawString(60, 780, "Skills: Python, Docker, Kubernetes and PostgreSQL")


page("plain.pdf", plain)
page("columns.pdf", columns)
page("spaced.pdf", spaced)
page("image.pdf", image)
page("long.pdf", many)
page("table.pdf", table)
page("turned.pdf", turned)
page("form.pdf", form)
page("locked.pdf", plain, encrypt=pdfencrypt.StandardEncryption("secret", canPrint=0))
with open(os.path.join(HERE, "plain.pdf"), "rb") as source:
    whole = source.read()
with open(os.path.join(HERE, "truncated.pdf"), "wb") as target:
    target.write(whole[:400])
if os.environ.get("CID"):
    page("cid.pdf", cid)
