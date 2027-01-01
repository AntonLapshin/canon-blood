#!/bin/sh
# Build Canon Blood into dist/ (Blood core -> Wasm + host shell).
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
mkdir -p dist
blood build canon_blood.main --target wasm32-unknown-unknown --emit cdylib --release -o dist/canon_blood.wasm
cp host/index.html host/host.js dist/
echo "dist/canon_blood.wasm: $(wc -c < dist/canon_blood.wasm) bytes ($(gzip -c dist/canon_blood.wasm | wc -c) gzipped)"
