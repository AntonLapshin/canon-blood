// ABI / cross-side consistency tests: packet layout and instance
// regions are hard-coded in Blood and host; level ids in career.js
// must exist in Blood; imported-model order must match across
// core.blood / converter manifest / host/models.js. These tests
// parse both sides so drift fails loudly instead of rendering
// garbage. Run after ./tools/build.sh: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { LEVELS, BONUS } from '../host/career.js';
import { MODELS } from '../host/models.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const numList = (src, re) => src.match(re)[1].split(',').map((v) => Number(v.trim()));

test('instance regions match Blood packet generation and host', () => {
  const packet = read('packet.blood');
  const host = read('host/host.js');
  const caps = numList(packet, /let caps: \[u64; 36\] = \[([^\]]+)\]/);
  const bases = numList(packet, /let bases: \[u64; 36\] = \[([^\]]+)\]/);
  const hostBases = numList(host, /REGION_BASE = \[([^\]]+)\]/);
  assert.equal(caps.length, 36);
  assert.deepEqual(hostBases, bases);
  let acc = 0;
  caps.forEach((cap, k) => { assert.equal(bases[k], acc, `base ${k}`); acc += cap; });
  assert.ok(acc <= 4096, `region total ${acc}`);
  assert.match(read('core.blood'), /MAX_INSTANCES: u64 = 4096/);
});

