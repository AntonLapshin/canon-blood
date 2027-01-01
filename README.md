# Canon Blood

A from-scratch successor to [Canon](https://github.com/AntonLapshin/canon),
written in [Blood](https://blood-lang.org) (Anomaly, the OpenCode creators)
and compiled to WebAssembly: hand-written rigid-body physics, instanced
rendering, heavy particles, and a career mode with cannon upgrades,
purchasable cannonballs, and 40 levels. See [PLAN.md](PLAN.md).

![Canon Blood M0](docs/screenshot.jpg)

## Status: M0 playable slice

The Blood core (`main.blood`) owns simulation, lite physics, particles,
camera and render-data generation, compiled to a zero-import Wasm module
(~27 KB, ~11 KB gzipped). The host (`host/`) is a thin hand-written
WebGL2 shell: instanced draws from a frame packet in linear memory,
input forwarding, DOM HUD. Aim with the sliders or by dragging, scroll
for power, FIRE / Space to shoot, R to restart. Clear the fortress
(29 targets) in 5 shots.

Next milestones (PLAN.md §11): M1 real rigid-body engine, M2 scene/
renderer polish, M3 gameplay parity with Canon, M4 juice + audio,
M5 career/shop/40 levels, M6 GitHub Pages ship.

## Build & run

Requires Blood 0.0.30 (pinned; see PLAN.md §3.4), Clang 16+ (avoid
23.1.5 — known loop-vectorization miscompile at -O2/-O3; 23.1.8+ is
fine) and `wasm-ld` from lld (`sudo pacman -Syu clang lld` on
Arch/Omarchy, `sudo apt install clang lld` on Debian/Ubuntu,
`brew install lld` on macOS):

```sh
curl -fsSL https://blood-lang.org/install.sh | sh
export PATH="$HOME/.blood/bin:$PATH"
blood test          # Blood unit/determinism tests
./tools/build.sh    # -> dist/ (canon_blood.wasm + host)
python3 -m http.server 4174 --directory dist
# open http://localhost:4174
```
