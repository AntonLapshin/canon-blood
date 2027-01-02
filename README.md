# Canon Blood

A from-scratch successor to [Canon](https://github.com/AntonLapshin/canon),
written in [Blood](https://blood-lang.org) (Anomaly, the OpenCode creators)
and compiled to WebAssembly: hand-written rigid-body physics, instanced
rendering, heavy particles, and a career mode with cannon upgrades,
purchasable explosive cannonballs, and a 36-contract career in
three chapters (Florida island, desert frontier, industrial port). See [PLAN.md](PLAN.md),
[CAREER.md](CAREER.md) for progression/economy design and balance;
[DESTRUCTION-PLAN.md](DESTRUCTION-PLAN.md) covers the destruction-fidelity
work borrowed from Patch's destruction demo. Imported CC0 model
provenance is in [ASSETS.md](ASSETS.md).

**▶ Play it: <https://antonlapshin.github.io/canon-blood/>**
(deployed by GitHub Actions on every push to `main` — see
`.github/workflows/pages.yml`, which auto-enables Pages via
`enablement: true`. If the link still 404s, enable Pages once
under repo Settings → Pages → Source: **GitHub Actions**.)

![Canon Blood M0](docs/screenshot.jpg)

## Status: career mode

The Blood core (`main.blood`) owns simulation, physics, particles,
camera and render-data generation, compiled to a zero-import Wasm module
(~229 KB, ~66 KB gzipped). Structures range from crate stacks to a
757-body citadel; the Florida house is contract 9:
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
instanced draws from a frame packet, 2048px PCF shadow mapping,
procedural material shaders mapped in each piece's own local frame
(stucco mortar edges, barrel roof tiles, wood grain, glass fresnel,
animated water, palm fronds), rounded-edge shading, hemisphere
lighting, ACES tonemapping with a warm grade and vignette,
shockwave/splash rings, 16,384 particles, and synthesized WebAudio
impacts (no audio assets; M mutes). Code layout (0017 refactor,
see REFACTOR-PLAN.md): Blood sibling modules `core/welds/
components/houses/chapters/levels/game/physics/packet.blood` with
`main.blood` as the ABI entry; host ES modules `shaders.js`,
`geometry.js` (chamfered boxes, higher-segment meshes), `audio.js`,
`career.js`, `host.js`.
Career mode (0015, chapters + rebalance 0016, goals +~6% in 0017): 36 contracts in
3 chapters/scenes with ball allowances and destroyed-% goals,
money earned from destruction, a shop for cannon upgrades (aiming
line — none at start, then a deliberately inaccurate hint, then
exact — power, reload, extra balls) and explosive balls (the only
purchasable ball; standard balls are free, heavy retired), stars/
best % per level, and a versioned localStorage save you can
continue or reset (0015 saves migrate, heavy balls refunded).
Reaching the goal no longer ends a contract: keep firing for more
pay/stars, then Finish. Barrels detonate at half the explosive
ball's blast energy. Bonus sandboxes (one per chapter plus the
houses) keep unlimited balls with no goal or fail. Scoring:
points by piece value (propane tank 500, lamp head 150, block 40…)
times a combo multiplier that builds while destruction chains
within 2.5 s (up to ×3), floating +points popups, best score per
level kept in localStorage, milestone toasts at 25/50/75/90%.
Lamp posts are whole destructible objects (0019): terrace pair,
Level 2 yard lamp and four road lamps in front of every
structure, each post (with flared base) + shattering lantern
head + cap welded together — the ball collides, slows and can
topple them. The cannonball is a smooth 48x32 sphere with iron
shading and a brass equator band (explosive variant deep red);
its orientation integrates from rolling velocity, so a resting
ball stops spinning instead of rotating in place. Each chapter
has a layered distant horizon: forested hills + faint skyline
(Florida), mesa ranges + desert town, port skyline + cranes.
Scenery fidelity (0018): 30 imported CC0 Kenney models (palms,
pines, oaks, grass, flowers, bushes, hedges, cacti, rocks, car,
fences, crane, tank, silo, containers, boat, clouds
and more; see ASSETS.md) rendered as instanced vertex-coloured
meshes alongside the procedural chamfered blocks, which keep their
look. All scenery is clamped onto the island (the physics island
previously used diameters as radii, scattering grass over water),
and pieces/balls that fall in the water now splash subtly, sink
and disappear (desert pieces rest on the sand plain instead;
explosive balls detonate on the surface).
Propane explosions are layered and big: a growing spherical
blast shell, fireball cooling orange → red → dark smoke, rising
smoke column, ballistic sparks, debris, ground dust ring — and
both houses have explosive barrels inside (garage, living room,
kitchen, upstairs) that chain-detonate. Aim with the sliders or by
dragging, scroll for power, FIRE / Space, Q or 1/2 ball type,
R restart contract, Esc career home, M mute.

Contracts progress crates/glass → concrete → timber → barrel depot →
high rise → fortress → Florida house → two-story house → citadel,
then a desert-frontier chapter (adobe, water tower, silos, mine,
main street) and an industrial-port chapter (containers, cranes,
refinery, steel keeps), each with its own palette, ground, sky and
scenery. Both houses use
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
blood test          # Blood unit/determinism tests (25)
./tools/build.sh    # -> dist/ (canon_blood.wasm + host modules)
node --test tests/career.test.mjs tests/abi.test.mjs  # economy/ABI
node tools/sim.mjs --levels 9,12,24,36   # headless sim harness
python3 -m http.server 4174 --directory dist
# open http://localhost:4174
```
