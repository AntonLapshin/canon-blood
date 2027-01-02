# Grand refactoring plan (0017)

Anton's goals: reusable components, modular structure, much higher
visual fidelity per object, high fps, core-logic test coverage, and
slightly higher goal % (game still feels easy). This file is the
audit + staged plan; stages marked DONE landed in the 0017 series.

## Audit (0016 baseline, commit 4b7fc90)

| File | Lines | Contents |
|---|---|---|
| `main.blood` | 4,700 | constants, ABI, helpers, welds, houses, components, chapters, campaign, reset, particles, game/blast, physics (749-line `step_physics`), arming, packet/scenery/materials, tick, 16 tests |
| `host/host.js` | 1,120 | shaders (322), geometry, shadow, matrices, audio, input, career UI, render loop |
| `host/career.js` | 253 | pure economy/progression (already modular, Node-testable) |
| `host/index.html` | 168 | DOM + CSS |

Duplication / coupling hotspots found:

- Blood is one file but already sectioned; sibling `.blood` files in
  the same namespace are supported (Blood style guide: "Sibling files
  in the same package and namespace can call a private free function
  by its short name"), so a real split is possible without codegen.
- Level identity is duplicated: Blood knows structure ids/chapters,
  `career.js` owns names/goals/balls/rewards. No consistency check
  existed — a renamed/renumbered level would drift silently.
- Instance region bases (box 1536/sphere 512/…) are hard-coded in
  both Blood packet generation and host render loop.
- Packet header indices are magic numbers on both sides.
- Host render loop re-queries uniform locations and re-sets vertex
  attrib pointers every frame; allocates arrays per frame.
- Geometry is low-segment (sphere 20×14, cylinder 22, box = sharp
  24-vertex cube); detail is mostly shader-side.
- Tests: 16 Blood tests, career logic tested ad hoc in prior
  patches but no committed Node test file; no committed harness.

Baseline measurements (Node harness `tools/sim.mjs`, 0016 wasm
228,327 B / 65,823 gz): idle tick median 0.63 ms (L9) / 1.07 (L10)
 / 1.18 (L12) / 1.26 (L24) / 1.14 (L36); scan tick median
1.62 / 2.86 / 3.07 / 2.49 / 2.33 ms, p95 up to 7.64 ms (L10);
instances 317–1,024 per scene; peak particles ≤3,265 in scans.
All idle scenes 0% destroyed, KE 0, 0 awake. Headless SwiftShader
fps is not Anton's fps; tick ms + instance/draw/particle counts are
the proxies.

## Module boundaries (target)

Blood (same namespace `canon_blood`, sibling files):
`core.blood` (constants/ABI/helpers/body records), `welds.blood`
(weld kinds/arming), `houses.blood` (the two authored houses),
`components.blood` (reusable structure builders), `chapters.blood`
(chapter scenes + campaign composition), `levels.blood` (reset/init),
`game.blood` (particles/balls/blast/scoring), `physics.blood`
(solver/contacts/support), `packet.blood` (materials/scenery/render
data), `main.blood` (ABI tick + entry), `main_tests.blood`.

Host (ES modules, relative imports, Pages-subpath-safe):
`shaders.js`, `geometry.js`, `audio.js`, `career.js` (existing),
`host.js` (renderer/input/UI/main loop). `tools/build.sh` copies all
host modules into `dist/`; workflow unchanged.

Shared constants: packet layout + instance regions documented in one
place per side with a consistency test (`tests/abi.test.mjs`) that
parses both sides; level table consistency checked by harness
(every career level id builds in Blood with bodies > 0).

## Component inventory (reuse, don't copy)

Already componentized in Blood and kept as the builder API:
`crate_stack`, `wall_z/wall_x`, `tower`, `warehouse`, `store_house`,
`container_stack`, `gantry`, `tank_tower`, `glass_wall`,
`barrel_at`, `build_lamp`, `window_front/window_side`, chapter
scenery emitters in packet generation. 0017 adds detail components
in packet generation (cannon assembly, barrel ribs are shader-side,
tree/palm clusters, container corrugation shader-side) so detail
instances never consume physics bodies.

## Visual fidelity per object (0017 pass)

- Geometry: beveled box mesh (chamfered corners, flat-shaded
  facets), sphere 28×20, cylinder/cone 32 segments, ring 72,
  water plane 96 — same instance counts, more polygons per instance.
- Cannon: multi-ring barrel, breech block + cascabel, trunnions,
  spoked carriage wheels, trail, base platform trim (detail
  instances in packet generation).
- Barrels: shader ribs + lid rim + stencil band; lamp posts:
  finial + brighter head glass; containers: corrugation + door
  frame + corner castings (shader); crates: plank gaps + frame
  battens (shader); blocks: bevel highlight + speckle (shader).
- Trees/palms: layered foliage clusters / frond tiers (detail
  instances); houses: existing trim/muntin/garage shaders plus
  stronger edge wear; water/sky: finer sparkle + horizon haze.
- Lighting: shadow map 1536 → 2048 with PCF radius tuned; contact
  AO strengthened near ground; keep subtle-smoke language, no
  white splash.

Budget guard: detail instances ≤ ~15% growth per scene, instance
regions unchanged, tick must not regress materially (packet
generation is in the tick).

## Performance budget

- Tick median ≤ baseline +10% on L12/L24/L36 scans; p95 no worse.
- Draw calls unchanged (6 mesh kinds + shadow 4 + sky/points/lane).
- Host: cache uniform locations + attrib setup via VAOs per mesh
  kind; no per-frame allocations in the render loop hot path.
- Adaptive DPR retained (1.25 → 0.75).

## Test matrix

- Blood tests (existing 16, extended): physics invariants, weld
  arming order, roof/support removal, settle, blast/barrel/ball,
  aim tiers, all 41 structures idle/budgets.
- `tests/career.test.mjs` (Node): save/migration/shop/earnings/
  replay/unlock/chapters/continue-after-goal/goal table sanity.
- `tests/abi.test.mjs` (Node): packet layout + instance regions +
  level ids consistent Blood ↔ host; dist artifact completeness.
- `tools/sim.mjs` harness: idle + scripted scans + settle series
  1/3/5/10 s + tick timing; golden comparison vs 0016 baseline.

## Stages

1. Plan + harness + baseline capture. DONE (this file, sim.mjs)
2. Blood module split (mechanical, behavior-identical). DONE
3. Host module split + render-loop perf (VAO/uniform caching). DONE
4. Visual fidelity pass (geometry + shaders + detail instances). DONE
5. Tests expansion (career/abi Node tests, Blood additions). DONE
6. Goal % bump (+~5% relative, sim-checked reachable) + docs. DONE
7. Fresh-clone verification of the series.

Behavior-preservation gate per stage: Blood tests green, harness
headline numbers (idle/scan/settle/roof) unchanged except
intentional goal/visual changes; drift called out with cause.

## Remaining after 0017 (honest list)

- `step_physics` internal decomposition (749 lines) — split only
  with a dedicated golden-trajectory test; risky to do blind.
- Segmented long members (plastic weld sag rendering) — DESTRUCTION
  phase B remainder.
- Post-processing render target / bloom — phase C.
- Packet impact events for positional audio — phase C.

## 0018 — island fix, drowning, imported CC0 models

- Root cause of scenery outside the island: physics/scenery
  normalized by the island cylinder's diameters (31.0/21.5)
  instead of radii (15.5/10.75). Single-source `ISLAND_RX/RZ` +
  `island_q()` in core.blood; surface/drowning/scatter all use it.
  Packet radius audit (Node ABI test, all 41 levels): worst ground
  scenery centre q 1.77 (Ch1 grass) / 1.82 (Ch2) / 1.77 (Ch3)
  before → 0.934 after; authored bodies ≤ 0.987. Exemptions are
  explicit: boat/clouds, sea/island, distant mesas/far pier,
  cannon pier (now deck + posts, reads as built).
- Drowning: body/ball state in expanded strides (body 36, ball
  12). Water chapters sink+fade ~1.5 s/1.2 s, welds cut, score
  once; explosive balls detonate on water; desert surface is the
  sand plain (SAND_Y), no drowning there.
- Models: 30 CC0 Kenney models (ASSETS.md), converter
  `tools/convert-models.mjs` → generated `host/models.js`
  (quantized base64, baked vertex colours). Mesh kinds 6..35,
  packet header 80 floats with counts at [32..68], regions sum
  3816/4096 instances. Host draws per-kind instanced with vertex
  colours (MAT_MODEL) + MAT_CLOUD; shadow pass includes models
  except clouds. Barrel/container bodies use models; blocks keep
  chamfered boxes.
- Remaining: real CC0 cloud model when downloadable (Drive quota
  2027-01-01), step_physics decomposition, segmented long members,
  post/bloom, packet impact events for positional audio.
