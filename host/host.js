// Canon Blood host shell: loads the Blood Wasm core, forwards input,
// and executes instanced WebGL2 draws from the frame packet.
// Career/economy/UI live here + career.js (0015/0016); Blood owns
// structures, physics and ball behaviour (see CAREER.md).

const canvas = document.getElementById('gl');
const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
if (!gl) document.body.innerHTML = '<p style="padding:2em">WebGL2 is required.</p>';

import { MESH_VS, MESH_FS, DEPTH_VS, DEPTH_FS, SKY_VS, SKY_FS,
         POINTS_VS, POINTS_FS, LANE_VS, LANE_FS } from './shaders.js';
import { makeMeshes } from './geometry.js';
import { audioTick, ensureAudio, toggleMute } from './audio.js';
import * as C from './career.js';
window.addEventListener('pointerdown', ensureAudio);
window.addEventListener('keydown', ensureAudio);

function program(vs, fs) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  };
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const meshProg = program(MESH_VS, MESH_FS);
const skyProg = program(SKY_VS, SKY_FS);
const pointsProg = program(POINTS_VS, POINTS_FS);
const laneProg = program(LANE_VS, LANE_FS);
const depthProg = program(DEPTH_VS, DEPTH_FS);
// Uniform locations are queried once and cached (0017): the render
// loop previously re-queried ~15 locations every frame.
const uniformCache = new Map();
function U(prog, name) {
  const key = prog.__uid + ':' + name;
  let loc = uniformCache.get(key);
  if (loc === undefined) { loc = gl.getUniformLocation(prog, name); uniformCache.set(key, loc); }
  return loc;
}
[meshProg, skyProg, pointsProg, laneProg, depthProg].forEach((p, i) => { p.__uid = i; });


const meshes = makeMeshes(gl);

// Shadow map (single directional light, PCF in the mesh shader)
const SHADOW_SIZE = 2048;
const shadowTex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, shadowTex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0,
              gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
const shadowFbo = gl.createFramebuffer();
gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
gl.bindFramebuffer(gl.FRAMEBUFFER, null);
function ortho(l, r, b, t, n, f) {
  return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
}
const SUN_DIR = [-0.45, 0.85, 0.35];
const sunLen = Math.hypot(...SUN_DIR);
const sunUnit = SUN_DIR.map((v) => v / sunLen);
const lightVP = multiply(ortho(-46, 46, -46, 46, 5, 170),
  lookAt(sunUnit.map((v) => v * 70), [0, 0, 0]));

// Instance buffer: 4 regions x 128 instances x 16 floats (see main.blood)
const instanceBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
gl.bufferData(gl.ARRAY_BUFFER, 4096 * 16 * 4, gl.DYNAMIC_DRAW);
const particleBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
gl.bufferData(gl.ARRAY_BUFFER, 16384 * 8 * 4, gl.DYNAMIC_DRAW);
const laneBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, laneBuffer);
gl.bufferData(gl.ARRAY_BUFFER, 160 * 3 * 4, gl.DYNAMIC_DRAW);
const laneIndexBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, laneIndexBuffer);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: 160 }, (_, i) => i)), gl.STATIC_DRAW);
const skyBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

// ---------------------------------------------------------------- matrices
function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan((fovDeg * Math.PI / 180) / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function lookAt(eye, target, up = [0, 1, 0]) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1]);
}
function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}


// Instance regions must match emit_instance in packet.blood
// (0018: 6 procedural + 30 imported-model kinds, caps [1536, 256, 256, 128, 16, 32, 16, 32, 32, 256, 64, 32, 64, 32, 64, 128, 64, 128, 8, 32, 16, 32, 32, 32, 64, 64, 8, 32, 160, 32, 32, 32, 32, 8, 32, 32]).
const REGION_BASE = [0, 1536, 1792, 2048, 2176, 2192, 2224, 2240, 2272, 2304, 2560, 2624, 2656, 2720, 2752, 2816, 2944, 3008, 3136, 3144, 3176, 3192, 3224, 3256, 3288, 3352, 3416, 3424, 3456, 3616, 3648, 3680, 3712, 3744, 3752, 3784];

