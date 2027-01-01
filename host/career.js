// Canon Blood career mode (0015, rebalanced + chapters 0016): pure
// progression/economy logic. Host owns career/UI; Blood owns
// structures/physics/ball behaviour. No DOM access: Node-testable.
//
// 0016 rebalance (Anton playtest: too easy, too much income):
// goals raised to ~scripted-run level, income cut across the pay
// formula, prices roughly tripled, aiming line is a mid/late-career
// purchase with a deliberately inaccurate first tier, barrels half
// strength (Blood side), heavy balls retired — the shop sells only
// explosive balls, available from the start but expensive. Campaign
// is 3 chapters x 12 contracts, each chapter a different scene.

export const SAVE_KEY = 'canon-blood-career-v1';
export const SAVE_VERSION = 2;
export const HEAVY_REFUND = 40; // 0015 heavy-ball price, refunded on migration

export const CHAPTERS = [
  { id: 1, name: 'Florida Island', blurb: 'Crates, glass, block houses and fortresses on the island.' },
  { id: 2, name: 'Desert Frontier', blurb: 'Adobe, timber, water towers and mine works in the canyon.' },
  { id: 3, name: 'Industrial Port', blurb: 'Containers, silos, refineries and steel keeps on the docks.' },
];

// Campaign: id = Blood structure id. Goals are destroyed-% targets
// calibrated against scripted-shot harness runs, raised ~6% in
// 0017 (Anton: still feels easy); see CAREER.md for the full table.
export const LEVELS = [
  // Chapter 1 — Florida Island
  { id: 1, chapter: 1, name: 'Crate Yard', balls: 5, goal: 16, reward: 140, blurb: 'Wooden crates, glass on top. Learn the arc — no aiming line yet.' },
  { id: 2, chapter: 1, name: 'Glassworks', balls: 5, goal: 20, reward: 170, blurb: 'Framed glass walls with crates sheltered behind.' },
  { id: 3, chapter: 1, name: 'Block Wall', balls: 5, goal: 13, reward: 210, blurb: 'Concrete blocks. Aim low, take the base out.' },
  { id: 4, chapter: 1, name: 'Twin Towers', balls: 6, goal: 18, reward: 260, blurb: 'Two block towers and a timber bridge. One barrel.' },
  { id: 5, chapter: 1, name: 'Timber Frame', balls: 6, goal: 29, reward: 320, blurb: 'Drywall and glass infill — and a barrel inside.' },
  { id: 6, chapter: 1, name: 'Barrel Depot', balls: 6, goal: 47, reward: 400, blurb: 'Warehouse full of explosive barrels. Chain them.' },
  { id: 7, chapter: 1, name: 'High Rise', balls: 7, goal: 58, reward: 480, blurb: 'A tall gray tower with a barrel at its heart.' },
  { id: 8, chapter: 1, name: 'Fortress', balls: 8, goal: 15, reward: 560, blurb: 'Curtain wall, gate, twin towers, metal plates.' },
  { id: 9, chapter: 1, name: 'Florida House', balls: 9, goal: 43, reward: 700, blurb: 'The full CBS house: garage, porch, barrels indoors.' },
  { id: 10, chapter: 1, name: 'Two-Story House', balls: 9, goal: 59, reward: 850, blurb: 'Stucco, shutters, five barrels inside.' },
  { id: 11, chapter: 1, name: 'Grand Fortress', balls: 10, goal: 22, reward: 1000, blurb: 'Bigger towers around an inner keep.' },
  { id: 12, chapter: 1, name: 'Citadel', balls: 12, goal: 22, reward: 1250, blurb: 'Three towers and the tallest keep. Spend explosives wisely.' },
  // Chapter 2 — Desert Frontier
  { id: 13, chapter: 2, name: 'Dusty Crates', balls: 6, goal: 9, reward: 420, blurb: 'Freight crates against an adobe backdrop.' },
  { id: 14, chapter: 2, name: 'Adobe Wall', balls: 6, goal: 19, reward: 480, blurb: 'Thick adobe, a glass lookout, crates behind.' },
  { id: 15, chapter: 2, name: 'Frontier Store', balls: 7, goal: 14, reward: 560, blurb: 'Adobe store with a porch and a side shed.' },
  { id: 16, chapter: 2, name: 'Water Tower', balls: 7, goal: 28, reward: 640, blurb: 'Tank on timber legs over the pump house.' },
  { id: 17, chapter: 2, name: 'Grain Silos', balls: 8, goal: 30, reward: 740, blurb: 'Twin silo towers and a barn.' },
  { id: 18, chapter: 2, name: 'Mine Headframe', balls: 8, goal: 19, reward: 840, blurb: 'Timber gantry, shaft house, ore crates.' },
  { id: 19, chapter: 2, name: 'Barrel Corral', balls: 8, goal: 12, reward: 960, blurb: 'A fenced yard of barrels in front of the barn.' },
  { id: 20, chapter: 2, name: 'Main Street', balls: 9, goal: 14, reward: 1080, blurb: 'Three storefronts in a row. Mind the barrel.' },
  { id: 21, chapter: 2, name: 'Canyon Fort', balls: 9, goal: 34, reward: 1220, blurb: 'Adobe curtain wall, towers and a keep.' },
  { id: 22, chapter: 2, name: 'Train Depot', balls: 10, goal: 26, reward: 1380, blurb: 'Long depot warehouse, water tower, freight.' },
  { id: 23, chapter: 2, name: 'Adobe Citadel', balls: 11, goal: 25, reward: 1560, blurb: 'Twin keeps behind a high adobe wall.' },
  { id: 24, chapter: 2, name: 'Frontier Fortress', balls: 12, goal: 14, reward: 1800, blurb: 'The whole frontier garrison. Bring explosives.' },
  // Chapter 3 — Industrial Port
  { id: 25, chapter: 3, name: 'Container Yard', balls: 7, goal: 16, reward: 700, blurb: 'Stacked containers, crates, a concrete wall.' },
  { id: 26, chapter: 3, name: 'Warehouse Row', balls: 7, goal: 19, reward: 800, blurb: 'Two warehouses with containers between.' },
  { id: 27, chapter: 3, name: 'Crane Dock', balls: 8, goal: 18, reward: 920, blurb: 'Gantry crane over the container stacks.' },
  { id: 28, chapter: 3, name: 'Silo Farm', balls: 8, goal: 28, reward: 1040, blurb: 'Three tall silos and a conveyor house.' },
  { id: 29, chapter: 3, name: 'Factory Floor', balls: 9, goal: 41, reward: 1180, blurb: 'Big warehouse, chimney, barrel stores.' },
  { id: 30, chapter: 3, name: 'Refinery', balls: 9, goal: 42, reward: 1340, blurb: 'Tank towers, pipes and a barrel farm.' },
  { id: 31, chapter: 3, name: 'Port Fortress', balls: 10, goal: 33, reward: 1520, blurb: 'Curtain wall, container bastions, a keep.' },
  { id: 32, chapter: 3, name: 'Steel Towers', balls: 10, goal: 18, reward: 1700, blurb: 'Twin steel-clad towers and a bridge.' },
  { id: 33, chapter: 3, name: 'Chemical Plant', balls: 11, goal: 53, reward: 1920, blurb: 'Silos, warehouse, gantry, barrel stores.' },
  { id: 34, chapter: 3, name: 'Harbor Keep', balls: 11, goal: 34, reward: 2160, blurb: 'Fortress, crane and containers on the dock.' },
  { id: 35, chapter: 3, name: 'Industrial Citadel', balls: 12, goal: 20, reward: 2440, blurb: 'High wall, twin keeps, a silo spire.' },
  { id: 36, chapter: 3, name: 'Port Authority', balls: 14, goal: 17, reward: 2800, blurb: 'The whole port stronghold. Everything must go.' },
];

