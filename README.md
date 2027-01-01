# Canon Blood

A from-scratch successor to [Canon](https://github.com/AntonLapshin/canon),
written in [Blood](https://blood-lang.org) (Anomaly, the OpenCode creators)
and compiled to WebAssembly: hand-written rigid-body physics, instanced
rendering, heavy particles, and a career mode with cannon upgrades,
purchasable cannonballs, and 40 levels. See [PLAN.md](PLAN.md).

![Canon Blood M0](docs/screenshot.jpg)

## Status: M1 physics + M2 beauty

The Blood core (`main.blood`) owns simulation, physics, particles,
camera and render-data generation, compiled to a zero-import Wasm module
(~43 KB, ~17 KB gzipped). Physics is a hand-written rigid-body engine:
OBB bodies, SAT collision with multi-point manifolds, sequential
impulses with Coulomb friction and restitution, sleeping, adaptive
substeps (~360 Hz) so outcomes are frame-rate independent. The host
(`host/`) is a thin hand-written WebGL2 shell: instanced draws from a
frame packet in linear memory, 2048px PCF shadow mapping, procedural
material shaders (wood grain, stone, metal, glass fresnel, grass,
rock strata, animated water, TNT bands, gold), ACES tonemapping,
shockwave/splash rings, input forwarding, DOM HUD. Aim with the
sliders or by dragging, scroll for power, FIRE / Space to shoot,
R to restart. Clear the fortress (27 targets) in 5 shots.

Next milestones (PLAN.md §11): M3 gameplay parity with Canon
(12 levels, mass setting, stars), M4 juice + procedural audio,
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