// ---------------------------------------------------------------- input/UI
const $ = (id) => document.getElementById(id);
const aim = { az: 0, el: 11, power: 27 };
let fireQueued = 0, restartQueued = 0, levelQueued = 0, currentLevel = 1;
let scoreLevel = 0, lastScore = -1, lastDestroyed = 0, bestScore = 0, milestonesHit = new Set(), toastTimer = 0;
function syncSliders() {
  $('az').value = aim.az; $('el').value = aim.el; $('power').value = aim.power;
  $('az-out').textContent = `${aim.az.toFixed(0)}°`;
  $('el-out').textContent = `${aim.el.toFixed(0)}°`;
  $('power-out').textContent = `${aim.power.toFixed(0)}`;
}
for (const key of ['az', 'el', 'power']) {
  $(key).addEventListener('input', (e) => { aim[key] = parseFloat(e.target.value); syncSliders(); });
}
$('fire-btn').addEventListener('click', queueFire);
$('menu-btn').addEventListener('click', renderHome);
$('finish-btn').addEventListener('click', finishAttempt);
document.querySelectorAll('#ballsel button').forEach((el) =>
  el.addEventListener('click', () => selectBall(Number(el.dataset.ball))));
let dragging = null;
canvas.addEventListener('pointerdown', (e) => { dragging = { x: e.clientX, y: e.clientY, az: aim.az, el: aim.el }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  aim.az = Math.max(-30, Math.min(30, dragging.az + (e.clientX - dragging.x) * 0.06));
  aim.el = Math.max(4, Math.min(55, dragging.el + (dragging.y - e.clientY) * 0.06));
  syncSliders();
});
canvas.addEventListener('pointerup', () => { dragging = null; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  aim.power = Math.max(14, Math.min(C.MAX_POWER[career.upgrades.power], aim.power - Math.sign(e.deltaY) * 0.8));
  syncSliders();
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') { queueFire(); e.preventDefault(); }
  if (e.code === 'KeyR' && !overlayOpen) {
    if (mode === 'campaign') startLevel(C.levelById(currentId));
    else startBonus(C.bonusById(currentId));
  }
  if (e.code === 'Digit1') selectBall(0);
  if (e.code === 'Digit2') selectBall(2);
  if (e.code === 'KeyQ') selectBall(selectedBall === 2 ? 0 : 2);
  if (e.code === 'Escape') renderHome();
  if (e.code === 'KeyM') {
    toggleMute();
  }
  if (e.code === 'ArrowLeft') aim.az = Math.max(-30, aim.az - 1);
  if (e.code === 'ArrowRight') aim.az = Math.min(30, aim.az + 1);
  if (e.code === 'ArrowUp') aim.el = Math.min(55, aim.el + 1);
  if (e.code === 'ArrowDown') aim.el = Math.max(4, aim.el - 1);
  syncSliders();
});
syncSliders();

// ---------------------------------------------------------------- career (0015)
// Host owns career/UI/economy; Blood owns structures/physics/balls.
let career = C.loadCareer(localStorage);
let mode = 'campaign';            // 'campaign' | 'bonus'
let currentId = 1;                // Blood structure id in play
let ballsLeft = 0, ballsTotal = 0;
let selectedBall = 0;
let overlayOpen = true;
let reloadUntil = 0;
let attemptDone = false, lastShotAt = 0, lastPctChangeAt = 0, lastPctSeen = 0;
let livePct = 0, liveScore = 0, goalHit = false;
// Finish the current contract now (0016: reaching the goal no
// longer ends the level — keep firing for more destruction, then
// finish; earnings/stars are computed at finish).
function finishAttempt() {
  if (mode !== 'campaign' || attemptDone || overlayOpen) return;
  const level = C.levelById(currentId);
  if (!level) return;
  attemptDone = true;
  renderResults(level, livePct, liveScore);
}
const save = () => C.saveCareer(localStorage, career);
const money = (v) => '$' + Math.round(v).toLocaleString();
const starsHtml = (n) => '<span class="stars">' + '★'.repeat(n) + '☆'.repeat(3 - n) + '</span>';