export const BONUS = [
  { id: 101, name: 'Florida Sandbox', unlockAfter: 0, blurb: 'Unlimited balls. No goal, no fail.' },
  { id: 103, name: 'Barrel Playground', unlockAfter: 3, blurb: 'Crates, a tower, and far too many barrels.' },
  { id: 102, name: 'Two-Story Sandbox', unlockAfter: 6, blurb: 'Unlimited balls in the photo house.' },
  { id: 104, name: 'Desert Playground', unlockAfter: 15, blurb: 'Unlimited balls in the canyon.' },
  { id: 105, name: 'Port Playground', unlockAfter: 27, blurb: 'Unlimited balls on the docks.' },
];

// Upgrade tracks: prices[i] buys tier i+1. 0016: roughly 3x the
// 0015 prices against roughly half the income — the aiming line is
// a mid-Chapter-1/early-Chapter-2 purchase at the earliest, and
// tier 1 is deliberately inaccurate (see Blood lane generation).
export const UPGRADES = {
  aim:    { name: 'Aiming Line', prices: [3200, 8000],
            tiers: ['None', 'Rough hint (inaccurate)', 'Full accurate trajectory'],
            blurb: 'Tier 1 is a vague hint, not a solution. Tier 2 is exact.' },
  power:  { name: 'Cannon Power', prices: [800, 1800, 3800],
            tiers: ['Max power 34', 'Max power 40', 'Max power 46', 'Max power 52'],
            blurb: 'Heavier structures need a harder hit.' },
  reload: { name: 'Reload', prices: [600, 1400, 3000],
            tiers: ['1.2 s between shots', '0.7 s', '0.35 s', '0.12 s'],
            blurb: 'Fire again sooner while things are still falling.' },
  ammo:   { name: 'Extra Balls', prices: [1000, 2200, 4400],
            tiers: ['Level allowance', '+1 ball per level', '+2 balls', '+3 balls'],
            blurb: 'One more chance on every contract.' },
};
export const MAX_POWER = [34, 40, 46, 52];
export const RELOAD_S = [1.2, 0.7, 0.35, 0.12];

