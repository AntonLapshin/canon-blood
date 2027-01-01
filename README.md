# Canon Blood

A from-scratch successor to [Canon](https://github.com/AntonLapshin/canon),
written in [Blood](https://blood-lang.org) (Anomaly, the OpenCode creators)
and compiled to WebAssembly: hand-written rigid-body physics, instanced
rendering, heavy particles, and a career mode with cannon upgrades,
purchasable cannonballs, and 40 levels. See [PLAN.md](PLAN.md).

![Canon Blood M0](docs/screenshot.jpg)

## Status: Florida house demolition

The Blood core (`main.blood`) owns simulation, physics, particles,
camera and render-data generation, compiled to a zero-import Wasm module
(~81 KB, ~27 KB gzipped). The current level is a destructible Florida
CBS house: **504 individual rigid bodies** — concrete-block walls with
stucco paint, concrete-tile gable roof on wood trusses, stud/drywall
interior partition, doors, windows, garage door, porch, furniture,
water heater, propane tank — held together by **1,895 breakable mortar
bonds that fatigue under sustained load** that snap under real damage with dust bursts. Physics: OBB
bodies, SAT collision with multi-point manifolds, sequential impulses
with Coulomb friction and material restitution, sleeping bodies that
wake on impact and chain-propagate, uniform-grid broadphase, adaptive
substeps. The host (`host/`) is a thin hand-written WebGL2 shell:
instanced draws from a frame packet, 2048px PCF shadow mapping,
procedural material shaders (stucco block seams, barrel roof tiles,
concrete joints, wood grain, glass fresnel, animated water, palm
fronds), ACES tonemapping, shockwave/splash rings, 16,384 particles.
Unlimited cannonballs; destroy 50% of the house to win. Aim with
the sliders or by dragging, scroll for power, FIRE / Space, R restart.

Levels/progression (PLAN.md M3+) are paused while the house
destruction sandbox is refined.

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
