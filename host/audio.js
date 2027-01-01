// Canon Blood audio (0017 module split): synthesized WebAudio,
// no assets. Host forwards packet headers to audioTick().

// ---------------------------------------------------------------- audio
// Synthesized WebAudio, no assets: layered noise cracks/thuds driven by
// packet deltas (shots fired, destroyed-count jumps, shake jumps, win).
// Inits on first user gesture (autoplay policy); M toggles mute.
export const audio = { ctx: null, master: null, noise: null, voices: 0, muted: false,
                lastImpact: 0, prev: null };
export function ensureAudio() {
  if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 8;
    comp.connect(ctx.destination);
    audio.master = ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.9;
    audio.master.connect(comp);
    const len = ctx.sampleRate;
    audio.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = audio.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audio.ctx = ctx;
  } catch (err) { /* audio is optional */ }
}
function noiseBurst(dur, freq, q, gain, type = 'bandpass', sweepTo = 0) {
  if (!audio.ctx || audio.voices >= 14) return;
  const ctx = audio.ctx, t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = audio.noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.5;
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
  if (sweepTo > 0) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter).connect(g).connect(audio.master);
  audio.voices++;
  src.onended = () => { audio.voices--; };
  src.start(t, Math.random() * 0.5, dur + 0.05);
}
function thump(intensity) {
  if (!audio.ctx || audio.voices >= 14) return;
  const ctx = audio.ctx, t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(95, t);
  osc.frequency.exponentialRampToValueAtTime(38, t + 0.28);
  const g = ctx.createGain();
  g.gain.setValueAtTime(Math.min(0.9, intensity), t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
  osc.connect(g).connect(audio.master);
  audio.voices++;
  osc.onended = () => { audio.voices--; };
  osc.start(t); osc.stop(t + 0.35);
  noiseBurst(0.22, 240, 0.7, Math.min(0.5, intensity * 0.6), 'lowpass', 70);
}
function fireSound() {
  noiseBurst(0.5, 900, 0.6, 0.85, 'lowpass', 90);
  thump(0.85);
}
function breakSound(count) {
  const now = performance.now();
  if (now - audio.lastImpact < 50) return;   // throttle crackle
  audio.lastImpact = now;
  const gain = Math.min(0.55, 0.16 + Math.log2(count + 1) * 0.11);
  noiseBurst(0.16 + Math.min(0.25, count * 0.012), 650 + Math.random() * 1100, 1.1, gain);
  if (count >= 4) thump(Math.min(0.65, 0.25 + count * 0.03));
}
export function audioTick(header) {
  // header[27] = shots-fired counter (0014: shots header no longer
  // decrements, rapid fire is unlimited).
  const cur = { shots: header[27], destroyed: header[24], shake: header[16] };
  const prev = audio.prev;
  audio.prev = cur;
  if (!prev || !audio.ctx) return;
  if (cur.destroyed < prev.destroyed || cur.shots < prev.shots) return;  // restart
  if (cur.shots > prev.shots) fireSound();
  const broke = cur.destroyed - prev.destroyed;
  if (broke > 0) breakSound(broke);
  const shakeJump = cur.shake - prev.shake;
  if (shakeJump > 0.30) { thump(0.95); noiseBurst(0.7, 500, 0.5, 0.8, 'lowpass', 60); }
  else if (shakeJump > 0.13) thump(0.5);
}
export function toggleMute() {
  audio.muted = !audio.muted;
  if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.9;
  return audio.muted;
}
