# Canon Blood

A from-scratch successor to [Canon](https://github.com/AntonLapshin/canon),
written in [Blood](https://blood-lang.org) (Anomaly, the OpenCode creators)
and compiled to WebAssembly: hand-written rigid-body physics, instanced
rendering, heavy particles, and a career mode with cannon upgrades,
purchasable cannonballs, and 40 levels. See [PLAN.md](PLAN.md);
[DESTRUCTION-PLAN.md](DESTRUCTION-PLAN.md) covers the destruction-fidelity
work borrowed from Patch's destruction demo.

**▶ Play it: <https://antonlapshin.github.io/canon-blood/>**
(deployed by GitHub Actions on every push to `main` — see
`.github/workflows/pages.yml`, which auto-enables Pages via
`enablement: true`. If the link still 404s, enable Pages once
under repo Settings → Pages → Source: **GitHub Actions**.)

![Canon Blood M0](docs/screenshot.jpg)

## Status: Florida house demolition

The Blood core (`main.blood`) owns simulation, physics, particles,
camera and render-data generation, compiled to a zero-import Wasm module
(~178 KB, ~54 KB gzipped). The current level is a destructible Florida
CBS house: **520 individual rigid bodies** — concrete-block walls with
stucco paint, concrete-tile gable roof on wood trusses, stud/drywall
interior partition, doors, windows, garage door, porch, furniture,
water heater, propane tank — held together by **1,901 load-armed welds**:
at reset the house settles under eased-on gravity with unbreakable welds,
each weld's standing load is measured, and it is armed at floor +
margin × load, so load-bearing joints are strong and lightly loaded ones
weak and collapse propagates along load paths. Mortar/nail/putty welds
are brittle; timber joinery and steel rivets yield, bend permanently,
then snap; all fatigue under sustained load. Physics: OBB
bodies, SAT collision with multi-point manifolds, sequential impulses
with Coulomb friction and material restitution, sleeping bodies that
wake on impact and chain-propagate, uniform-grid broadphase, adaptive
substeps. The host (`host/`) is a thin hand-written WebGL2 shell:
instanced draws from a frame packet, 1536px PCF shadow mapping,
procedural material shaders mapped in each piece's own local frame
(stucco mortar edges, barrel roof tiles, wood grain, glass fresnel,
animated water, palm fronds), rounded-edge shading, hemisphere
lighting, ACES tonemapping with a warm grade and vignette,
shockwave/splash rings, 16,384 particles, and synthesized WebAudio
impacts (no audio assets; M mutes).
Unlimited cannonballs and no win lock: demolish as long as you
like, score and destroyed % keep counting past 50%. Scoring:
points by piece value (propane tank 500, lamp head 150, block 40…)
times a combo multiplier that builds while destruction chains
within 2.5 s (up to ×3), floating +points popups, best score per
level kept in localStorage, milestone toasts at 25/50/75/90%.
Lamp posts (terrace pair + Level 2 yard lamp) are destructible
bodies — base, post segments, shattering lantern head, cap.
Propane explosions are layered and big: a growing spherical
blast shell, fireball cooling orange → red → dark smoke, rising
smoke column, ballistic sparks, debris, ground dust ring — and
both houses have explosive barrels inside (garage, living room,
kitchen, upstairs) that chain-detonate. Rapid fire never blocks:
128 cannonballs can be present at once, oldest recycled. Aim with
the sliders or by dragging, scroll for power, FIRE / Space, R restart,
M mute.

Two levels: Level 1 is the original Florida house; Level 2 is a
two-story stucco house with a garage wing, coral entry door, louvered
shutters and gray tile hip roofs (750 bodies). Switch with the
Level 1 / Level 2 buttons or keys 1/2; R restarts the current
level. Both houses use
load-armed, material-typed welds (see DESTRUCTION-PLAN.md), a swept
cannonball, and hardness-based local weld cutting on hard impacts.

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
