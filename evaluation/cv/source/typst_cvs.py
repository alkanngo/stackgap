"""Compiles the three Typst sources."""

from pathlib import Path

import typst

HERE = Path(__file__).resolve().parent

for name in ("cv-04", "cv-06", "cv-10"):
    typst.compile(HERE / f"{name}.typ", output=HERE.parent / "pdf" / f"{name}.pdf")
