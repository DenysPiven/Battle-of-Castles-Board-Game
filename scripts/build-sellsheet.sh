#!/bin/sh
# Prints the sell sheet to PDF in both languages. Needs a local server on port 4173 and Google Chrome.
set -e
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
cd "$(dirname "$0")/.."
for lang in en uk; do
  "$CHROME" --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=8000 \
    --print-to-pdf="sellsheet/Battle-of-Castles-Sell-Sheet-$lang.pdf" "http://localhost:4173/sellsheet/?lang=$lang" 2>/dev/null
done
ls -l sellsheet/*.pdf
