#!/bin/bash
# End-to-end pipeline check: logos -> spec -> fill -> render.
# Fails loudly on any unfilled token, bad chart data, or missing tier logos.
# Usage: ./test_pipeline.sh [build_dir]   (default: ./build)
set -euo pipefail
cd "$(dirname "$0")"
BUILD="${1:-build}"
mkdir -p "$BUILD"

echo "== 1/5 template patches (idempotent)"
python3 patch_template.py

echo "== 2/5 fetch sample logos"
python3 fetch_logos.py sample/companies.json "$BUILD/logos/"

echo "== 3/5 build sample spec"
python3 sample/make_sample_spec.py "$BUILD/sample_spec.json"

echo "== 4/5 fill deck (validates tokens/charts/logos internally)"
python3 fill_deck.py "$BUILD/sample_spec.json" -o "$BUILD/sample_deck.pptx"

echo "== 5/5 render for visual QA"
if command -v soffice >/dev/null; then
  mkdir -p "$BUILD/render"
  soffice --headless --convert-to pdf --outdir "$BUILD/render" "$BUILD/sample_deck.pptx" >/dev/null
  command -v pdftoppm >/dev/null && pdftoppm -jpeg -r 100 "$BUILD/render/sample_deck.pdf" "$BUILD/render/slide"
  echo "rendered slides: $BUILD/render/slide-*.jpg — eyeball 6 (charts), 8 (logos), 12 (timeline)"
else
  echo "soffice not found — skipped render (fill validation still passed)"
fi
echo "PASS: pipeline built $BUILD/sample_deck.pptx with zero manual steps"
