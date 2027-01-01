#!/bin/sh
# Builds the 12 invented CVs in evaluation/cv/pdf from evaluation/cv/source, then their plain text
# and page images under evidence/ for the labellers.
#
# Needs: Node with the repo's node_modules and a Playwright Chromium; LibreOffice (soffice);
# Python 3 with python-docx, reportlab and typst (pip install python-docx reportlab typst);
# pdftotext and pdftoppm (poppler); the Carlito, DejaVu, Liberation and Inter fonts.
set -eu
cd "$(dirname "$0")/../.."

PYTHONDONTWRITEBYTECODE=1
export PYTHONDONTWRITEBYTECODE

node evaluation/cv/source/chromium.mjs
python3 evaluation/cv/source/libreoffice.py
python3 evaluation/cv/source/reportlab_cvs.py
python3 evaluation/cv/source/typst_cvs.py

rm -rf evidence/cv-text evidence/cv-pages
mkdir -p evidence/cv-text evidence/cv-pages
for pdf in evaluation/cv/pdf/cv-*.pdf; do
  id=$(basename "$pdf" .pdf)
  pdftotext -layout "$pdf" "evidence/cv-text/$id.txt"
  pdftoppm -r 90 -png "$pdf" "evidence/cv-pages/$id-p"
  for page in "evidence/cv-pages/$id"-p-*.png; do
    mv "$page" "$(echo "$page" | sed "s/-p-0*/-p/")"
  done
done
