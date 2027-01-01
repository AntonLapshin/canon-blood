// Canon Blood career mode (0015): pure progression/economy logic.
// Host owns career/UI; Blood owns structures/physics/ball behaviour.
// This module has no DOM access so Node can unit-test it directly.

export const SAVE_KEY = 'canon-blood-career-v1';
export const SAVE_VERSION = 1;

// Campaign: id = Blood structure id. goals are destroyed-% targets
// calibrated against scripted-shot harness runs (see CAREER.md):
// displacement-based destruction % runs low on big block structures
// and huge on barrel-chain levels, so goals are per-level, not uniform.
export const LEVELS = [
  { id: 1, name: 'Crate Yard', balls: 5, goal: 12, reward: 140, blurb: 'Wooden crates, glass on top. Learn the arc — no aiming line yet.' },
  { id: 2, name: 'Glassworks', balls: 5, goal: 15, reward: 170, blurb: 'Framed glass walls with crates sheltered behind.' },
  { id: 3, name: 'Block Wall', balls: 5, goal: 10, reward: 210, blurb: 'Concrete blocks. Aim low, take the base out.' },
  { id: 4, name: 'Twin Towers', balls: 6, goal: 13, reward: 260, blurb: 'Two block towers and a timber bridge. One barrel.' },
  { id: 5, name: 'Timber Frame', balls: 6, goal: 40, reward: 320, blurb: 'Drywall and glass infill — and a barrel inside.' },
  { id: 6, name: 'Barrel Depot', balls: 6, goal: 45, reward: 400, blurb: 'Warehouse full of explosive barrels. Chain them.' },
  { id: 7, name: 'High Rise', balls: 7, goal: 30, reward: 480, blurb: 'A tall gray tower with a barrel at its heart.' },
  { id: 8, name: 'Fortress', balls: 8, goal: 12, reward: 560, blurb: 'Curtain wall, gate, twin towers, metal plates.' },
  { id: 9, name: 'Florida House', balls: 9, goal: 35, reward: 700, blurb: 'The full CBS house: garage, porch, barrels indoors.' },
  { id: 10, name: 'Two-Story House', balls: 9, goal: 48, reward: 850, blurb: 'Stucco, shutters, five barrels inside. Bring heavy balls.' },
  { id: 11, name: 'Grand Fortress', balls: 10, goal: 18, reward: 1000, blurb: 'Bigger towers around an inner keep.' },
  { id: 12, name: 'Citadel', balls: 12, goal: 16, reward: 1250, blurb: 'Three towers and the tallest keep. Spend explosives wisely.' },
];

export const BONUS = [
  { id: 101, name: 'Florida Sandbox', unlockAfter: 0, blurb: 'Unlimited balls. No goal, no fail.' },
  { id: 102, name: 'Two-Story Sandbox', unlockAfter: 6, blurb: 'Unlimited balls in the photo house.' },
  { id: 103, name: 'Barrel Playground', unlockAfter: 3, blurb: 'Crates, a tower, and far too many barrels.' },
];

// Upgrade tracks: prices[i] buys tier i+1. Effects are read by host.
export const UPGRADES = {
  aim:    { name: 'Aiming Line', prices: [250, 700],
            tiers: ['None', 'Short dotted preview', 'Full trajectory'],
            blurb: 'The starting cannon has no aiming line at all.' },
  power:  { name: 'Cannon Power', prices: [300, 650, 1200],
            tiers: ['Max power 34', 'Max power 40', 'Max power 46', 'Max power 52'],
            blurb: 'Heavier structures need a harder hit.' },
  reload: { name: 'Reload', prices: [200, 500, 1000],
            tiers: ['1.2 s between shots', '0.7 s', '0.35 s', '0.12 s'],
            blurb: 'Fire again sooner while things are still falling.' },
  ammo:   { name: 'Extra Balls', prices: [350, 800, 1500],
            tiers: ['Level allowance', '+1 ball per level', '+2 balls', '+3 balls'],
            blurb: 'One more chance on every contract.' },
};
export const MAX_POWER = [34, 40, 46, 52];
export const RELOAD_S = [1.2, 0.7, 0.35, 0.12];

export const BALLS = [
  { type: 0, name: 'Standard', price: 0, blurb: 'Counts against the level allowance.' },
  { type: 1, name: 'Heavy', price: 40, blurb: '2.9× mass. Smashes through blockwork.' },
  { type: 2, name: 'Explosive', price: 150, blurb: 'Full barrel blast on first hard impact.' },
];

export function newCareer() {
  return {
    version: SAVE_VERSION,
    money: 100,
    unlocked: 1,               // highest campaign level available
    stars: {},                 // levelId -> 0..3
    bestPct: {},               // levelId -> best destroyed %
    upgrades: { aim: 0, power: 0, reload: 0, ammo: 0 },
    inventory: { heavy: 1, explosive: 0 },
    completed: false,
  };
}

export function parseCareer(raw) {
  if (!raw) return newCareer();
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || typeof data !== 'object' || data.version !== SAVE_VERSION) return newCareer();
    const c = newCareer();
    c.money = Math.max(0, Math.floor(Number(data.money) || 0));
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
    c.inventory.heavy = Math.max(0, Math.floor(Number(data.inventory?.heavy) || 0));
    c.inventory.explosive = Math.max(0, Math.floor(Number(data.inventory?.explosive) || 0));
    c.completed = !!data.completed;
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

export function starsFor(level, pct, ballsLeft, ballsTotal) {
  if (pct < level.goal) return 0;
  let stars = 1;
  if (pct >= level.goal + 8 || ballsLeft >= Math.ceil(ballsTotal * 0.3)) stars = 2;
  if (pct >= level.goal + 18 && ballsLeft >= 1) stars = 3;
  return stars;
}

// Earnings for one finished attempt. Replay farming guard: an attempt
// that does not beat your best % on the level pays 20%; improving
// pays full. Special balls cost money, so spamming explosives on a
// replay is a net loss by design.
export function earningsFor(career, level, pct, score, ballsLeft) {
  const won = pct >= level.goal;
  const destruction = Math.round(level.reward * Math.min(pct / level.goal, 1.25));
  const winBonus = won ? Math.round(level.reward * 0.25) : 0;
  const unused = won ? ballsLeft * (15 + level.id * 5) : 0;
  const scorePay = Math.min(Math.round(score / 120), Math.round(level.reward * 0.6));
  const gross = destruction + winBonus + unused + scorePay;
  const prevBest = career.bestPct[level.id] || 0;
  const improving = pct > prevBest + 0.01;
  const total = improving ? gross : Math.round(gross * 0.2);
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
  if (!ball || type === 0 || count < 1) return { ok: false, reason: 'unknown' };
  const price = ball.price * count;
  if (career.money < price) return { ok: false, reason: 'funds', price };
  career.money -= price;
  if (type === 1) career.inventory.heavy += count;
  if (type === 2) career.inventory.explosive += count;
  return { ok: true, price };
}

// Consume one special ball from inventory. Standard is free.
export function consumeBall(career, type) {
  if (type === 0) return true;
  if (type === 1 && career.inventory.heavy > 0) { career.inventory.heavy--; return true; }
  if (type === 2 && career.inventory.explosive > 0) { career.inventory.explosive--; return true; }
  return false;
}
export function ballAvailable(career, type) {
  return type === 0 || (type === 1 ? career.inventory.heavy > 0 : career.inventory.explosive > 0);
}
