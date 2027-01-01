# Canon Blood career mode (patch 0015)

Design + balance notes. Host (`host/host.js` + pure logic in
`host/career.js`) owns career, economy and UI; the Blood core owns
structures, physics and ball behaviour. ABI: `cb_tick(..., level_req,
ball_type, aim_tier)` — campaign levels 1–12, bonus sandboxes
101–103, ball types 0 standard / 1 heavy / 2 explosive, aim tiers
0 none / 1 short dotted / 2 full trajectory. Packet header adds
[28] balls alive, [29] selected ball type, [30] aim tier,
[31] destroyed %.

## Career save

`localStorage` key `canon-blood-career-v1`, schema version 1: money,
highest unlocked contract, stars + best % per level, cannon upgrade
tiers, special-ball inventory, completion flag. Corrupted or
wrong-version saves fall back to a fresh career. Continue / level
select / shop / bonus / reset (two-click confirm) on the career home
screen; Esc or ☰ Career reopens it. Best score per structure is
still kept separately (`canon-blood-best-<id>`).

## Campaign

12 contracts, progressively larger structures (bodies in brackets):
1 Crate Yard (50) → 2 Glassworks (104) → 3 Block Wall (170) →
4 Twin Towers (274) → 5 Timber Frame (152) → 6 Barrel Depot (269) →
7 High Rise (376) → 8 Fortress (556) → 9 Florida House (520) →
10 Two-Story House (750) → 11 Grand Fortress (741) → 12 Citadel
(757). Materials progress crates/glass → concrete → timber/drywall →
barrels → metal plates; the two houses are late contracts, then two
fortresses larger than either house. Camera pulls back on 11–12.

Each contract has a ball allowance (5–12) and a destroyed-% goal.
Goals look low on big block structures because destruction % counts
bodies displaced >1.6 m or toppled — a fortress can be gutted
visually at ~20%. Goals were calibrated at ~75% of a scripted
aimed-shot harness run per level (varied azimuth/elevation, standard
balls, allowance-sized shot count), so a decent human run with the
aiming line should clear them and a sloppy one should not:

| Level | Scripted % | Goal | Reward |
|---|---|---|---|
| 1 Crate Yard | 16.0 | 12 | $140 |
| 2 Glassworks | 20.2 | 15 | $170 |
| 3 Block Wall | 12.4 | 10 | $210 |
| 4 Twin Towers | 17.9 | 13 | $260 |
| 5 Timber Frame | 88.2 | 40 | $320 |
| 6 Barrel Depot | 95.5 | 45 | $400 |
| 7 High Rise | 96.5 | 30 | $480 |
| 8 Fortress | 15.3 | 12 | $560 |
| 9 Florida House | 43.8 | 35 | $700 |
| 10 Two-Story | 59.6 | 48 | $850 |
| 11 Grand Fortress | 22.8 | 18 | $1,000 |
| 12 Citadel | 21.1 | 16 | $1,250 |

Barrel-chain levels (5–7) swing huge if a barrel is hit and modest
otherwise; goals sit between the two outcomes. Stars: 1★ goal,
2★ goal+8% or ≥30% balls left, 3★ goal+18% with a ball to spare.
Goal reached = win even with balls left (collapse plays out 2 s);
out of balls + destruction settled = fail. Results panel shows the
earnings breakdown; bonus sandboxes never show it.

## Economy

Start: $100, 1 heavy ball. Earnings per attempt = destruction pay
(reward × pct/goal, capped 1.25×) + win bonus 25% + unused-ball
bonus ($15+$5/level each) + score conversion (score/120, capped
60% of reward). Replay guard: an attempt that does not beat your
best % on that level pays 20%, so farming level 1 or spamming
explosive balls on replays loses money.

Simulated first-clear earnings (scripted %/score above, no unused
balls): $215, $271, $323, $422, $620, $840, $1,008, $906, $1,300,
$1,778, $1,659, $2,024 — cumulative $11,466 by the Citadel if
nothing is bought. The first aiming-line tier ($250) is affordable
after contract 1–2; all upgrade tracks together cost $7,450, so a
full clear funds a maxed cannon plus a stock of special balls, with
choices along the way rather than a grind wall.

## Shop

Permanent cannon upgrades (tiered):
- **Aiming Line** $250 / $700 — none at start (per spec), then short
  dotted preview, then full trajectory.
- **Cannon Power** $300 / $650 / $1,200 — max power 34 → 40 → 46 → 52.
- **Reload** $200 / $500 / $1,000 — 1.2 s → 0.7 → 0.35 → 0.12 s.
- **Extra Balls** $350 / $800 / $1,500 — +1/+2/+3 balls per contract.

Special balls (per unit, count against the level allowance):
- **Heavy** $40 — 2.9× mass, bigger, weld-cutting scales with mass.
- **Explosive** $150 — full 0014 barrel blast on first hard contact
  (measured: one explosive ball on Block Wall destroys 32.9% vs
  4.1% for a standard ball). Priced so it is a decision, not a
  default: roughly one contract's profit in the mid-game.

## Bonus levels

Unlimited balls, no goal/fail/results, small/no money (none):
Florida Sandbox (open immediately), Barrel Playground (after
contract 3), Two-Story Sandbox (after contract 6).

## Honest limits

Balance is simulated from scripted shots, not human play; goal %,
prices and the explosive-ball price are the first knobs to tune
after playtesting. Heavy balls measured equal to standard on the
Block Wall scripted shot (both 4.1%) despite 2.9× mass — their
advantage shows in weld-cutting and momentum transfer on towers,
but if they feel weak in play, mass/radius are one-line changes.
