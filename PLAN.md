# Canon Blood — detailed plan

A from-scratch successor to [Canon](https://github.com/AntonLapshin/canon)
(play: https://antonlapshin.github.io/canon/), written in
[Blood](https://blood-lang.org) — the systems language from Anomaly, the
creators of OpenCode — compiled to WebAssembly, with a hand-written rigid-body
physics engine, a custom instanced renderer, heavy particles/effects, and a
career mode with cannon upgrades, purchasable cannonballs, and 40 levels.

Status: **plan only** (2027-01-01). No game code yet. First implementation
step is the M0 spike in §11.

---

## 1. Vision and pillars

Canon proved the core loop: behind-the-cannon RPG camera, aim with a glowing
trajectory lane, limited shots, clear every object off the table, materials
that behave differently (wood / glass / stone / metal / explosive barrels /
prize orbs), an island surrounded by a drowning sea, and a lot of juice
(smoke, shockwaves, slow-mo, fireworks).

Canon Blood keeps that soul and fixes its ceilings:

1. **Performance as a feature.** The whole simulation — physics, particles,
   game logic, render-data generation — runs in Blood compiled to Wasm.
   Target: locked 60 fps on a mid laptop, 120+ fps on a gaming PC, thousands
   of live particles, hundreds of physics bodies, < 60 draw calls, and a
   Wasm module small enough to load instantly (< 500 KB gzipped, ideally
   far less — see BLOOM's 34 KB Doom engine in §3).
2. **Realistic physics we own.** A purpose-built rigid-body engine in Blood:
   sequential-impulse solver, friction/restitution per material, sleeping,
   continuous collision for fast cannonballs, explosions with falloff,
   glass fracture, buoyancy/drowning. Deterministic fixed timestep, so
   replays, tests, and daily challenges are reproducible bit-for-bit.
3. **Beauty and juice.** Procedural everything (textures, sky, water, audio
   synthesis), instanced rendering with shadows, GPU particles fed directly
   from Blood buffers, post-processing feel without post-processing cost
   (additive glow, fog, tone mapping in-shader), ambient life (gulls, motes,
   flags, clouds), five biome chapters with distinct light.
4. **A career, not just levels.** Chapter map, stars, coins, a shop:
   special cannonballs (explosive, cluster, magnet, ice, drill…), cannon
   upgrades (barrel, powder, scope, carriage), consumables, boss fortresses,
   objective variety, a seeded daily challenge, and an endless mode.
5. **Learned difficulty.** Canon's Normal tuning was a little too hard;
   the Light/Normal/Heavy target-mass setting stays, defaulting to Light.
   Items are always chunky enough to hit (minimum-dimension rule enforced
   by tests). Early levels are generous; difficulty comes from structure
   and objectives, not from spongy physics.

Non-goals: multiplayer, accounts/cloud saves, monetization, mobile-native
apps (responsive web + touch first), a level editor UI for players
(data-driven levels + debug overlay instead).

---

## 2. What carries over from Canon (hard-won lessons)

| Lesson | Where it came from | Canon Blood rule |
|---|---|---|
| RPG behind-cannon camera, cannon bottom-centre, camera swings with azimuth | Canon patch 0002 | Keep exactly; controls split left/right, nothing covers the cannon |
| Solid glowing aiming lane fading with distance beats dotted arc | patch 0003 | Keep; lane length/clarity becomes a cannon upgrade (scope) |
| No small thin planks; items big enough to hit and clear | patch 0003 | Min dimension 0.35 enforced by level tests; beams not planks |
| Things that leave the island drown in the sea, no rolling forever | patch 0002 | Keep; add buoyancy bob + splash rings |
| Original mass tuning too hard | patch 0005 | Light/Normal/Heavy setting, Light default |
| Draw calls and point lights are the fragment tax | patch 0004 | Instancing everywhere, one dynamic light, adaptive resolution |
| Verify in the artifact you ship, headless screenshots + gameplay sims | all patches | Headless deterministic sims + browser smoke in CI (§10) |
| Patches Anton applies himself; never push for him | standing rule | Same workflow: numbered patches, `git am`, identical-tree check |

---

## 3. Blood: research findings (2027-01-01)

### 3.1 What Blood is

- **Anomaly** (the OpenCode company) published Blood on **2026-12-22**
  (v0.0.19), led by Kit Langton. MIT licensed. Repo:
  <https://github.com/anomalyco/blood>, site: <https://blood-lang.org>.
  Not to be confused with the unrelated `jkindrix/blood`.
- General-purpose **systems language** in the Rust/Zig space: compiles via
  LLVM to **native code** (macOS arm64, Linux x86-64/arm64, experimental
  Windows) and **WebAssembly** (`wasm32-unknown-unknown`,
  `wasm32-wasip1`).
- **Compile-time ownership checking, no GC, no lifetime annotations.**
  Value semantics, `mut`/`move` at call sites, views that don't keep
  buffers alive, 24-byte zero-RC buffers (`Vec<T>`, `str`).
- **Typed effects**: functions declare `needs { … }` services and
  `fails { … }` errors; `provide { … }` swaps implementations (e.g. an
  in-memory FS in tests). This is a gift for game architecture: the sim
  core declares *no* host services, so it runs identically in the browser,
  in native tests, and in headless benchmarks.
- **Agent-first tooling**: the toolchain ships a `SKILL.md` for coding
  agents, `blood guide <topic>` prints offline reference cards, diagnostics
  name the exact fix, incremental checking is sub-second, and `blood test`
  runs only reached tests. First-party packages include `math` (vectors/
  matrices/quaternions), `audio` (synthesis + ready-made effects), `gpu`
  (GPU host building blocks + simulator), `shader` (WGSL that also runs on
  CPU), `noise`, `image`, `color`, `ui`/`ui.web` (native + browser UI),
  `http`, `sql`, and more — discoverable offline via `blood pkg search`.
- **No first-party physics or game-engine package** (`blood pkg search
  physics` / `game` / `canvas`: no matches). We write our own — which is
  the point of the exercise.

### 3.2 Verified locally (this machine, Blood 0.0.30)

Installed via the official installer (SHA-256 verified, fail-closed) and
probed end-to-end:

- `blood new` scaffolds `package.blood` + `main.blood` + `AGENTS.md`;
  `blood test` passes the scaffold test.
- A `@export("add")` function must be declared in the manifest
  (`ffi: Ffi { symbols: ["add"] }`) — the diagnostic says exactly that.
- `blood build … --target wasm32-unknown-unknown --emit cdylib --release`
  produced a **210-byte** `hello.wasm` exporting `memory`,
  `__wasm_call_ctors`, and `add`; instantiated in Node with **zero
  imports**, `add(2, 3) == 5`.
- Cold Wasm build ≈ 23 s (first toolchain cache), **incremental rebuild
  after an edit ≈ 0.4 s**. The edit-build-play loop will be fast.
- Wasm specifics from `blood guide ffi`: single thread
  (`Tasks.width() == 1`), SIMD128 on by default, `--export-memory` added
  for cdylib, `blood_alloc`/`blood_free` scratch exports, host imports via
  `extern service` + `ffi.symbols` with `--allow-undefined`, traps latch
  (discard the instance after an escaping trap — the host shell must
  handle re-instantiation gracefully).
- First-party `math`, `audio`, `gpu`, `shader`, `noise` are **pure**
  packages (no FFI grants needed). `ui.web` pulls in `ui` and requires
  `allow_ffi` grants — a reason to keep our host shell hand-rolled and
  tiny instead of adopting `ui.web` wholesale.

### 3.3 Proof it can do games

- **BLOOM** (Ryan Vogel, Anomaly): Doom's shareware episode rewritten in
  one 2,359-line Blood file → **34,692-byte Wasm** (16.7 KB Brotli), zero
  imports, one `tick(state, keys, turn)` export, 12 MB zeroed state struct,
  7.6 KB dependency-free HTML harness. This is the architectural template:
  *Blood owns state and simulation; the page is a thin harness.*
  <https://github.com/R44VC0RP/bloom>
- **Mighty Creation** (OrcDev): 3D browser game — rules, engine, physics,
  models, sounds, music all in Blood → Wasm.
  <https://www.orcdev.com/blog/blood-language-mighty-creation>
- Community engines already exist (b2d, pulse, bloodstone, fletch, bloody,
  bloodbit, ThreeBlood, blood-physics…). They prove feasibility but are
  themselves days-old pre-alpha; depending on one would trade our
  from-scratch goal for someone else's moving target. **Decision: build
  our own engine; read theirs for ideas**, especially b2d's single-file
  games and bloodstone's frame-packet ABI.
  <https://github.com/govard108/awesome-blood>
- Benchmarks (vendor + third-party, treat with care): Wasm modules
  25–27 % smaller than Rust equivalents after gzip; runtime within a few
  percent of Rust on game-like workloads; much faster incremental builds.

### 3.4 Risks and mitigations

| Risk | Reality | Mitigation |
|---|---|---|
| Pre-alpha churn | "Will change a lot, no backward compatibility before 1.0"; releases every few days (0.0.19 → 0.0.30 in 10 days) | **Pin the toolchain version** in the repo (`blood toolchain use`), upgrade deliberately with `blood rewrite --to X` + full test suite, never chase latest mid-milestone |
| Ownership checker gaps | Officially acknowledged; crypto/TLS unaudited | No crypto/TLS at all; `--guard`/ASan test modes in CI; deterministic sims catch corruption early |
| Tiny ecosystem | No physics/engine packages to lean on | That's the assignment; keep dependencies to first-party pure packages (`math`, maybe `audio`/`noise`) |
| Wasm single-threaded | No threads in browser target | Design for one thread: SoA data, SIMD128, zero per-frame allocation; native build can use threads for offline sims if ever needed |
| Trap latching | Escaping trap poisons the instance | Host shell catches, shows a friendly reload card, re-instantiates; sim code avoids traps by construction (checked indexing in hot paths replaced by arena invariants + tests) |
| Bus factor / hype fade | 10-day-old language | The game is also the hedge: core sim is plain data + math; a port back to Rust/TS would be mechanical. Enjoy it while it's fun |

---

## 4. Architecture

### 4.1 The one big decision: Blood core + thin JS host

```
┌──────────────────────────── browser ────────────────────────────┐
│  index.html + host.js  (hand-written, no libraries, ~15-25 KB)  │
│  ┌────────────┐  ┌──────────────┐  ┌────────────┐  ┌─────────┐  │
│  │ WebGL2     │  │ input        │  │ WebAudio   │  │ DOM UI  │  │
│  │ renderer   │  │ (ptr/keys/   │  │ (worklet   │  │ (menus, │  │
│  │ (instanced) │  │  touch/pad)  │  │  PCM ring) │  │  shop)  │  │
│  └─────▲──────┘  └──────┬───────┘  └─────▲──────┘  └────┬────┘  │
│        │ frame packet  │ input packet    │ PCM        │ events │
│        │ (linear mem)  ▼                 │            ▼        │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │ canon_blood.wasm  (Blood, wasm32-unknown-unknown, cdylib) │  │
│  │  game logic · career · shop · levels · physics · particles│  │
│  │  camera · animation · audio synth · save (de)serialisation│  │
│  │  exports: init / tick / resize / ui_event / save / load …  │  │
│  │  imports: none (or only clock + log in dev builds)        │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
        same Blood core ──► native binary: tests, benches,
                            headless level sims, replay checker
```

Why this shape:

- **Zero-import Wasm** (BLOOM-style) means no chatty JS↔Wasm boundary.
  Per frame the host writes one small input packet, calls `tick(dt)`,
  then reads one **frame packet** from linear memory: instanced draw
  lists (per-instance matrix + colour/material id), particle buffers,
  camera, lights, HUD state, audio PCM, and UI events. Typed-array views
  over Wasm memory; refresh views if memory grows (we pre-size memory so
  it shouldn't).
- **The renderer is dumb on purpose.** All decisions (what to draw, in
  what order, with which material) are made in Blood; JS owns GL objects
  and executes ~10–40 instanced draws. Shaders live as strings in the
  host (GLSL ES 3.0) — or generated from Blood later if `shader` (WGSL)
  proves out. WebGL2 first (universal), WebGPU as a later backend behind
  the same frame packet.
- **Determinism**: fixed-timestep sim (120 Hz physics substeps, render
  interpolation), seeded RNG, no wall-clock or host services inside the
  core (`needs {}` everywhere below the shell). Same inputs → same bits,
  in browser and native. Enables golden-replay tests and the daily
  challenge.
- **DOM for menus/shop/map** (accessible, crisp text, easy layout),
  canvas for the game and HUD-critical elements. Blood emits UI events
  ("level won, 3 stars, +240 coins") and consumes UI commands
  ("buy cluster ball", "start level 17"); the DOM never holds game state.

### 4.2 Module layout (Blood packages)

```
canon-blood/
  PLAN.md                  this file
  README.md                play link, build instructions, screenshot
  package.blood            manifest, pinned toolchain, ffi symbols
  AGENTS.md                from `blood new`, plus project rules
  src/
    main.blood             exports: init/tick/… (the only FFI surface)
    core/
      math3.blood          vec/quat/mat helpers on top of pkg/math (or own)
      rng.blood            seeded deterministic RNG
      arena.blood          fixed-capacity pools, SoA storage
    physics/
      body.blood           rigid bodies, shapes (box/sphere/cylinder)
      broadphase.blood     sweep-and-prune + spatial hash for particles
      narrowphase.blood    SAT box-box, sphere-*, cylinder approximations
      solver.blood         sequential impulses, friction, restitution
      world.blood          step, sleep, CCD, explosions, buoyancy
    game/
      state.blood          game state machine, aiming, firing, scoring
      levels.blood         40 level definitions (data) + validation
      career.blood         chapters, stars, coins, unlocks
      shop.blood           balls, cannon upgrades, consumables, prices
      balls.blood          special-ball behaviours
      save.blood           versioned save format + migrations
    fx/
      particles.blood      CPU particle sim → GPU buffers (SoA, 64k cap)
      effects.blood        emitters, shockwaves, smoke, fireworks, motes
      camera.blood         RPG camera, shake, slow-mo, FOV kick
      anim.blood           flags, clouds, gulls, water/sky parameters
    audio/
      synth.blood          procedural SFX + music → PCM ring buffer
    render/
      packet.blood         frame-packet writer (draw lists, instances)
      scene.blood          island, table, cannon, scenery instance gen
      textures.blood       procedural texture atlas generation
  host/
    index.html             page shell, DOM UI, styles
    host.js                Wasm loader, WebGL2 renderer, input, audio
    shaders.js             GLSL sources
  tools/
    build.sh               blood build + optional wasm-opt + size report
    serve.mjs              local dev server
  tests/                   blood test blocks live beside code; plus
    sim/                   headless level-settle + replay golden tests
  .github/workflows/
    deploy.yml             build Wasm, deploy dist/ to GitHub Pages
    ci.yml                 blood test, native sims, size/perf gates
```

Exact Blood package/module conventions to be confirmed against
`blood guide packages` in M0; the shape above is the intent, not gospel.

### 4.3 Frame packet (host ABI v1)

Versioned, documented in `render/packet.blood`, all little-endian f32/u32
in one pre-allocated region of linear memory:

- Header: version, frame id, camera (pos/quat/fov), sun dir/colour,
  fog, sky/water params, time, shake offset.
- Draw batches: for each mesh archetype (box, sphere, cylinder, cone,
  torus, custom cannon/table/island geometry uploaded once at init):
  instance count + per-instance (mat4 or pos+quat+scale, colour,
  material params: roughness/emissive/flash).
- Particles: count + per-particle (pos, size, colour, alpha, shape id)
  for point-sprite rendering; separate additive and alpha batches.
- Lane ribbon vertices, shockwave rings, popup anchors (world pos +
  text id; DOM renders the text).
- Audio: PCM ring write cursor; event queue for UI (win/lose/coins/…).
- Debug overlay data (fps, body count, step ms) behind a flag.

The host validates the packet version at init and refuses mismatches
with a clear message — the ABI is ours, so it can evolve, but never
silently.

---

## 5. Physics engine (from scratch, in Blood)

Scope: exactly what the game needs, done well. Bodies ≤ ~400 active
(levels ≤ 60 targets + balls + debris-as-bodies where it matters).

- **Shapes**: box (OBB), sphere, cylinder (capped, axis-aligned in local
  space), static plane (table top, island ground), static heightfield
  *not* needed. Compound shapes only if a level demands it.
- **Integration**: semi-implicit Euler, 120 Hz substeps (2 per 60 fps
  frame), render interpolation between the last two states.
- **Broadphase**: sweep-and-prune on x (scene is small and mostly
  static); sleeping bodies excluded until disturbed.
- **Narrowphase**: SAT for box-box (15 axes, reference-face clipping for
  a stable manifold ≤ 4 points), sphere-box/sphere-sphere analytic,
  cylinder treated as OBB with rounded caps approximation or 8-gon prism
  SAT — decide in M1 spike by stability tests. Speculative contacts
  (small slop) to prevent tunnelling at rest.
- **Solver**: sequential impulses with warm starting, accumulated normal
  + friction impulses (Coulomb, per-material μ), restitution with
  velocity threshold, Baumgarte/NGS positional correction, 10–14
  iterations, island sleeping (velocity + time thresholds), wake on
  impact/explosion.
- **CCD**: cannonballs (and drill ball) sweep sphere-vs-world per
  substep (conservative advancement or raycast against broadphase
  candidates); everything else is slow enough for discrete + slop.
- **Materials**: density, friction, restitution, break threshold
  (glass shatters → debris particles + remove body), damage states
  (wood cracks → splinters; stone chips; metal sparks + dents visually).
- **Explosions**: radial impulse with distance falloff + upward bias,
  chain reactions with fuse delay, occlusion check (raycast) so walls
  shield — a gameplay upgrade over Canon.
- **Water**: bodies below sea level outside the island footprint get
  buoyancy + drag, splash event, then sink/drown and despawn; orbs bob
  briefly (last-chance drama) before sinking.
- **Determinism**: f32 math, fixed iteration counts, sorted contact
  order, seeded RNG only for cosmetics (never for gameplay outcomes
  unless seeded per-shot and recorded).
- **Performance**: SoA body storage in fixed arenas, zero allocation in
  the step, `@budget(max_heap_allocs: 0)` tests on the step function,
  SIMD128-friendly layouts where the compiler can vectorise.

Acceptance: a 60-body tower settles and sleeps without jitter; a
max-power ball never tunnels; Barrel-Yard-style chain clears
reproducibly; step time < 2 ms for the largest level on a mid laptop
(measured, §10).

---

## 6. Rendering and effects

- **WebGL2 instanced renderer** in the host: one program for lit
  instanced meshes (Lambert + Blinn specular + emissive + hit-flash),
  one for particles (point sprites, soft round falloff), one for
  sky/water/lane/shockwave specials. Procedural texture atlas generated
  in Blood at init (wood, stone, metal, grass, rock, TNT label…) and
  uploaded once.
- **Shadows**: single directional shadow map (2048², tight frustum,
  PCF soft), casters = targets/cannon/table/trees (instanced depth
  pass). One dynamic point light (muzzle/explosion) faked as emissive +
  additive glow sprites where possible — Canon's lesson.
- **Adaptive resolution**: pixel-ratio scaling 1.0–1.75× driven by frame
  EMA, exactly as Canon patch 0004, plus particle-count quality tiers.
- **Particles**: CPU sim in Blood, SoA, capacity 65,536, active-list
  updates, written straight into the frame packet. Emitters: muzzle
  smoke + dust ring + lingering wisp, ball trails (smoke/sparks by ball
  type), impact dust/debris/splinters/shards, explosion fireball +
  smoke column + embers, splash + rings, confetti + fireworks, ambient
  motes/fireflies/pollen per biome, chimney smoke, waterfall mist in
  later chapters. Target: 10–30k live particles in big moments at
  60 fps.
- **Juice**: shockwave rings, slow-mo on detonation, FOV kick, camera
  shake (trauma-based), hit-flash, score popups, star/coin fly-to-HUD
  animations (DOM), screen-space vignette + subtle chromatic edge on
  explosions (in-shader, no post pass), day-cycle themes per chapter.
- **Scenery**: floating island, sea with animated sparkle shader, foam
  ring, instanced pines/rocks/mountains/clouds, pennant flags (vertex
  wave in Blood), lanterns with glow, gulls, distant islands per chapter
  (volcano, icebergs, desert mesas, storm rocks, aurora sky).

---

## 7. Game design: career mode

### 7.1 Structure

- **5 chapters × 8 levels = 40 levels**, each chapter a biome/theme:
  1. *Verdant Isles* (morning) — learn the ropes, wood/glass, first TNT.
  2. *Golden Dunes* (sunset) — stone, bridges, wind gusts introduced.
  3. *Frostfall* (pale noon) — ice surfaces (low friction), metal vaults.
  4. *Ember Caldera* (dusk) — explosive chains, lava moat (drowns hotter),
     moving platforms.
  5. *Storm Bastion* (storm/aurora) — everything, boss fortresses.
- **Chapter map** (DOM): island chain, level nodes with stars, locked
  chapters gated by total stars (soft gate, generous), boss level at each
  chapter end (bigger structure, more shots, unique objective).
- **Objectives** vary beyond "clear all": clear all; knock the orb(s)
  off; reach score target; clear with limited *special* balls; destroy
  all TNT; clear in par shots for 3 stars (stars always from shots vs
  par + score bonus, as Canon).
- **New mechanics by chapter**: wind (shown by flags + lane drift
  preview), ice, moving/rotating platforms, fragile supports, shielded
  barrels (explosion occlusion), gravity wells in the finale (maybe).
- **Daily challenge**: seeded level (procedural stack generator with
  settle-validation), same for everyone that day, streak counter.
- **Endless mode**: escalating procedural fortresses, score chase,
  unlocked after chapter 2.
- **Free play**: any unlocked level, unlimited balls, mass setting,
  for experimentation (and Emma).

### 7.2 Balls (shop, consumable per shot or unlock-then-limited)

| Ball | Behaviour | Role |
|---|---|---|
| Standard | Canon's ball | default, free, unlimited |
| Heavy Iron | 2.2× mass, slightly smaller | smash stone/metal stacks |
| Explosive | detonates on hard impact | area clear, expensive |
| Cluster | splits into 5 bomblets mid-flight (tap/space to split early) | wide light structures |
| Rubber | high restitution, lighter | bounce around corners, fun |
| Magnet | attracts metal objects briefly after landing | pull vaults apart |
| Ice | freezes surfaces/objects it touches (low friction, brittle glass) | slide things off, combo with Frostfall |
| Drill | pierces first object, keeps momentum | sniping supports/orbs |
| Grapple | sticks + rope pull toward cannon (experimental) | yank towers over |

Balls are bought with coins (earned from stars/score/first-clear
bonuses), carried as inventory, selected before each shot (hotkeys
1–9 / tap). Levels grant a few special balls free when introducing them.
Pricing tuned so a chapter's earnings buy meaningful choices, never a
grind wall; replaying levels for stars is the intended income.

### 7.3 Cannon upgrades (permanent, 3 tiers each)

- **Barrel**: +max power, tighter spread at high power.
- **Powder**: +power curve, bigger muzzle effects (cosmetic + feel).
- **Scope**: longer/brighter aiming lane, wind-drift preview, impact
  marker ghost.
- **Carriage**: faster recoil recovery (quicker next shot), less shake.
- **Wheels/Traverse**: wider azimuth range, slight cannon repositioning
  between shots on some levels.
- **Reinforced frame**: unlocks Heavy/Explosive balls without penalty
  (or gates them by chapter instead — decide in balancing).

### 7.4 Economy and save

- Coins from: first clear, star improvements, score thresholds, daily
  streak, boss bonuses. No real money, no ads, no timers.
- Save: versioned binary/JSON in `localStorage` (small) with export/
  import string; Blood owns (de)serialisation + migrations; host only
  stores the blob. Corrupt-save recovery: keep last-good backup slot.
- Settings: target mass (Light default), quality (Auto/High/Low),
  sound/music volume, camera shake amount, lane on/off (hardcore),
  colour-blind-safe material tint option (stretch).

### 7.5 Audio

Procedural synthesis in Blood (evaluate `audio`/`audio.sfx` first):
cannon boom (noise burst + sine drop), impacts per material, glass
shatter, explosion, splash, UI clicks, coin/star stingers, ambient
wind/waves/gulls, and a light generative music loop per chapter
(pentatonic plucks + pads). PCM rendered in Blood into a ring buffer;
host `AudioWorklet` plays it. Mute/volume in settings; no audio assets.

---

## 8. Levels

- Data-driven definitions in Blood (like Canon's `levels.js`, but typed):
  objects with material/shape/transform, objective, shots/par, granted
  balls, wind, theme, hint. Chunky-item rule and overlap checks as
  tests; every level must **settle stable** in headless sim for 10 s
  with zero clears, and be **beatable** by a recorded solution replay
  (golden input script) in CI — no shipping impossible levels.
- Canon's 12 levels are the starting point for chapter 1–2 layouts
  (rebuilt, not copied — new physics tuning), then 28 new ones.
- Procedural generator (daily/endless): stack grammar (towers, bridges,
  vaults, pyramids) + settle validation + difficulty scoring; seeded.

---

## 9. Performance budgets (measured, gated in CI where possible)

| Metric | Budget |
|---|---|
| Frame time | 16.6 ms at 60 fps; sim+packet < 4 ms, physics < 2 ms |
| Draw calls | < 60 typical, < 90 worst case |
| Triangles | < 250k typical |
| Live particles | 30k at 60 fps on mid laptop |
| Wasm size | < 500 KB gzipped (stretch < 200 KB) |
| Cold load to interactive | < 2 s on broadband, < 5 s on slow 4G |
| Memory | < 256 MB tab, pre-sized Wasm memory, no growth in play |
| Build loop | incremental `blood build` < 2 s; `blood test` < 10 s |

Tools: `blood bench` / `blood profile` for sim kernels, in-game debug
overlay (frame graph, step ms, body/particle counts), Playwright perf
smoke with SwiftShader for relative regression (absolute numbers from
Anton's RTX machine).

---

## 10. Testing and verification

- **Unit/property tests** in Blood beside the code (`blood test`):
  math, solver invariants (momentum, resting contact), level validation
  (min dimension, overlaps, settle), shop/economy arithmetic, save
  round-trip + migrations, packet encoding.
- **Deterministic replays**: recorded input scripts per level; CI runs
  them natively and in Wasm (Node) and compares state hashes — catches
  physics regressions and platform divergence.
- **Headless sims**: every level settles; solution replays win;
  explosion chains reproducible; 10k-step soak with random shots, no
  NaNs, no body escapes the world.
- **Browser smoke** (Playwright): load page, screenshot menu/level/
  explosion, fire a shot, assert HUD state changes, zero console errors.
- **Perf gates**: bench physics step + particle update; fail CI on
  > 10 % regression; report Wasm size on every build.
- **Patch ritual** (standing rule): numbered patches Anton applies with
  `git am`; fresh-clone apply + identical tree hash + green tests before
  delivery; never push, never ask for credentials.

---

## 11. Milestones

Each milestone is one or more patches, playable/verifiable at the end.

- **M0 — Spike (prove the stack).** Pin Blood version; scaffold package;
  Wasm cdylib with `init/tick` exports; host page draws a Blood-driven
  instanced scene (spinning crates + particles) via frame packet;
  input round-trip; measure build time, Wasm size, fps. Evaluate
  `math`/`audio`/`noise` packages and read b2d/bloodstone sources.
  *Exit: triangle-to-crates demo at 60 fps, ABI v0 documented.*
- **M1 — Physics core.** Bodies, broad/narrowphase, solver, sleep, CCD,
  explosions, water; native test suite + bench; debug renderer mode
  (wireframe bodies in host). *Exit: tower settle + ball smash tests
  green, step < 2 ms at 200 bodies.*
- **M2 — Scene and renderer.** Island/table/cannon/scenery instancing,
  procedural textures, sky/water, shadows, RPG camera, aiming lane,
  HUD. *Exit: screenshot comparable to Canon, < 60 draw calls.*
- **M3 — Gameplay parity.** Aim/fire/score/shots/stars, materials,
  glass fracture, TNT chains, drowning, mass setting, 12 rebuilt
  levels, win/lose flow. *Exit: Canon, but in Blood, at 60+ fps.*
- **M4 — Juice and audio.** Full particle/effects catalogue, slow-mo,
  shockwaves, fireworks, ambient life, procedural SFX + music.
  *Exit: explosion screenshot beats Canon's.*
- **M5 — Career.** Chapter map, 40 levels, objectives, shop (balls +
  upgrades), economy, save/migrations, daily challenge, endless mode.
  *Exit: full playthrough possible, economy balanced by playtest.*
- **M6 — Ship.** GitHub Pages deploy workflow, CI gates, README with
  screenshot + play link, quality settings, touch controls polish,
  accessibility pass. *Exit: public URL, Anton-approved.*

Rough sizing: M0–M1 are the risk; if Blood fights us, we learn it in
M0/M1 for the price of a spike, not a rewrite.

---

## 12. Decisions needed from Anton (defaults chosen, override anytime)

1. **Renderer**: WebGL2 first (universal), WebGPU later. *(default)*
2. **Title**: "Canon Blood" working title; in-game name maybe
   *CANON: Blood & Powder*. *(default: keep repo name, decide at M6)*
3. **Balls/upgrades list** in §7: cut/keep Grapple and Magnet?
   *(default: keep, Grapple flagged experimental)*
4. **Native desktop build** later from the same core? *(default: web
   first, native only for tests/benches)*
5. **Difficulty**: Light mass default, generous shot counts, stars as
   the challenge. *(default, from Canon feedback)*

---

## 13. Sources

- Blood repo + README (install, platforms, warnings):
  <https://github.com/anomalyco/blood>
- Blood site: <https://blood-lang.org>
- Toolchain skill + guides (local, v0.0.30): `blood guide list`,
  `blood guide ffi` (Wasm ABI), `blood guide perf`, `blood pkg search`
- BLOOM (Doom in Blood, architecture template):
  <https://github.com/R44VC0RP/bloom>
- Mighty Creation (3D game in Blood):
  <https://www.orcdev.com/blog/blood-language-mighty-creation>
- Ecosystem survey (engines, games, packages):
  <https://github.com/govard108/awesome-blood>
- Canon (predecessor, lessons in §2):
  <https://github.com/AntonLapshin/canon>
