#!/bin/bash
# Baut dist/hover-notes@b7ackm0nst4.zip.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
OUT=$PWD/dist/hover-notes@b7ackm0nst4.zip
./scripts/compile.sh src
mkdir -p dist
rm -f "$OUT"
(cd src && zip -qr "$OUT" .)
ls -lh "$OUT"
