// Headless simulation harness (0017): loads dist/canon_blood.wasm in
// Node and runs standardized scenarios — idle stability, scripted
// shot scans with settle time series, tick timing. Used for balance
// calibration and refactor behavior-preservation gates.
//   node tools/sim.mjs [--levels 1,9,12] [--idle] [--scan] [--json]
import { readFileSync } from 'node:fs';
import { LEVELS, BONUS } from '../host/career.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const levelIds = opt('--levels', null)
  ? opt('--levels').split(',').map(Number)
  : [...LEVELS.map((l) => l.id), ...BONUS.map((b) => b.id)];
const doIdle = args.includes('--idle') || !args.includes('--scan');
const doScan = args.includes('--scan') || !args.includes('--idle');
const asJson = args.includes('--json');

const bytes = readFileSync(new URL('../dist/canon_blood.wasm', import.meta.url));
const { instance } = await WebAssembly.instantiate(bytes, {});
const e = instance.exports;
e.__wasm_call_ctors();
const statePtr = e.blood_alloc(e.cb_state_size(), 16) >>> 0;
const packetPtr = e.blood_alloc(e.cb_packet_size(), 16) >>> 0;
e.cb_init(statePtr);

const DT = 1 / 60;
function tick(fire = 0, az = 0, el = 11, power = 30, levelReq = 0, ballType = 0, aimTier = 0) {
  const t0 = performance.now();
  e.cb_tick(statePtr, packetPtr, DT, fire, 0, az, el, power, levelReq, ballType, aimTier);
  return performance.now() - t0;
}
function header() { return new Float32Array(e.memory.buffer, packetPtr, 80); }
function stateHeader() { return new Float32Array(e.memory.buffer, statePtr, 32); }
function bodies() {
  // State: header[32] then bodies[768*36]; stride 36 (0018):
  // pos3 vel3 quat4 angvel3 kind mass radius alive cleared fuse
  // flash half3 invInertia3 sleepTimer sleeping origin3 destroyed
  // drownTimer drownAlpha reserved reserved
  return new Float32Array(e.memory.buffer, statePtr + 128, 768 * 36);
}
function metrics() {
  const h = header();
  const b = bodies();
  const total = Math.floor(h[23]);
  let ke = 0, awake = 0, maxSp = 0;
  for (let i = 0; i < total; i++) {
    const o = i * 36;
    if (b[o + 16] <= 0) continue;
    const sp2 = b[o + 3] ** 2 + b[o + 4] ** 2 + b[o + 5] ** 2;
    ke += 0.5 * b[o + 14] * sp2;
    if (b[o + 27] <= 0) awake++;
    maxSp = Math.max(maxSp, Math.sqrt(sp2));
  }
  return {
    pct: total ? h[24] / total * 100 : 0,
    destroyed: Math.floor(h[24]), total, score: Math.floor(h[9]),
    instances: Math.floor(h[11]), particles: Math.floor(h[12]),
    ke: +ke.toFixed(2), awake, maxSp: +maxSp.toFixed(2),
    meshCounts: Array.from({ length: 36 }, (_, k) => Math.floor(h[32 + k])),
  };
}
const pctile = (xs, q) => xs.length ? xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] : 0;

// Varied-aim scripted shots (deterministic): sweep azimuth/elevation.
const AIMS = [
  [0, 11, 30], [-6, 13, 32], [6, 13, 32], [-12, 16, 34], [12, 16, 34],
  [0, 18, 34], [-4, 9, 34], [4, 9, 34], [0, 14, 27], [-9, 11, 30],
  [9, 11, 30], [0, 22, 34], [-15, 14, 32], [15, 14, 32],
];

const results = [];
for (const id of levelIds) {
  const meta = LEVELS.find((l) => l.id === id);
  tick(0, 0, 11, 30, id);
  const start = metrics();
  const row = { id, name: meta?.name ?? `bonus ${id}`, bodies: start.total,
    instances: start.instances, meshCounts: start.meshCounts };
  if (doIdle) {
    const times = [];
    for (let i = 0; i < 600; i++) times.push(tick());
    const m = metrics();
    row.idle = { pct: +m.pct.toFixed(2), ke: m.ke, awake: m.awake,
      tickMedianMs: +pctile(times, 0.5).toFixed(3), tickP95Ms: +pctile(times, 0.95).toFixed(3) };
  }
  if (doScan && meta) {
    tick(0, 0, 11, 30, id); // fresh
    const times = [];
    let peakParticles = 0;
    for (let s = 0; s < meta.balls; s++) {
      const [az, el, pw] = AIMS[s % AIMS.length];
      times.push(tick(1, az, el, pw));
      for (let i = 0; i < 150; i++) { // 2.5 s between shots
        times.push(tick(0, az, el, pw));
        peakParticles = Math.max(peakParticles, metrics().particles);
      }
    }
    const series = {};
    let elapsed = 0;
    for (const t of [1, 3, 5, 10]) {
      while (elapsed < t) { times.push(tick()); elapsed += DT; }
      const m = metrics();
      series[`+${t}s`] = { pct: +m.pct.toFixed(1), ke: m.ke, awake: m.awake,
        maxSp: m.maxSp, score: m.score };
    }
    row.scan = { balls: meta.balls, goal: meta.goal, peakParticles,
      tickMedianMs: +pctile(times, 0.5).toFixed(3),
      tickP95Ms: +pctile(times, 0.95).toFixed(3), series };
  }
  results.push(row);
  if (!asJson) console.log(JSON.stringify(row));
}
if (asJson) console.log(JSON.stringify(results, null, 1));