// Only explosive balls are sold (0016): standard balls are the free
// level allowance, heavy balls are retired. Explosive is available
// from the very start but priced as a save-up decision.
export const BALLS = [
  { type: 0, name: 'Standard', price: 0, blurb: 'Free. Counts against the level allowance.' },
  { type: 2, name: 'Explosive', price: 650, blurb: 'Full-strength blast on first hard impact. Barrels are half this.' },
];

export function newCareer() {
  return {
    version: SAVE_VERSION,
    money: 100,
    unlocked: 1,               // highest campaign level available
    stars: {},                 // levelId -> 0..3
    bestPct: {},               // levelId -> best destroyed %
    upgrades: { aim: 0, power: 0, reload: 0, ammo: 0 },
    inventory: { explosive: 0 },
    completed: false,
  };
}

// Accepts v2 saves and migrates v1 (0015): money/upgrades/stars/
// unlocked carry over untouched, heavy-ball inventory is refunded
// at its old $40 price and dropped. Anything else -> fresh career.
export function parseCareer(raw) {
  if (!raw) return newCareer();
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || typeof data !== 'object') return newCareer();
    if (data.version !== 1 && data.version !== SAVE_VERSION) return newCareer();
    const c = newCareer();
    c.money = Math.max(0, Math.floor(Number(data.money) || 0));
    if (data.version === 1) {
      const heavy = Math.max(0, Math.floor(Number(data.inventory?.heavy) || 0));
      c.money += heavy * HEAVY_REFUND;
    }
    c.unlocked = Math.min(LEVELS.length, Math.max(1, Math.floor(Number(data.unlocked) || 1)));
    for (const lvl of LEVELS) {
      const st = Math.floor(Number(data.stars?.[lvl.id]) || 0);
      if (st > 0) c.stars[lvl.id] = Math.min(3, st);
      const bp = Number(data.bestPct?.[lvl.id]);
      if (bp > 0) c.bestPct[lvl.id] = Math.min(100, bp);
    }
    for (const key of Object.keys(UPGRADES)) {
      c.upgrades[key] = Math.min(UPGRADES[key].prices.length,
        Math.max(0, Math.floor(Number(data.upgrades?.[key]) || 0)));
    }
    c.inventory.explosive = Math.max(0, Math.floor(Number(data.inventory?.explosive) || 0));
    c.completed = !!data.completed && c.unlocked >= LEVELS.length;
    return c;
  } catch {
    return newCareer();
  }
}

export function loadCareer(storage) {
  try { return parseCareer(storage.getItem(SAVE_KEY)); }
  catch { return newCareer(); }
}
export function saveCareer(storage, career) {
  try { storage.setItem(SAVE_KEY, JSON.stringify(career)); } catch {}
}
export function resetCareer(storage) {
  const c = newCareer();
  saveCareer(storage, c);
  return c;
}