function showPanel(html) {
  $('panel').innerHTML = html;
  $('overlay').classList.add('show');
  overlayOpen = true;
}
function hidePanel() { $('overlay').classList.remove('show'); overlayOpen = false; }

function renderHome() {
  const totalStars = Object.values(career.stars).reduce((a, b) => a + b, 0);
  const next = C.LEVELS[Math.min(career.unlocked, C.LEVELS.length) - 1];
  showPanel(`
    <h2>CANON BLOOD</h2>
    <p>Career demolition across three chapters. Earn money, upgrade the cannon, buy explosive balls.
       Balance <span class="money">${money(career.money)}</span> · ${totalStars}★ ·
       Explosive ×${career.inventory.explosive}
       ${career.completed ? '· 🏆 Port Authority demolished' : ''}</p>
    <div class="row" style="margin:16px 0">
      <button class="btn primary" id="ui-continue">▶ Continue: ${next.id}. ${next.name}</button>
      <button class="btn" id="ui-shop">🛒 Shop</button>
      <button class="btn danger" id="ui-reset">Reset career</button>
    </div>
    ${C.CHAPTERS.map((ch) => {
      const prog = C.chapterProgress(career, ch.id);
      const lockedCh = career.unlocked <= (ch.id - 1) * 12;
      return `<h3>Chapter ${ch.id} — ${ch.name} ${lockedCh ? '🔒' : ''} · ${prog.cleared}/${prog.total} cleared · ${prog.stars}/${prog.maxStars}★</h3>
      <p class="chapter-blurb">${ch.blurb}</p>
      <div class="grid">${C.LEVELS.filter((l) => l.chapter === ch.id).map((l) => {
        const locked = l.id > career.unlocked;
        return `<button class="card" data-level="${l.id}" ${locked ? 'disabled' : ''}>
          <b>${locked ? '🔒 ' : ''}${l.id}. ${l.name}</b>
          <span>${starsHtml(career.stars[l.id] || 0)} goal ${l.goal}% · ${l.balls + career.upgrades.ammo} balls</span>
          <span>reward ${money(l.reward)}${career.bestPct[l.id] ? ' · best ' + career.bestPct[l.id] + '%' : ''}</span>
        </button>`;
      }).join('')}</div>`;
    }).join('')}
    <h3>Bonus — unlimited balls, just destruction</h3>
    <div class="grid">${C.BONUS.map((b) => {
      const locked = !C.bonusUnlocked(career, b);
      return `<button class="card" data-bonus="${b.id}" ${locked ? 'disabled' : ''}>
        <b>${locked ? '🔒 ' : ''}${b.name}</b><span>${b.blurb}</span>
        ${locked ? `<span>Unlocks after contract ${b.unlockAfter}</span>` : ''}
      </button>`;
    }).join('')}</div>`);
  $('ui-continue').onclick = () => renderIntro(next);
  $('ui-shop').onclick = () => renderShop(renderHome);
  $('ui-reset').onclick = (e) => {
    if (e.target.dataset.armed) { career = C.resetCareer(localStorage); syncUpgrades(); renderHome(); }
    else { e.target.dataset.armed = '1'; e.target.textContent = 'Really reset? Click again'; }
  };
  $('panel').querySelectorAll('[data-level]').forEach((el) =>
    el.onclick = () => renderIntro(C.levelById(Number(el.dataset.level))));
  $('panel').querySelectorAll('[data-bonus]').forEach((el) =>
    el.onclick = () => startBonus(C.bonusById(Number(el.dataset.bonus))));
}

