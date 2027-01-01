# Destruction fidelity plan

How Canon Blood borrows the ideas that make Patch's destruction demo
(<https://patch.gg/patch/destruction>) look and feel exceptional —
without copying its code, its stack, or its weaknesses. Everything
here is an original implementation in our Blood + WebGL2 architecture;
the demo is credited as inspiration only.

## 1. What the demo actually does

From reading the demo and its linked physics library (three-avbd,
MIT, by Steven Bobyn; AVBD = Augmented Vertex Block Descent,
Giles/Diaz/Yuksel, SIGGRAPH 2025):

- three.js `WebGPURenderer` + a custom post pipeline; rigid bodies
  solved entirely in WebGPU compute (AVBD), 12 solver iterations at a
  fixed 1/60 s, ~870 pieces / ~1,800 welds in the timber barn.
- **No sleeping.** The solver runs at full cost even when the
  structure is standing still. On a machine where the browser's
  WebGPU adapter is not the discrete GPU (software Vulkan, NVK,
  llvmpipe), the whole demo crawls despite the tiny scene.
- WebGPU-only: no WebGL fallback at all.

Its fidelity does **not** mainly come from solver throughput. Ranked:

1. **Welds armed from standing load.** Structures are built with
   unbreakable welds, settled under eased-on gravity, each weld's
   standing load is read back, and the weld is armed at
   *margin × its own load* (with a floor). Supports carrying the roof
   are strong; a lightly loaded board is weak. Remove a support and
   neighbours overload in sequence — collapse propagates along load
   paths instead of failing uniformly.
2. **Material weld behaviour.** Mortar/nogging/putty/nails are
   brittle; timber joinery and steel rivets are plastic — they yield,
   bend, stay bent, then snap. Masonry shatters, timber sags.
3. **Authored construction + presentation.** Pieces laid out like
   real building work (posts, sills, brick courses, weatherboards,
   rafters), rounded piece edges, textures mapped in each piece's own
   local frame in metres, per-piece colour variation, sky light,
   vegetation, GPU dust, layered material audio.
4. **Cannonball handling.** Swept on CPU so it never tunnels, breaks
   what is around the hit according to hardness, momentum capped,
   then becomes a real sphere in the solver.

## 2. Borrow / adapt / reject

| Demo technique | Our equivalent | Verdict |
|---|---|---|
| WebGPU compute solver (AVBD) | Blood core → zero-import Wasm, hand-written OBB/SAT + sequential impulses (`step_physics` in `main.blood`) | **Reject.** At ~500 bodies our CPU solver is already ~1.5 ms median collapse tick in Node; WebGL2 runs everywhere including Omarchy/NVK setups where WebGPU may not reach the discrete GPU. |
| Always-live solver, no sleeping | Sleeping bodies, wake-on-impact, sleeping partners anchor welds | **Reject theirs, keep ours.** Idle house costs ~0.7 ms/tick (mostly packet build); theirs pays full solver cost standing still. |
| Load-armed welds | `arm_bonds()`: internal settle at reset, per-weld load = max stretch, threshold = floor + margin × load, clamped per kind | **Borrow (Phase A).** Adapted to our positional-spring welds; load proxy is stretch, not solver impulse. |
| Brittle vs plastic welds | `WELD_*` kinds: mortar/nail/putty/footing brittle; joinery/rivet plastic with yield-creep permanent bend | **Borrow (Phase A).** |
| Local-frame textures, rounded edges, per-piece variation | Host shaders take `vLocalM` (local metres) + instance scale; edge normal-bend shading; variation baked in Blood by body index | **Borrow (Phase A).** Fixes our world-space stucco seams staying behind when a block fell. |
| Sky light + post pipeline | Hemisphere sky/ground tint, warm grade + vignette in-shader; ACES already present | **Adapt (A), full post target in Phase C.** No extra full-screen pass yet — protects fps on marginal GPUs. |
| Vegetation / yard detail | Grass tufts (cones), flowers (spheres), stepping stones (cylinders) | **Borrow (A)** within instance budgets (see §4). |
| Layered material audio | Synthesized WebAudio from packet deltas (fire / breaks / heavy impact / win), no assets | **Adapt (A).** Richer per-material layers need impact events in the packet (Phase C). |
| Swept ball, hardness local breaking | Ball is a real sphere vs OBB each substep (~0.25 m/step at max power, radius 0.42 — tunneling is rare but thin glass/drywall can be skipped) | **Phase B.** |
| Authored construction detail | Florida CBS house already piece-by-piece (504 bodies); segmented members, hip roof, full interior are gaps | **Phase B.** |
| Grass cards, GPU particles | Point particles (16,384 cap), stress-proportional dust since patch 0009 | **Phase C** if perf allows. |

## 3. Phases

### Phase A — this patch (0010)

- **Weld records** grow from stride 7 to stride 12
  (`MAX_BONDS` 4096, `State.bonds` 49,152 floats, state size
  1,067,648 bytes; host allocates via `cb_state_size()`, so the ABI
  is unchanged): `[a, b, offset_xyz, fatigue, active, weld_kind,
  break_err, yield_err, standing_load, yielded]`.
- **Weld kinds** classified by body-kind pair in `weld_kind_for()`:
  glass→putty, block–block→mortar (footing on the lowest course),
  block–wood→mortar (anchored timber), tile/drywall→nail,
  metal→rivet, wood–wood→joinery, fabric→putty.
  Current census of 1,895 welds: mortar 696, nail 785, putty 85,
  joinery 131, rivet 161, footing 37.
- **Load arming** in `arm_bonds()`: authored pos/quat saved, gravity
  eased 0→1 over 28 of 56 substeps (dt 0.0056), welds unbreakable,
  impact/destruction bookkeeping suppressed (`header[20]` arming
  flag, `header[21]` gravity scale), per-weld load = max stretch.
  Authored state then restored exactly, particles cleared, everything
  asleep, thresholds armed:
  `break = clamp(floor + margin × load, floor, cap)`,
  `yield = 0.55 × break` for plastic kinds.
  Floors/caps/margins live in `weld_floor/weld_cap/weld_margin`.
  Measured load proxy: min 0.000, median 0.060, max 0.388.
  Resulting break thresholds: overall min 0.088, median 0.190,
  max 0.340 (old uniform value: 0.22); footing median 0.282 vs
  top-course mortar median 0.238 vs putty median 0.125.
- **Arming cache:** thresholds survive restart (`header[22/23]`);
  bond creation order is deterministic so records realign. First
  init pays the settle (~0.21 s in Node), restarts are ~0.5 ms.
  If the bond count ever changes, the cache is invalidated and the
  settle re-runs.
- **Plastic yield:** past `yield_err`, joinery/rivet rest offsets
  creep 2%/substep toward the current offset (permanent bend), pull
  drops to 35%, fatigue rate 2.2×. Brittle kinds break cleanly.
  Fatigue snap at `err > 0.62 × break_err` (was a fixed 0.13).
- **Break dust** coloured by weld material, count/speed scaled by
  standing load and stretch (`bond_break_dust`).
- **Host visuals:** local-metre procedural textures (stucco mortar
  edges, tile ridges, wood grain, metal/fabric/barrel noise ride the
  piece), rounded-edge normal-bend + arris darkening for box pieces,
  hemisphere sky/ground lighting, warm grade + saturation +
  vignette in mesh and sky shaders, per-piece colour variation baked
  in Blood (`body_color` by body index — stable while tumbling).
- **Yard:** ~120 grass tufts, ~30 flowers, 6 stepping stones.
  Instance counts after: box 511/512, sphere 57, cylinder 47,
  cone 169, plane 1 (total 785). Boxes are deliberately avoided —
  that region is full.
- **Audio v1:** synthesized WebAudio (noise cracks, thumps, fire,
  win arpeggio) from packet-header deltas, gesture-init, compressor,
  14-voice cap, crackle throttle, `M` mute. No assets.

### Phase B — ball + construction detail

- Swept cannonball: segment-vs-OBB test per substep using previous
  ball position (store in the two reserved ball fields), so thin
  glass/drywall/tile cannot be tunneled at power 44.
- Hardness local weld cutting on hard ball impact: weaken/cut welds
  within a radius scaled by impact speed and weld kind (putty/nail
  tear, mortar cracks, rivet/joinery resist), momentum already
  capped by the impulse solve.
- Authored detail: segmented long members (fascia, joists, garage
  door) so they can break mid-span; hip roof option; interior rooms
  beyond the single partition; window mullions; porch screen.
  Watch the box-instance ceiling (511/512): new bodies need the
  instance regions rebalanced first (e.g. 768 box / 256 others) or
  scenery moved off boxes.
- Bond creation by authored adjacency instead of pure distance, if
  distance bonds start gluing things that should not be glued
  (car wheels to driveway furniture, etc.).

### Phase C — presentation depth

- Render-target post: bloom for lanterns/muzzle/explosion, optional
  FXAA/SMAA, film grain. Must stay behind the adaptive pixel-ratio
  budget; measure on the ultrawide before/after.
- Grass cards with wind sway replacing/augmenting cone tufts;
  contact-shadow darkening under rubble piles.
- Packet impact events (position, material, intensity; ring buffer
  in `Packet`) for spatialized, per-material audio layers and
  localized dust — replaces header-delta inference.
- Shadow quality: larger map or cascades only if the collapse tick
  budget (§4) still holds on Anton's machine.

### Phase D — game structure (PLAN.md M3+)

- Levels/progression/career per PLAN.md, reusing load-armed welds
  per structure; each new structure gets the settle-arming for free
  but must pass the idle-stability gate below.
- Ball types / cannon upgrades interacting with weld kinds
  (e.g. incendiary vs joinery, heavy ball vs footing).

## 4. Performance budgets

Measured in Node/Wasm on the dev VM (indicative, not Anton's GPU):

| Metric | Budget | Phase A measured |
|---|---|---|
| Idle tick (house asleep) | ≤ 1 ms | 0.68 ms |
| Collapse tick median / p95 | ≤ 2 / ≤ 6 ms | 1.54 / 4.05 ms |
| First init (arming settle) | ≤ 300 ms | ~210–220 ms |
| Restart (cached arming) | ≤ 5 ms | ~0.5 ms |
| Instances per mesh kind | ≤ 512 | box 511, cone 169, sphere 57, cylinder 47, plane 1 |
| Particles | ≤ 16,384 | unchanged cap |
| Wasm size | ≤ 128 KB | 94,185 B (31,414 gz) |
| Fixed 14-shot scan destruction | ≥ 0009 baseline | 46.6% vs 44.6% (0009) |

Rules: no extra full-screen passes without a measured fps check;
scenery goes in cone/sphere/cylinder regions, never box; settle
steps stay ≤ 56 unless load quality demonstrably improves.

## 5. Verification gates (every phase)

1. `blood test` green, including: welds armed (thresholds vary,
   footing > putty, ≥4 kinds present), authored state restored
   exactly, everything asleep, cache reuse identical; determinism;
   house settles stable.
2. Node/Wasm harness: idle 10 s = 0.00% destroyed, max body speed 0,
   0 awake; fixed varied-aim scan compared against the previous
   patch on the same harness (house must not get stronger overall
   without an explicit decision); tick ms median/p95; init/restart ms;
   weld threshold distribution by kind.
3. Headless browser: zero console errors, screenshot intact +
   mid-collapse, instance counts under caps.
4. Fresh clone, `git am`, identical tree hash, build there.
5. Roof-falls check: hammering walls low must still bring the roof
   down via fatigue (no floating roof regression).

## 6. Risks / honest limits

- **Load proxy is stretch, not force.** Our welds are positional
  springs; max stretch during settle correlates with standing load
  but is not a solver impulse readback like AVBD's. Saturation at
  caps is possible for the most loaded joints (mortar max = cap).
  If tuning feels wrong, the fallback is an analytical supported-mass
  estimate blended with the measured proxy.
- **Chaotic sensitivity.** Small threshold changes swing the shot
  scan by ±10 points (measured during tuning: 34.9–52.2% across
  parameter sets). Tune against the scan *and* play feel, not one
  number.
- **First-load hitch** ~0.2 s for the arming settle (cached after).
  Acceptable for a level load; would need chunking if structures
  grow much beyond ~500 bodies.
- **Blood is pre-alpha (0.0.30 pinned).** State layout changes must
  update `cb_state_size`, test literals, and any harness offsets
  together — there is no layout reflection to catch a miss.
- **Audio is inferred**, not event-driven: simultaneous breaks merge
  into one crackle; no stereo position. Phase C fixes this properly.
- Plastic creep is a rest-offset drift, not true bending of a member;
  a yielded joist still renders straight, just displaced. Segmented
  members (Phase B) are what would make sag *visible*.