test('packet/state sizes in Blood match host typed-array layout', () => {
  const core = read('core.blood');
  const host = read('host/host.js');
  assert.match(core, /cb_state_size\(\) -> u32 \{\s*1195328/);
  assert.match(core, /cb_packet_size\(\) -> u32 \{\s*788672/);
  assert.match(host, /4096 \* 16/);          // instances view
  assert.match(host, /16384 \* 8/);         // particles view
  assert.match(host, /160 \* 3/);           // lane view
  assert.match(host, /packetPtr \+ 320/);   // 80-float header
});

test('material ids: shaders cover every MAT_* in core.blood', () => {
  const core = read('core.blood');
  const shaders = read('host/shaders.js');
  const mats = [...core.matchAll(/MAT_(\w+): f32 = ([\d.]+)/g)];
  assert.ok(mats.length >= 25);
  for (const [, name, id] of mats) {
    if (Number(id) === 0) continue; // plain = default branch
    assert.match(shaders, new RegExp(`mat == ${Number(id)}\\b`),
      `shader missing branch for MAT_${name} (${id})`);
  }
});

test('imported model order matches core.blood, converter, models.js', () => {
  const core = read('core.blood');
  const kinds = [...core.matchAll(/MESH_MODEL_(\w+): f32 = ([\d.]+)/g)]
    .map(([, name, id]) => [name.toLowerCase(), Number(id)]);
  assert.equal(kinds.length, 30);
  kinds.forEach(([name, id], i) => {
    assert.equal(id, 6 + i, `MESH_MODEL_${name} id`);
    assert.equal(MODELS[i].name, name, `models.js[${i}]`);
    assert.ok(MODELS[i].tris > 0 && MODELS[i].pos.length > 100);
  });
  const converter = read('tools/convert-models.mjs');
  for (const [name] of kinds) {
    assert.match(converter, new RegExp(`\\['${name}',`), `converter manifest ${name}`);
  }
  // Provenance: every model named in ASSETS.md, CC0 stated.
  const assets = read('ASSETS.md');
  assert.match(assets, /CC0/);
  for (const [name] of kinds) assert.ok(assets.includes(name), `ASSETS.md ${name}`);
});

async function loadCore() {
  const bytes = readFileSync(new URL('../dist/canon_blood.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  e.__wasm_call_ctors();
  const sp = e.blood_alloc(e.cb_state_size(), 16) >>> 0;
  const pp = e.blood_alloc(e.cb_packet_size(), 16) >>> 0;
  e.cb_init(sp);
  return { e, sp, pp };
}

test('every career level/bonus id builds in Blood with bodies', async () => {
  const { e, sp, pp } = await loadCore();
  const packet = read('packet.blood');
  const caps = numList(packet, /let caps: \[u64; 36\] = \[([^\]]+)\]/);
  for (const lvl of [...LEVELS, ...BONUS]) {
    e.cb_tick(sp, pp, 1 / 60, 0, 0, 0, 11, 30, lvl.id, 0, 0);
    const h = new Float32Array(e.memory.buffer, pp, 80);
    assert.equal(Math.floor(h[25]), lvl.id, `level ${lvl.id} id echo`);
    assert.ok(h[23] > 0 && h[23] <= 768, `level ${lvl.id} bodies ${h[23]}`);
    assert.ok(h[11] <= 4096, `level ${lvl.id} instances ${h[11]}`);
    for (let k = 0; k < 36; k++) {
      assert.ok(h[32 + k] <= caps[k], `level ${lvl.id} kind ${k} overflow ${h[32 + k]}>${caps[k]}`);
    }
  }
});

test('scenery audit: no ground objects outside the island, all 41 levels (0018)', async () => {
  const { e, sp, pp } = await loadCore();
  const packet = read('packet.blood');
  const bases = numList(packet, /let bases: \[u64; 36\] = \[([^\]]+)\]/);
  let worst = 0;
  for (const lvl of [...LEVELS, ...BONUS]) {
    e.cb_tick(sp, pp, 1 / 60, 0, 0, 0, 11, 30, lvl.id, 0, 0);
    const h = new Float32Array(e.memory.buffer, pp, 80);
    const inst = new Float32Array(e.memory.buffer, pp + 320, 4096 * 16);
    for (let k = 0; k < 36; k++) {
      for (let i = 0; i < h[32 + k]; i++) {
        const o = (bases[k] + i) * 16;
        const [x, y, z, sx] = [inst[o], inst[o + 1], inst[o + 2], inst[o + 3]];
        // Exempt: boat (26, on water), clouds (27), sea/island
        // discs, distant horizon background (x>=30, 0019 layered
        // landforms/skyline with no physics), cannon pier.
        if (k === 26 || k === 27 || y >= 10 || Math.abs(sx) >= 20 || x >= 30) continue;
        if (x < -12.5 && Math.abs(z) < 2.6 && y < 3) continue;
        const q = (x / 15.5) ** 2 + (z / 10.75) ** 2;
        worst = Math.max(worst, q);
        assert.ok(q <= 1.0, `level ${lvl.id} kind ${k} at (${x.toFixed(1)},${z.toFixed(1)}) q=${q.toFixed(2)}`);
      }
    }
    const bodies = new Float32Array(e.memory.buffer, sp + 128, 768 * 36);
    for (let i = 0; i < h[23]; i++) {
      const o = i * 36;
      if (bodies[o + 16] <= 0) continue;
      const q = (bodies[o] / 15.5) ** 2 + (bodies[o + 2] / 10.75) ** 2;
      assert.ok(q <= 1.0, `level ${lvl.id} body ${i} q=${q.toFixed(2)}`);
    }
  }
  assert.ok(worst > 0.5, 'audit actually saw scenery');
});

test('dist artifact complete and subpath-safe (relative imports)', () => {
  for (const f of ['index.html', 'host.js', 'career.js', 'shaders.js',
                   'geometry.js', 'audio.js', 'models.js', 'canon_blood.wasm']) {
    assert.ok(existsSync(new URL('../dist/' + f, import.meta.url)), `dist/${f}`);
  }
  for (const src of ['host/host.js', 'host/geometry.js']) {
    for (const m of read(src).matchAll(/from '([^']+)'/g)) {
      assert.ok(m[1].startsWith('./'), `non-relative import ${m[1]} in ${src}`);
    }
  }
  assert.match(read('host/index.html'), /src="host\.js"/);
  assert.match(read('tools/build.sh'), /host\/models\.js/);
});

test('0019: round ball, solid lamps, horizon, no scenery lamps', async () => {
  // Smooth sphere geometry for the cannonball.
  const geom = read('host/geometry.js');
  const seg = Number(geom.match(/sphereGeometry\(seg = (\d+), rings = (\d+)\)/)[1]);
  const rings = Number(geom.match(/sphereGeometry\(seg = (\d+), rings = (\d+)\)/)[2]);
  assert.ok(seg >= 48 && rings >= 32, `sphere ${seg}x${rings}`);
  assert.ok(seg * rings * 2 >= 3000, 'sphere triangle count');
  const { e, sp, pp } = await loadCore();
  for (const lvl of [9, 20, 30]) {
    e.cb_tick(sp, pp, 1 / 60, 0, 0, 0, 11, 30, lvl, 0, 0);
    const h = new Float32Array(e.memory.buffer, pp, 80);
    const inst = new Float32Array(e.memory.buffer, pp + 320, 4096 * 16);
    let horizon = 0;
    for (let i = 0; i < 4096; i++) {
      if (inst[i * 16 + 15] === 26 && inst[i * 16] > 30) horizon++;
    }
    assert.ok(horizon > 15, `level ${lvl} horizon instances ${horizon}`);
    assert.equal(h[32 + 19], 0, `level ${lvl} scenery streetlamps`);
    assert.equal(h[32 + 28], 0, `level ${lvl} model cannonballs`);
    // Road lamp bodies present at x=-2.3 (4 lamps x 3 bodies).
    const bodies = new Float32Array(e.memory.buffer, sp + 128, 768 * 36);
    let road = 0;
    for (let i = 0; i < h[23]; i++) {
      const o = i * 36;
      if (bodies[o + 16] > 0 && bodies[o + 13] >= 17 && bodies[o + 13] <= 19
          && Math.abs(bodies[o + 28] + 2.3) < 0.01) road++;
    }
    assert.equal(road, 12, `level ${lvl} road lamp bodies`);
  }
});
