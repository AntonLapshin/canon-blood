#!/bin/sh
# Build Canon Blood into dist/ (Blood core -> Wasm + host shell).
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"

if ! command -v blood >/dev/null 2>&1; then
  echo "error: blood not found. Install Blood 0.0.30:" >&2
  echo "  curl -fsSL https://blood-lang.org/install.sh | sh" >&2
  exit 1
fi
if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null 2>&1; then
  echo "error: wasm-ld not found (needed to link the WebAssembly module)." >&2
  echo "Install lld for your distro, then re-run ./tools/build.sh:" >&2
  echo "  Arch/Omarchy:  sudo pacman -Syu clang lld" >&2
  echo "  Debian/Ubuntu: sudo apt install clang lld" >&2
  echo "  Fedora:        sudo dnf install clang lld" >&2
  echo "  macOS:         brew install lld" >&2
  echo "Or point BLOOD_WASM_LD at an existing wasm-ld binary." >&2
  exit 1
fi

mkdir -p dist
blood build canon_blood.main --target wasm32-unknown-unknown --emit cdylib --release -o dist/canon_blood.wasm
cp host/index.html host/host.js host/career.js host/shaders.js host/geometry.js host/audio.js host/models.js dist/
echo "dist/canon_blood.wasm: $(wc -c < dist/canon_blood.wasm) bytes ($(gzip -c dist/canon_blood.wasm | wc -c) gzipped)"