function renderShop(back) {
  const up = Object.entries(C.UPGRADES).map(([key, t]) => {
    const tier = career.upgrades[key];
    const maxed = tier >= t.prices.length;
    const price = maxed ? null : t.prices[tier];
    return `<div class="shop-item"><div><b>${t.name} — ${t.tiers[tier]}</b>
      <span>${t.blurb}</span>${maxed ? '<span>Maxed out.</span>' :
      `<span>Next: ${t.tiers[tier + 1]}</span>`}</div>
      <button class="btn ${!maxed && career.money >= price ? 'primary' : ''}" data-up="${key}"
        ${maxed || career.money < price ? 'disabled' : ''}>${maxed ? 'MAX' : money(price)}</button></div>`;
  }).join('');
  const balls = C.BALLS.filter((b) => b.type > 0).map((b) => {
    const owned = career.inventory.explosive;
    return `<div class="shop-item"><div><b>${b.name} ball ×${owned}</b><span>${b.blurb}</span></div>
      <div class="row"><button class="btn" data-ball-buy="${b.type}" ${career.money < b.price ? 'disabled' : ''}>${money(b.price)}</button>
      <button class="btn" data-ball-buy5="${b.type}" ${career.money < b.price * 5 ? 'disabled' : ''}>×5 ${money(b.price * 5)}</button></div></div>`;
  }).join('');
  showPanel(`<h2>Shop</h2><p>Balance <span class="money">${money(career.money)}</span></p>
    <h3>Cannon upgrades (permanent)</h3>${up}<h3>Explosive balls (per unit, count against level allowance; standard balls are free)</h3>${balls}
    <div class="row" style="margin-top:16px"><button class="btn primary" id="ui-back">← Back</button></div>`);
  $('ui-back').onclick = back;
  $('panel').querySelectorAll('[data-up]').forEach((el) => el.onclick = () => {
    if (C.buyUpgrade(career, el.dataset.up).ok) { save(); syncUpgrades(); renderShop(back); }
  });
  $('panel').querySelectorAll('[data-ball-buy]').forEach((el) => el.onclick = () => {
    if (C.buyBall(career, Number(el.dataset.ballBuy)).ok) { save(); renderShop(back); }
  });
  $('panel').querySelectorAll('[data-ball-buy5]').forEach((el) => el.onclick = () => {
    if (C.buyBall(career, Number(el.dataset.ballBuy5), 5).ok) { save(); renderShop(back); }
  });
}

function renderIntro(level) {
  const total = C.ballsForLevel(career, level);
  showPanel(`<h2>${level.id}. ${level.name}</h2>
    <p><b>Chapter ${level.chapter} — ${C.CHAPTERS[level.chapter - 1].name}.</b> ${level.blurb}</p>
    <table class="breakdown">
      <tr><td>Goal</td><td>destroy ${level.goal}% (keep firing past it for more pay/stars, then Finish)</td></tr>
      <tr><td>Balls</td><td>${total} (special balls count too)</td></tr>
      <tr><td>Reward</td><td>${money(level.reward)} + bonuses</td></tr>
      <tr><td>Your best</td><td>${career.bestPct[level.id] ? career.bestPct[level.id] + '%' : '—'} ${starsHtml(career.stars[level.id] || 0)}</td></tr>
      <tr><td>Balance</td><td>${money(career.money)}</td></tr>
    </table>
    <div class="row"><button class="btn primary" id="ui-start">▶ Start contract</button>
    <button class="btn" id="ui-shop2">🛒 Shop</button>
    <button class="btn" id="ui-home">Contracts</button></div>`);
  $('ui-start').onclick = () => startLevel(level);
  $('ui-shop2').onclick = () => renderShop(() => renderIntro(level));
  $('ui-home').onclick = renderHome;
}

