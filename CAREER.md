# Canon Blood career mode (patch 0015, chapters + rebalance 0016)

Design + balance notes. Host (`host/host.js` + pure logic in
`host/career.js`) owns career, economy and UI; the Blood core owns
structures, physics and ball behaviour. ABI: `cb_tick(..., level_req,
ball_type, aim_tier)` — campaign levels 1–36, bonus sandboxes
101–105, ball types 0 standard / 2 explosive (1 = retired heavy,
behaves as standard), aim tiers 0 none / 1 rough inaccurate hint /
2 full accurate trajectory. Packet header adds [28] balls alive,
[29] selected ball type, [30] aim tier, [31] destroyed %.

## Chapters (0016)

36 contracts, 3 chapters × 12, each chapter a distinct scene —
structures, palette, ground, sky and scenery all change:

1. **Florida Island** (1–12): crates/glass → concrete → timber →
   barrel depot → high rise → fortress → the two houses (9–10) →
   grand fortress → citadel. Palms, grass, sea.
2. **Desert Frontier** (13–24): dusty crates, adobe wall, frontier
   store, water tower, grain silos, mine headframe, barrel corral,
   main street, canyon fort, train depot, adobe citadel, frontier
   fortress. Adobe/sand/clay palette, cacti, mesas, sand plain.
3. **Industrial Port** (25–36): container yard, warehouse row,
   crane dock, silo farm, factory, refinery, port fortress, steel
   towers, chemical plant, harbor keep, industrial citadel, port
   authority. Blue-gray concrete/rust, containers, cranes, dark
   water, concrete apron.

Unlocking is sequential, so finishing a chapter opens the next.
Level select is grouped by chapter with cleared/star progress.
Bonus sandboxes: Florida (open), Barrel Playground (after 3),
Two-Story (after 6), Desert Playground (after 15), Port Playground
(after 27) — unlimited balls, no goal/fail/results.

Structures are parametric compositions (walls/towers/warehouses/
stores/gantries/tank towers/container stacks) in chapter materials;
body counts 50–757, all within the 768-body / 4096-bond budgets and
idle-stable (harness-verified, 0.00% destroyed, 0 awake at 5 s).

## Career save

`localStorage` key `canon-blood-career-v1`, schema version 2: money,
highest unlocked contract, stars + best % per level, cannon upgrade
tiers, explosive-ball inventory, completion flag. **Migration:**
0015 (v1) saves carry over — money/upgrades/stars/unlocked untouched,
heavy-ball inventory refunded at its old $40 price and dropped.
Corrupted or unknown-version saves fall back to a fresh career.
Continue / level select / shop / bonus / reset (two-click confirm)
on the career home screen; Esc or ☰ Career reopens it.

## Rebalance (0016)

Anton's 0015 playtest: too easy, too much income, prices too low,
goals too low, barrels too strong, aiming line too easy to get.
Changes:

- **Goals raised** from ~75% of scripted-run destruction to
  ~92–97% (table below). Scripted runs use allowance-sized standard
  balls at varied aims; a human targeting weak points/barrels can
  beat them, sloppy play fails.
- **Barrels half strength**: barrel detonations run at 0.5 blast
  energy (impulse ×√0.5, radius ×0.84, pressure thresholds up).
  Measured single-barrel chain destruction before → after:
  Twin Towers 74→28%, Barrel Depot 96→13% (chains no longer
  self-clear), Florida House 72→37%, Two-Story 90→69%. The
  explosive **ball** keeps full strength (32.9% vs 4.1% standard,
  one ball on Block Wall, unchanged).
- **Income cut** roughly in half: destruction pay caps at 1.15×
  reward (was 1.25×), win bonus 15% (was 25%), score conversion
  score/300 capped 35% of reward (was /120, 60%), unused-ball pay
  down, non-improving replays pay 10% (was 20%).
- **Prices roughly tripled** (below). Aiming line tier 1 is $3,200 —
  affordable after contract 8 only if you buy nothing else, so most
  of Chapter 1 is played without it — and tier 1 is now a **rough
  hint**: ≤12 faint dots along a deliberately perturbed arc
  (±~2°, power ±~6%, offset shifts as you adjust aim). Tier 2
  ($8,000) is the exact trajectory.
- **Continue after goal**: reaching the goal % no longer ends the
  contract. HUD shows goal reached + live stars; keep firing to
  push destruction/pay/stars, then **Finish** (or run out of balls
  and let it settle). Earnings/stars compute at finish, so unused
  balls trade against more destruction.
- **Shop sells only explosive balls** ($650, available from the
  start, a save-up decision: affordable after ~3 contracts).
  Standard balls are the free allowance; heavy balls are retired.

Stars: 1★ goal, 2★ goal+10% or ≥40% balls left, 3★ goal+20% with
a ball to spare.

## Balance table (scripted sim, 0016 physics)

Scripted % = final destruction of the harness run; goal ≈ 92–97%
of it in 0016, raised ~6% in 0017 (Anton: still easy) (L19 calibrated on a barrel-targeted sequence, 11.7%).
Earnings = first-clear pay at scripted %/score, no unused balls.