export function levelById(id) { return LEVELS.find((l) => l.id === id) || null; }
export function bonusById(id) { return BONUS.find((l) => l.id === id) || null; }
export function bonusUnlocked(career, bonus) {
  return career.unlocked > bonus.unlockAfter || (bonus.unlockAfter === 0);
}
export function ballsForLevel(career, level) {
  return level.balls + career.upgrades.ammo;
}
export function chapterProgress(career, chapterId) {
  const levels = LEVELS.filter((l) => l.chapter === chapterId);
  const stars = levels.reduce((a, l) => a + (career.stars[l.id] || 0), 0);
  const cleared = levels.filter((l) => (career.stars[l.id] || 0) > 0).length;
  return { stars, maxStars: levels.length * 3, cleared, total: levels.length };
}

export function starsFor(level, pct, ballsLeft, ballsTotal) {
  if (pct < level.goal) return 0;
  let stars = 1;
  if (pct >= level.goal + 10 || ballsLeft >= Math.ceil(ballsTotal * 0.4)) stars = 2;
  if (pct >= level.goal + 20 && ballsLeft >= 1) stars = 3;
  return stars;
}

// Earnings for one finished attempt (0016: roughly half the 0015
// income). Destruction pay caps at 1.15x reward, win bonus 15%,
// score conversion score/300 capped at 35% of reward, unused balls
// pay a little. Replay guard: an attempt that does not beat your
// best % pays 10%, so farming or explosive-spamming replays loses
// money. Continuing past the goal (0016) trades unused-ball bonus
// for destruction/score pay and stars.
export function earningsFor(career, level, pct, score, ballsLeft) {
  const won = pct >= level.goal;
  const destruction = Math.round(level.reward * Math.min(pct / level.goal, 1.15));
  const winBonus = won ? Math.round(level.reward * 0.15) : 0;
  const unused = won ? ballsLeft * Math.round(5 + Math.min(level.id, 36) * 0.5) : 0;
  const scorePay = Math.min(Math.round(score / 300), Math.round(level.reward * 0.35));
  const gross = destruction + winBonus + unused + scorePay;
  const prevBest = career.bestPct[level.id] || 0;
  const improving = pct > prevBest + 0.01;
  const total = improving ? gross : Math.round(gross * 0.1);
  return { won, destruction, winBonus, unused, scorePay, gross, improving, total };
}

// Apply a finished attempt: money, stars, best, unlock. Returns the
// earnings breakdown. Mutates career (caller saves).
export function applyResult(career, level, pct, score, ballsLeft, ballsTotal) {
  const earn = earningsFor(career, level, pct, score, ballsLeft);
  career.money += earn.total;
  const stars = starsFor(level, pct, ballsLeft, ballsTotal);
  if (stars > (career.stars[level.id] || 0)) career.stars[level.id] = stars;
  if (pct > (career.bestPct[level.id] || 0)) career.bestPct[level.id] = Math.round(pct * 10) / 10;
  if (earn.won && level.id >= career.unlocked && level.id < LEVELS.length) {
    career.unlocked = level.id + 1;
  }
  if (earn.won && level.id === LEVELS.length) career.completed = true;
  return { ...earn, stars };
}

export function buyUpgrade(career, key) {
  const track = UPGRADES[key];
  if (!track) return { ok: false, reason: 'unknown' };
  const tier = career.upgrades[key];
  if (tier >= track.prices.length) return { ok: false, reason: 'maxed' };
  const price = track.prices[tier];
  if (career.money < price) return { ok: false, reason: 'funds', price };
  career.money -= price;
  career.upgrades[key] = tier + 1;
  return { ok: true, price, tier: tier + 1 };
}

export function buyBall(career, type, count = 1) {
  const ball = BALLS.find((b) => b.type === type);
  if (!ball || type !== 2 || count < 1) return { ok: false, reason: 'unknown' };
  const price = ball.price * count;
  if (career.money < price) return { ok: false, reason: 'funds', price };
  career.money -= price;
  career.inventory.explosive += count;
  return { ok: true, price };
}

// Consume one explosive ball from inventory. Standard is free.
export function consumeBall(career, type) {
  if (type === 0) return true;
  if (type === 2 && career.inventory.explosive > 0) { career.inventory.explosive--; return true; }
  return false;
}
export function ballAvailable(career, type) {
  return type === 0 || (type === 2 && career.inventory.explosive > 0);
}