function startLevel(level) {
  mode = 'campaign'; currentId = level.id;
  ballsTotal = ballsLeft = C.ballsForLevel(career, level);
  attemptDone = false; goalHit = false; livePct = 0; liveScore = 0;
  lastPctSeen = 0; lastPctChangeAt = performance.now();
  if (!C.ballAvailable(career, selectedBall)) selectedBall = 0;
  levelQueued = level.id;
  hidePanel();
}
function startBonus(bonus) {
  mode = 'bonus'; currentId = bonus.id;
  ballsTotal = ballsLeft = Infinity;
  attemptDone = false; goalHit = false;
  levelQueued = bonus.id;
  hidePanel();
}

function renderResults(level, pct, score) {
  const earn = C.applyResult(career, level, pct, score, ballsLeft, ballsTotal);
  save();
  const next = C.levelById(level.id + 1);
  showPanel(`<h2>${earn.won ? '✅ Contract complete' : '❌ Contract failed'}</h2>
    <p>${level.id}. ${level.name} — destroyed <b>${pct.toFixed(1)}%</b> of ${level.goal}% goal ·
       score ${Math.round(score).toLocaleString()} · ${starsHtml(earn.stars)}</p>
    <table class="breakdown">
      <tr><td>Destruction pay</td><td>${money(earn.destruction)}</td></tr>
      <tr><td>Win bonus</td><td>${money(earn.winBonus)}</td></tr>
      <tr><td>Unused balls (${ballsLeft})</td><td>${money(earn.unused)}</td></tr>
      <tr><td>Score conversion</td><td>${money(earn.scorePay)}</td></tr>
      ${earn.improving ? '' : '<tr><td>Replay (no improvement)</td><td>×0.1</td></tr>'}
      <tr><td><b>Earned</b></td><td><b>${money(earn.total)}</b></td></tr>
      <tr><td>Balance</td><td>${money(career.money)}</td></tr>
    </table>
    <div class="row">
      ${earn.won && next ? `<button class="btn primary" id="ui-next">▶ Next: ${next.name}</button>` : ''}
      <button class="btn" id="ui-replay">↻ Replay</button>
      <button class="btn" id="ui-shop3">🛒 Shop</button>
      <button class="btn" id="ui-home2">Contracts</button>
    </div>`);
  if (earn.won && next) $('ui-next').onclick = () => renderIntro(next);
  $('ui-replay').onclick = () => startLevel(level);
  $('ui-shop3').onclick = () => renderShop(() => renderResultsAgain(level));
  $('ui-home2').onclick = renderHome;
}
// Shop back from results must not re-apply earnings.
function renderResultsAgain(level) {
  showPanel(`<h2>${level.id}. ${level.name}</h2><p>Balance <span class="money">${money(career.money)}</span></p>
    <div class="row"><button class="btn primary" id="ui-replay">↻ Replay</button>
    <button class="btn" id="ui-home2">Contracts</button></div>`);
  $('ui-replay').onclick = () => startLevel(level);
  $('ui-home2').onclick = renderHome;
}

function syncUpgrades() {
  const maxP = C.MAX_POWER[career.upgrades.power];
  $('power').max = maxP;
  if (aim.power > maxP) aim.power = maxP;
  syncSliders();
}
function queueFire() {
  if (overlayOpen || attemptDone) return;
  const now = performance.now();
  if (now < reloadUntil) return;
  if (mode === 'campaign' && ballsLeft <= 0) return;
  if (!C.ballAvailable(career, selectedBall)) { selectedBall = 0; return; }
  C.consumeBall(career, selectedBall); save();
  if (mode === 'campaign') ballsLeft--;
  lastShotAt = now;
  reloadUntil = now + C.RELOAD_S[career.upgrades.reload] * 1000;
  fireQueued++;
}
function selectBall(type) {
  if (C.ballAvailable(career, type)) selectedBall = type;
}

// ---------------------------------------------------------------- main loop
let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
function resize() {
  const w = Math.floor(canvas.clientWidth * pixelRatio), h = Math.floor(canvas.clientHeight * pixelRatio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, canvas.width, canvas.height);
}

