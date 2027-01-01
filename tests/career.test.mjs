// Career/economy core-logic tests (0017). Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../host/career.js';

const mem = () => { const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('level table: 36 contracts, 3 chapters, sane goals/balls/rewards', () => {
  assert.equal(C.LEVELS.length, 36);
  for (const ch of [1, 2, 3]) assert.equal(C.LEVELS.filter((l) => l.chapter === ch).length, 12);
  C.LEVELS.forEach((l, i) => {
    assert.equal(l.id, i + 1);
    assert.ok(l.goal >= 9 && l.goal <= 60, `goal L${l.id}`);
    assert.ok(l.balls >= 5 && l.balls <= 14);
    assert.ok(l.reward > 0);
  });
  assert.equal(C.BONUS.length, 5);
});

test('new career + save/load round trip', () => {
  const s = mem(); const c = C.newCareer();
  assert.equal(c.money, 100); assert.equal(c.unlocked, 1);
  c.money = 1234; c.stars[1] = 3; C.saveCareer(s, c);
  const back = C.loadCareer(s);
  assert.equal(back.money, 1234); assert.equal(back.stars[1], 3);
});

test('corrupted / wrong-version saves fall back to fresh career', () => {
  assert.equal(C.parseCareer('not json').money, 100);
  assert.equal(C.parseCareer({ version: 99, money: 9999 }).money, 100);
  assert.equal(C.parseCareer(null).unlocked, 1);
});

test('v1 migration refunds heavy balls, keeps progress', () => {
  const c = C.parseCareer({ version: 1, money: 500, unlocked: 9,
    stars: { 1: 3 }, bestPct: { 1: 22.5 },
    upgrades: { aim: 1, power: 2, reload: 0, ammo: 1 },
    inventory: { heavy: 3, explosive: 2 } });
  assert.equal(c.money, 500 + 3 * C.HEAVY_REFUND);
  assert.equal(c.unlocked, 9); assert.equal(c.stars[1], 3);
  assert.equal(c.upgrades.aim, 1); assert.equal(c.inventory.explosive, 2);
});

test('shop: upgrade purchase, insufficient funds, maxed', () => {
  const c = C.newCareer();
  assert.equal(C.buyUpgrade(c, 'aim').ok, false); // $3,200 > $100
  c.money = 20000;
  const r = C.buyUpgrade(c, 'aim');
  assert.ok(r.ok && r.tier === 1 && c.money === 20000 - 3200);
  assert.ok(C.buyUpgrade(c, 'aim').ok);
  assert.equal(C.buyUpgrade(c, 'aim').reason, 'maxed');
  assert.equal(C.buyUpgrade(c, 'nope').ok, false);
});

test('shop sells only explosive balls, available from start', () => {
  const c = C.newCareer(); c.money = 2000;
  assert.equal(C.buyBall(c, 0).ok, false);       // standard not sold
  assert.equal(C.buyBall(c, 1).ok, false);       // heavy retired
  assert.ok(C.buyBall(c, 2).ok);
  assert.equal(c.inventory.explosive, 1);
  assert.equal(c.money, 2000 - 650);
  assert.ok(C.consumeBall(c, 2));
  assert.equal(C.consumeBall(c, 2), false);      // empty inventory
  assert.ok(C.consumeBall(c, 0));                // standard free
});

test('earnings: win pays, replay non-improving pays 10%', () => {
  const c = C.newCareer(); const lvl = C.levelById(1);
  const e1 = C.earningsFor(c, lvl, lvl.goal, 3000, 1);
  assert.ok(e1.won && e1.total > lvl.reward);
  c.bestPct[1] = lvl.goal;
  const e2 = C.earningsFor(c, lvl, lvl.goal - 1, 3000, 1);
  assert.equal(e2.improving, false);
  assert.equal(e2.total, Math.round(e2.gross * 0.1));
});

test('applyResult unlocks next, stars, completion', () => {
  const c = C.newCareer(); const lvl = C.levelById(1);
  const r = C.applyResult(c, lvl, lvl.goal + 25, 5000, 2, lvl.balls);
  assert.equal(r.stars, 3); assert.equal(c.unlocked, 2);
  assert.ok(c.money > 100);
  const last = C.levelById(36); c.unlocked = 36;
  C.applyResult(c, last, last.goal, 0, 0, last.balls);
  assert.equal(c.completed, true);
});

test('stars thresholds and continue-after-goal economics', () => {
  const lvl = C.levelById(9);
  assert.equal(C.starsFor(lvl, lvl.goal - 1, 5, 9), 0);
  assert.equal(C.starsFor(lvl, lvl.goal, 0, 9), 1);
  assert.equal(C.starsFor(lvl, lvl.goal + 20, 1, 9), 3);
  // Continuing past goal: more destruction earns at least as much
  // destruction pay as stopping at goal (unused bonus aside).
  const c = C.newCareer();
  const stop = C.earningsFor(c, lvl, lvl.goal, 0, 3);
  const cont = C.earningsFor(c, lvl, lvl.goal + 15, 0, 0);
  assert.ok(cont.destruction >= stop.destruction);
});

test('chapter progress + bonus unlocks + ball allowance', () => {
  const c = C.newCareer();
  assert.ok(C.bonusUnlocked(c, C.bonusById(101)));
  assert.equal(C.bonusUnlocked(c, C.bonusById(103)), false);
  c.unlocked = 4; assert.ok(C.bonusUnlocked(c, C.bonusById(103)));
  c.stars[1] = 3; c.stars[2] = 2;
  const p = C.chapterProgress(c, 1);
  assert.deepEqual([p.stars, p.cleared, p.total], [5, 2, 12]);
  c.upgrades.ammo = 2;
  assert.equal(C.ballsForLevel(c, C.levelById(1)), C.levelById(1).balls + 2);
});
