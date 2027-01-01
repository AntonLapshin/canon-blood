// ABI / cross-side consistency tests (0017): packet layout and
// instance regions are hard-coded in Blood and host; level ids in
// career.js must exist in Blood. These tests parse both sides so
// drift fails loudly instead of rendering garbage.
// Run after ./tools/build.sh: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { LEVELS, BONUS } from '../host/career.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('instance regions match Blood packet generation and host', () => {
  const packet = read('packet.blood');
  const host = read('host/host.js');
  assert.match(packet, /box 1536, sphere 512, cylinder 512, cone 256/);
  assert.match(host, /REGION_BASE = \[0, 1536, 2048, 2560, 2816, 2944\]/);
  // region caps sum to MAX_INSTANCES
  const core = read('core.blood');
  assert.match(core, /MAX_INSTANCES: u64 = 3072/);
  assert.equal(1536 + 512 + 512 + 256 + 128 + 128, 3072);
});

test('packet/state sizes in Blood match host typed-array layout', () => {
  const core = read('core.blood');
  const host = read('host/host.js');
  assert.match(core, /cb_state_size\(\) -> u32 \{\s*1179968/);
  assert.match(core, /cb_packet_size\(\) -> u32 \{\s*722944/);
  assert.match(host, /3072 \* 16/);          // instances view
  assert.match(host, /16384 \* 8/);          // particles view
  assert.match(host, /160 \* 3/);            // lane view
});

test('material ids: shaders cover every MAT_* in core.blood', () => {
  const core = read('core.blood');
  const shaders = read('host/shaders.js');
  const mats = [...core.matchAll(/MAT_(\w+): f32 = ([\d.]+)/g)];
  assert.ok(mats.length >= 23);
  for (const [, name, id] of mats) {
    if (Number(id) === 0) continue; // plain = default branch
    assert.match(shaders, new RegExp(`mat == ${Number(id)}\\b`),
      `shader missing branch for MAT_${name} (${id})`);
  }
});

test('every career level/bonus id builds in Blood with bodies', async () => {
  const bytes = readFileSync(new URL('../dist/canon_blood.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  e.__wasm_call_ctors();
  const sp = e.blood_alloc(e.cb_state_size(), 16) >>> 0;
  const pp = e.blood_alloc(e.cb_packet_size(), 16) >>> 0;
  e.cb_init(sp);
  for (const lvl of [...LEVELS, ...BONUS]) {
    e.cb_tick(sp, pp, 1 / 60, 0, 0, 0, 11, 30, lvl.id, 0, 0);
    const h = new Float32Array(e.memory.buffer, pp, 32);
    assert.equal(Math.floor(h[25]), lvl.id, `level ${lvl.id} id echo`);
    assert.ok(h[23] > 0 && h[23] <= 768, `level ${lvl.id} bodies ${h[23]}`);
    assert.ok(h[11] <= 3072, `level ${lvl.id} instances ${h[11]}`);
    const counts = [17, 18, 19, 20, 21, 22].map((i) => h[i]);
    assert.ok(counts[0] <= 1536 && counts[1] <= 512 && counts[2] <= 512 &&
              counts[3] <= 256 && counts[4] <= 128 && counts[5] <= 128,
      `level ${lvl.id} region overflow ${counts}`);
  }
});

test('dist artifact complete and subpath-safe (relative imports)', () => {
  for (const f of ['index.html', 'host.js', 'career.js', 'shaders.js',
                   'geometry.js', 'audio.js', 'canon_blood.wasm']) {
    assert.ok(existsSync(new URL('../dist/' + f, import.meta.url)), `dist/${f}`);
  }
  const host = read('host/host.js');
  for (const m of host.matchAll(/from '([^']+)'/g)) {
    assert.ok(m[1].startsWith('./'), `non-relative import ${m[1]}`);
  }
  assert.match(read('host/index.html'), /src="host\.js"/);
});