async function start() {
  const bytes = await (await fetch('canon_blood.wasm')).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  e.__wasm_call_ctors();
  const statePtr = e.blood_alloc(e.cb_state_size(), 16) >>> 0;
  const packetPtr = e.blood_alloc(e.cb_packet_size(), 16) >>> 0;
  e.cb_init(statePtr);
  window.__canonBlood = { exports: e, statePtr, packetPtr };

  let last = performance.now(), fpsEma = 60, frame = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (dt > 0) fpsEma = fpsEma * 0.95 + (1 / dt) * 0.05;
    resize();
    e.cb_tick(statePtr, packetPtr, dt, fireQueued, restartQueued, aim.az, aim.el, aim.power, levelQueued, selectedBall, career.upgrades.aim);
    fireQueued = 0; restartQueued = 0; levelQueued = 0;
    const mem = e.memory.buffer;
    const header = new Float32Array(mem, packetPtr, 80);
    const instances = new Float32Array(mem, packetPtr + 320, 4096 * 16);
    const particles = new Float32Array(mem, packetPtr + 320 + 65536 * 4, 16384 * 8);
    const lane = new Float32Array(mem, packetPtr + 320 + 65536 * 4 + 131072 * 4, 160 * 3);
    audioTick(header);
    const cam = [header[0], header[1], header[2]];
    const target = [header[3], header[4], header[5]];
    const aspect = canvas.width / Math.max(canvas.height, 1);
    const fov = aspect < 1 ? header[6] + 12 : header[6];
    const vp = multiply(perspective(fov, aspect, 0.1, 320), lookAt(cam, target));

    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(skyProg);
    gl.uniform1f(U(skyProg, 'uTime'), header[7]);
    gl.uniform1f(U(skyProg, 'uChapter'),
      currentId >= 104 ? (currentId === 104 ? 1 : 2)
      : currentId > 100 ? 0 : Math.floor((currentId - 1) / 12));
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Shadow pass
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances);
    const counts = Array.from({ length: 36 }, (_, k) => header[32 + k]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depthProg);
    gl.uniformMatrix4fv(U(depthProg, 'uLightVP'), false, lightVP);
    for (let kind = 0; kind < 36; kind++) {
      if (kind === 4 || kind === 5 || kind === 27) continue; // plane/ring/cloud cast no shadow
      if (counts[kind] <= 0) continue;
      gl.bindVertexArray(meshes[kind].vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      const base = REGION_BASE[kind] * 16 * 4, stride = 16 * 4;
      for (const [loc, size, off] of [[2, 3, 0], [3, 3, 12], [4, 4, 24], [6, 1, 60]]) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, base + off);
        gl.vertexAttribDivisor(loc, 1);
      }
      gl.drawElementsInstanced(gl.TRIANGLES, meshes[kind].count, meshes[kind].indexType, 0, counts[kind]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    resize();

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(meshProg);
    gl.uniformMatrix4fv(U(meshProg, 'uVP'), false, vp);
    gl.uniformMatrix4fv(U(meshProg, 'uLightVP'), false, lightVP);
    gl.uniform3fv(U(meshProg, 'uCam'), cam);
    gl.uniform1f(U(meshProg, 'uTime'), header[7]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(U(meshProg, 'uShadowMap'), 0);
    for (let kind = 0; kind < 36; kind++) {
      if (counts[kind] <= 0) continue;
      gl.bindVertexArray(meshes[kind].vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      const base = REGION_BASE[kind] * 16 * 4, stride = 16 * 4;
      const attribs = [[2, 3, 0], [3, 3, 12], [4, 4, 24], [5, 4, 40], [6, 1, 60]];
      for (const [loc, size, off] of attribs) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, base + off);
        gl.vertexAttribDivisor(loc, 1);
      }
      if (kind === 5) { gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); }
      gl.drawElementsInstanced(gl.TRIANGLES, meshes[kind].count, meshes[kind].indexType, 0, counts[kind]);
      if (kind === 5) { gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
    }
    gl.bindVertexArray(null);

    // Particles
    const pcount = Math.floor(header[12]);
    if (pcount > 0) {
      gl.depthMask(false);
      gl.useProgram(pointsProg);
      gl.uniformMatrix4fv(U(pointsProg, 'uVP'), false, vp);
      gl.uniform1f(U(pointsProg, 'uPixelRatio'), pixelRatio);
      gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, particles.subarray(0, pcount * 8));
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(0, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
      gl.drawArrays(gl.POINTS, 0, pcount);
      gl.depthMask(true);
    }
    // Aiming lane (additive glow points)
    const laneCount = Math.floor(header[13]);
    if (laneCount > 0) {
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(laneProg);
      gl.uniformMatrix4fv(U(laneProg, 'uVP'), false, vp);
      gl.uniform1f(U(laneProg, 'uPixelRatio'), pixelRatio);
      gl.uniform1f(U(laneProg, 'uCount'), laneCount);
      gl.uniform1f(U(laneProg, 'uTier'), career.upgrades.aim);
      gl.bindBuffer(gl.ARRAY_BUFFER, laneBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lane.subarray(0, laneCount * 3));
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0); gl.vertexAttribDivisor(0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, laneIndexBuffer);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 4, 0); gl.vertexAttribDivisor(1, 0);
      gl.disableVertexAttribArray(2);
      gl.drawArrays(gl.POINTS, 0, laneCount);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
    }

    // HUD + scoring (0013): score/combo from packet header
    // [9]=score [14]=combo multiplier [15]=combo count [26]=window.
    const lvl = Math.floor(header[25]);
    const score = Math.floor(header[9]);
    const pctNow = header[23] > 0 ? header[24] / header[23] * 100 : 0;
    if (lvl !== scoreLevel || score < lastScore || header[24] < lastDestroyed) {
      // Restart / level switch: reset popups, milestones, best.
      scoreLevel = lvl; lastScore = score; lastDestroyed = header[24];
      milestonesHit = new Set();
      bestScore = Number(localStorage.getItem('canon-blood-best-' + lvl) || 0);
      document.getElementById('popups').replaceChildren();
    }
    if (score > bestScore) {
      bestScore = score;
      try { localStorage.setItem('canon-blood-best-' + lvl, String(bestScore)); } catch {}
    }
    if (score > lastScore && lastScore >= 0) {
      const gain = score - lastScore;
      if (gain >= 40) {
        const el = document.createElement('div');
        el.className = 'popup';
        el.textContent = '+' + gain.toLocaleString();
        el.style.left = (44 + Math.random() * 18) + '%';
        el.style.top = (34 + Math.random() * 14) + '%';
        const box = document.getElementById('popups');
        box.appendChild(el);
        while (box.children.length > 14) box.firstChild.remove();
        setTimeout(() => el.remove(), 1200);
      }
    }
    lastScore = score; lastDestroyed = header[24];
    for (const m of [25, 50, 75, 90]) {
      if (pctNow >= m && !milestonesHit.has(m)) {
        milestonesHit.add(m);
        const toast = document.getElementById('toast');
        toast.textContent = m + '% demolished';
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
      }
    }
    const comboMult = header[14] || 1;
    const comboEl = document.getElementById('combo');
    comboEl.style.opacity = header[15] > 1 ? '1' : '0';
    document.getElementById('combo-mult').textContent = '×' + comboMult.toFixed(2).replace(/0$/, '');
    document.getElementById('combo-count').textContent = Math.floor(header[15]) + ' combo';
    document.getElementById('best').textContent = bestScore.toLocaleString();
    currentLevel = lvl;
    const lvlMeta = C.levelById(currentId);
    const bonusMeta = C.bonusById(currentId);
    $('subtitle').textContent = mode === 'bonus'
      ? (bonusMeta ? bonusMeta.name + ' · unlimited balls' : 'Bonus')
      : (lvlMeta ? `Ch${lvlMeta.chapter} · ${lvlMeta.id}. ${lvlMeta.name} · goal ${lvlMeta.goal}%` : 'Career');
    $('money').textContent = money(career.money);
    $('shots').textContent = mode === 'bonus' ? '∞' : String(ballsLeft);
    const destroyedPct = header[23] > 0 ? Math.floor(header[24] / header[23] * 100) : 0;
    $('remaining').textContent = destroyedPct + '%';
    $('score').textContent = score.toLocaleString();
    livePct = pctNow; liveScore = score;
    if (mode === 'campaign' && lvlMeta && pctNow >= lvlMeta.goal) goalHit = true;
    const liveStars = mode === 'campaign' && lvlMeta
      ? C.starsFor(lvlMeta, pctNow, Math.max(ballsLeft, 0), ballsTotal) : 0;
    $('goal-label').textContent = mode === 'bonus' ? 'Bonus — unlimited balls'
      : goalHit
        ? `✅ Goal ${lvlMeta.goal}% reached · ${pctNow.toFixed(1)}% destroyed · ${'★'.repeat(liveStars)}${'☆'.repeat(3 - liveStars)} — keep firing or Finish`
        : `Goal ${lvlMeta.goal}% · ${pctNow.toFixed(1)}% destroyed`;
    $('goalfill').style.width = mode === 'bonus' ? '100%'
      : Math.min(100, pctNow / lvlMeta.goal * 100) + '%';
    $('goalfill').style.background = goalHit && mode === 'campaign'
      ? 'linear-gradient(90deg,#7ee787,#2ea043)' : '';
    const finishBtn = $('finish-btn');
    finishBtn.style.display = mode === 'campaign' && !overlayOpen && !attemptDone ? '' : 'none';
    finishBtn.textContent = goalHit ? '✔ Finish contract' : 'Finish / give up';
    finishBtn.classList.toggle('ready', goalHit);
    document.querySelectorAll('#ballsel button').forEach((el) => {
      const t = Number(el.dataset.ball);
      el.classList.toggle('active', selectedBall === t);
      el.disabled = !C.ballAvailable(career, t);
      el.textContent = t === 0 ? 'Standard' : `Explosive ×${career.inventory.explosive}`;
    });
    $('fire-btn').disabled = overlayOpen || attemptDone ||
      (mode === 'campaign' && ballsLeft <= 0) || performance.now() < reloadUntil;
    // Career end detection (0016): reaching the goal does NOT end
    // the level — the player may keep firing for more pay/stars and
    // press Finish. Auto-results only when out of balls and the
    // destruction has settled.
    if (mode === 'campaign' && !attemptDone && !overlayOpen && lvlMeta && lvl === currentId) {
      const nowMs = performance.now();
      if (Math.abs(pctNow - lastPctSeen) > 0.05) { lastPctSeen = pctNow; lastPctChangeAt = nowMs; }
      const settled = ballsLeft <= 0 && header[28] <= 0 &&
        nowMs - lastPctChangeAt > 2500 && nowMs - lastShotAt > 4000;
      if (settled) {
        attemptDone = true;
        renderResults(lvlMeta, pctNow, score);
      }
    }
    if ((frame++ & 31) === 0) {
      $('fps').textContent = `${fpsEma.toFixed(0)} fps · ${Math.floor(header[11])} instances · ${pcount} particles`;
      // Adaptive resolution
      if (fpsEma < 55 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); resize(); }
      else if (fpsEma > 59 && pixelRatio < Math.min(window.devicePixelRatio || 1, 1.25)) { pixelRatio += 0.25; resize(); }
    }
  }
  syncUpgrades();
  renderHome();
  requestAnimationFrame(tick);
}
start().catch((err) => {
  document.body.insertAdjacentHTML('beforeend',
    `<div style="position:fixed;inset:auto 20px 20px 20px;z-index:9;background:#7a1f1f;color:#fff;padding:16px 20px;border-radius:14px;font-family:system-ui">Failed to start Canon Blood: ${err.message}</div>`);
  console.error(err);
});