| Lvl | Contract | Bodies | Balls | Scripted % | Goal | Reward | Earn |
|---|---|---|---|---|---|---|---|
| 1 | Crate Yard | 50 | 5 | 16.0 | 16 | $140 | $172 |
| 2 | Glassworks | 104 | 5 | 20.2 | 20 | $170 | $213 |
| 3 | Block Wall | 170 | 5 | 12.4 | 13 | $210 | $253 |
| 4 | Twin Towers | 274 | 6 | 17.9 | 18 | $260 | $326 |
| 5 | Timber Frame | 152 | 6 | 28.9 | 29 | $320 | $404 |
| 6 | Barrel Depot | 269 | 6 | 47.6 | 47 | $400 | $545 |
| 7 | High Rise | 376 | 7 | 84.3 | 58 | $480 | $756 |
| 8 | Fortress | 556 | 8 | 15.3 | 15 | $560 | $722 |
| 9 | Florida House | 520 | 9 | 43.8 | 43 | $700 | $953 |
| 10 | Two-Story House | 750 | 9 | 59.6 | 59 | $850 | $1,243 |
| 11 | Grand Fortress | 741 | 10 | 22.8 | 22 | $1,000 | $1,299 |
| 12 | Citadel | 757 | 12 | 22.7 | 22 | $1,250 | $1,595 |
| 13 | Dusty Crates | 105 | 6 | 8.6 | 9 | $420 | $517 |
| 14 | Adobe Wall | 222 | 6 | 19.8 | 19 | $480 | $614 |
| 15 | Frontier Store | 276 | 7 | 13.8 | 14 | $560 | $686 |
| 16 | Water Tower | 188 | 7 | 28.2 | 28 | $640 | $814 |
| 17 | Grain Silos | 503 | 8 | 30.8 | 30 | $740 | $983 |
| 18 | Mine Headframe | 184 | 8 | 19.0 | 19 | $840 | $1,021 |
| 19 | Barrel Corral | 342 | 8 | 11.7 | 12 | $960 | $1,176 |
| 20 | Main Street | 450 | 9 | 14.0 | 14 | $1,080 | $1,344 |
| 21 | Canyon Fort | 734 | 9 | 34.3 | 34 | $1,220 | $1,588 |
| 22 | Train Depot | 345 | 10 | 26.7 | 26 | $1,380 | $1,731 |
| 23 | Adobe Citadel | 709 | 11 | 25.7 | 25 | $1,560 | $1,974 |
| 24 | Frontier Fortress | 743 | 12 | 13.7 | 14 | $1,800 | $2,205 |
| 25 | Container Yard | 115 | 7 | 15.7 | 16 | $700 | $842 |
| 26 | Warehouse Row | 372 | 7 | 19.4 | 19 | $800 | $1,000 |
| 27 | Crane Dock | 159 | 8 | 18.2 | 18 | $920 | $1,132 |
| 28 | Silo Farm | 717 | 8 | 27.9 | 28 | $1,040 | $1,347 |
| 29 | Factory Floor | 516 | 9 | 42.1 | 41 | $1,180 | $1,535 |
| 30 | Refinery | 269 | 9 | 50.9 | 42 | $1,340 | $1,849 |
| 31 | Port Fortress | 466 | 10 | 33.3 | 33 | $1,520 | $1,923 |
| 32 | Steel Towers | 496 | 10 | 18.5 | 18 | $1,700 | $2,137 |
| 33 | Chemical Plant | 703 | 11 | 55.0 | 53 | $1,920 | $2,556 |
| 34 | Harbor Keep | 747 | 11 | 34.5 | 34 | $2,160 | $2,761 |
| 35 | Industrial Citadel | 696 | 12 | 20.1 | 20 | $2,440 | $3,001 |
| 36 | Port Authority | 728 | 14 | 16.6 | 17 | $2,800 | $3,365 |

Cumulative first-clear earnings if nothing is bought: $8,581 after
Chapter 1, $23,234 after Chapter 2, $46,682 after Chapter 3
(starting money $100 included). All upgrade tracks together cost
$30,200, so a full clear funds a maxed cannon plus explosive balls,
with real choices along the way. First purchases: explosive ball /
reload tier 1 after ~3 contracts, power tier 1 after ~4, aiming
hint after ~8 (saving everything), exact trajectory mid-Chapter 2.

## Shop

Permanent cannon upgrades (tiered):
- **Aiming Line** $3,200 / $8,000 — none → rough inaccurate hint →
  full accurate trajectory.
- **Cannon Power** $800 / $1,800 / $3,800 — max power 34 → 52.
- **Reload** $600 / $1,400 / $3,000 — 1.2 s → 0.12 s.
- **Extra Balls** $1,000 / $2,200 / $4,400 — +1/+2/+3 per contract.

Explosive balls $650 each, available immediately, count against
the level allowance. Standard balls are free.

## Honest limits

Balance is simulated from scripted shots, not human play; goals sit
close to scripted performance, so early contracts without an aiming
line will take retries — that is the intent, but goal % and the
aim/explosive prices are the first knobs to tune after playtesting.
Barrel-chain levels (5–7, 19, 30, 33) swing with whether a barrel
is hit; goals assume at least one chain. Chapter 2/3 structures are
parametric compositions, less hand-authored than the two houses.
