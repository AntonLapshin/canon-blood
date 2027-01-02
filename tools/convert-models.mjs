// Convert CC0 Kenney GLB models into compact instanced mesh data
// (host/models.js). Run manually when the model set changes; the
// generated file is committed so builds/Pages need no assets.
//
//   node tools/convert-models.mjs <assets-dir> [--report]
//
// <assets-dir> contains the extracted Kenney kit folders named in
// MANIFEST below (download zips from kenney.nl, unzip each into
// <assets-dir>/<kit-slug>/). Every kit is CC0; see ASSETS.md.
//
// Output geometry convention matches the procedural meshes: unit
// cube centred at origin (x/z/y in [-0.5, 0.5]), so an instance
// scale is the model's world size. Vertex colours are baked from
// material baseColorFactor and/or the kit colormap texture sampled
// at each vertex UV. Positions quantize to int16, normals/colours
// to int8, indices uint16; arrays ship base64 in models.js.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

// meshKind order here MUST match MESH_MODEL_* in core.blood and
// REGION_BASE order in host/host.js (ABI test checks names).
export const MANIFEST = [
  // [exportName, kit, file, cap]
  ['palm', 'pirate-kit', 'palm-detailed-straight.glb', 16],
  ['pine', 'nature-kit', 'tree_pineDefaultA.glb', 32],
  ['oak', 'nature-kit', 'tree_oak.glb', 32],
  ['grass', 'nature-kit', 'grass_leafs.glb', 256],
  ['bush', 'nature-kit', 'plant_bushDetailed.glb', 64],
  ['hedge', 'platformer-kit', 'hedge.glb', 32],
  ['flower', 'nature-kit', 'flower_redA.glb', 64],
  ['cactus', 'nature-kit', 'cactus_tall.glb', 32],
  ['rock', 'survival-kit', 'rock-a.glb', 64],
  ['barrel', 'platformer-kit', 'barrel.glb', 128],
  ['crate', 'platformer-kit', 'crate.glb', 64],
  ['container', 'city-kit-industrial', 'shipping-container-a.glb', 128],
  ['car', 'car-kit', 'sedan.glb', 8],
  ['streetlamp', 'city-kit-roads', 'light-curved.glb', 32],
  ['crane', 'factory-kit', 'crane.glb', 16],
  ['tank', 'city-kit-industrial', 'detail-tank-large.glb', 32],
  ['silo', 'factory-kit', 'hopper-round.glb', 32],
  ['signpost', 'survival-kit', 'signpost.glb', 32],
  ['fence', 'city-kit-suburban', 'fence.glb', 64],
  ['cone', 'factory-kit', 'cone.glb', 64],
  ['boat', 'pirate-kit', 'boat-row-small.glb', 8],
  ['cloud', 'nature-kit', 'rock_largeA.glb', 32], // white-tinted, flattened
  ['cannonball', 'pirate-kit', 'cannon-ball.glb', 160],
  ['planter', 'city-kit-suburban', 'planter.glb', 32],
  ['pathstones', 'city-kit-suburban', 'path-stones-long.glb', 32],
  ['log', 'nature-kit', 'log.glb', 32],
  ['stump', 'nature-kit', 'stump_round.glb', 32],
  ['watertower', 'city-kit-industrial', 'water-tower.glb', 8],
  ['mushroom', 'nature-kit', 'mushroom_red.glb', 32],
  ['sign', 'platformer-kit', 'sign.glb', 32],
];

// ---------------------------------------------------------------- PNG
// Minimal PNG decoder (8-bit, colour types 0/2/3/4/6, no interlace)
// — enough for Kenney colormaps, no dependencies.
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8, w = 0, h = 0, depth = 0, type = 0, palette = null, trns = null;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), kind = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (kind === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; type = data[9];
      if (depth !== 8 || data[12] !== 0) throw new Error(`unsupported PNG depth ${depth} interlace ${data[12]}`);
    } else if (kind === 'PLTE') palette = data;
    else if (kind === 'tRNS') trns = data;
    else if (kind === 'IDAT') idat.push(data);
    else if (kind === 'IEND') break;
    off += 12 + len;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels) throw new Error('unsupported PNG colour type ' + type);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      let v = row[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
  }
  return {
    w, h,
    sample(u, v) {
      const x = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
      const y = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
      const o = (y * w + x) * channels;
      if (type === 3) {
        const pi = out[o] * 3;
        return [palette[pi] / 255, palette[pi + 1] / 255, palette[pi + 2] / 255];
      }
      if (type === 0 || type === 4) return [out[o] / 255, out[o] / 255, out[o] / 255];
      return [out[o] / 255, out[o + 1] / 255, out[o + 2] / 255];
    },
  };
}

// ---------------------------------------------------------------- GLB
function parseGlb(path) {
  const b = readFileSync(path);
  if (b.toString('ascii', 0, 4) !== 'glTF') throw new Error(path + ': not GLB');
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
  let bin = null, off = 20 + jsonLen;
  while (off < b.length) {
    const len = b.readUInt32LE(off), kind = b.toString('ascii', off + 4, off + 8);
    if (kind === 'BIN\0') bin = b.subarray(off + 8, off + 8 + len);
    off += 8 + len;
  }
  const compSize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const typeCount = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  function accessor(i) {
    const a = json.accessors[i], view = json.bufferViews[a.bufferView];
    const n = typeCount[a.type], cs = compSize[a.componentType];
    const stride = view.byteStride || n * cs;
    const base = (view.byteOffset || 0) + (a.byteOffset || 0);
    const out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) {
      for (let c = 0; c < n; c++) {
        const o = base + k * stride + c * cs;
        let v;
        if (a.componentType === 5126) v = bin.readFloatLE(o);
        else if (a.componentType === 5123) v = bin.readUInt16LE(o);
        else if (a.componentType === 5125) v = bin.readUInt32LE(o);
        else if (a.componentType === 5121) v = bin[o];
        else if (a.componentType === 5122) v = bin.readInt16LE(o);
        else v = bin.readInt8(o);
        if (a.normalized) v /= a.componentType === 5121 ? 255 : 32767;
        out[k * n + c] = v;
      }
    }
    return out;
  }
  return { json, accessor, dir: dirname(path) };
}

const mul = (A, B) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += A[k * 4 + r] * B[c * 4 + k];
  return o;
};
function nodeMat(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale || [1, 1, 1];
  const [tx, ty, tz] = n.translation || [0, 0, 0];
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
             2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
             2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
             0, 0, 0, 1];
  return mul([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1],
             mul(R, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]));
}

function convert(path) {
  const { json, accessor, dir } = parseGlb(path);
  const textures = new Map();
  const texImage = (texIdx) => {
    if (!textures.has(texIdx)) {
      const img = json.images[json.textures[texIdx].source];
      if (!img.uri || img.uri.startsWith('data:')) throw new Error(path + ': embedded texture unsupported');
      textures.set(texIdx, decodePng(readFileSync(join(dir, decodeURIComponent(img.uri)))));
    }
    return textures.get(texIdx);
  };
  const verts = []; // [x,y,z,nx,ny,nz,r,g,b]
  const idx = [];
  const visit = (ni, M) => {
    const n = json.nodes[ni], W = mul(M, nodeMat(n));
    // Normal matrix = inverse-transpose of upper 3x3 (cofactor / det).
    const [a, b, c] = [W[0], W[4], W[8]], [d, e, f] = [W[1], W[5], W[9]], [g, h, i] = [W[2], W[6], W[10]];
    const cof = [e * i - f * h, f * g - d * i, d * h - e * g,
                 c * h - b * i, a * i - c * g, b * g - a * h,
                 b * f - c * e, c * d - a * f, a * e - b * d];
    if (n.mesh != null) {
      for (const prim of json.meshes[n.mesh].primitives) {
        if ((prim.mode ?? 4) !== 4) throw new Error(path + ': non-triangle primitive');
        const pos = accessor(prim.attributes.POSITION);
        const nor = prim.attributes.NORMAL != null ? accessor(prim.attributes.NORMAL) : null;
        const uv = prim.attributes.TEXCOORD_0 != null ? accessor(prim.attributes.TEXCOORD_0) : null;
        const mat = prim.material != null ? json.materials[prim.material] : null;
        const pbr = mat?.pbrMetallicRoughness || {};
        const baseCol = pbr.baseColorFactor || [1, 1, 1, 1];
        const tex = pbr.baseColorTexture ? texImage(pbr.baseColorTexture.index) : null;
        const start = verts.length;
        const count = pos.length / 3;
        for (let k = 0; k < count; k++) {
          const [px, py, pz] = [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
          const wx = W[0] * px + W[4] * py + W[8] * pz + W[12];
          const wy = W[1] * px + W[5] * py + W[9] * pz + W[13];
          const wz = W[2] * px + W[6] * py + W[10] * pz + W[14];
          let nx = 0, ny = 1, nz = 0;
          if (nor) {
            const [ox, oy, oz] = [nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]];
            nx = cof[0] * ox + cof[3] * oy + cof[6] * oz;
            ny = cof[1] * ox + cof[4] * oy + cof[7] * oz;
            nz = cof[2] * ox + cof[5] * oy + cof[8] * oz;
            const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
          }
          let [r, gg, bb] = [baseCol[0], baseCol[1], baseCol[2]];
          if (tex && uv) {
            const s = tex.sample(uv[k * 2], uv[k * 2 + 1]);
            // sRGB texel -> linear-ish, matching baseColorFactor space.
            r *= Math.pow(s[0], 2.2); gg *= Math.pow(s[1], 2.2); bb *= Math.pow(s[2], 2.2);
          }
          verts.push([wx, wy, wz, nx, ny, nz, r, gg, bb]);
        }
        if (prim.indices != null) {
          const ii = accessor(prim.indices);
          for (const v of ii) idx.push(start + v);
        } else {
          for (let k = 0; k < count; k++) idx.push(start + k);
        }
      }
    }
    for (const ch of n.children || []) visit(ch, W);
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const ni of json.scenes[json.scene || 0].nodes) visit(ni, I);

  // Normalize to unit cube centred at origin.
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const v of verts) for (let k = 0; k < 3; k++) {
    mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]);
  }
  const size = mx.map((v, k) => Math.max(v - mn[k], 1e-6));
  for (const v of verts) for (let k = 0; k < 3; k++) v[k] = (v[k] - mn[k]) / size[k] - 0.5;

  // Weld exact-duplicate vertices (position+normal+colour quantized).
  const q = (v, s) => Math.round(v * s);
  const seen = new Map(), remap = new Array(verts.length), welded = [];
  verts.forEach((v, i) => {
    const key = [q(v[0], 30000), q(v[1], 30000), q(v[2], 30000),
                 q(v[3], 120), q(v[4], 120), q(v[5], 120),
                 q(v[6], 240), q(v[7], 240), q(v[8], 240)].join(',');
    if (!seen.has(key)) { seen.set(key, welded.length); welded.push(v); }
    remap[i] = seen.get(key);
  });
  const widx = idx.map((i) => remap[i]);
  if (welded.length > 65535) throw new Error(path + ': too many vertices');

  const pos = new Int16Array(welded.length * 3);
  const nor = new Int8Array(welded.length * 3);
  const col = new Uint8Array(welded.length * 3);
  welded.forEach((v, i) => {
    for (let k = 0; k < 3; k++) {
      // v in [-.5,.5] -> int16 full range
      pos[i * 3 + k] = Math.max(-32767, Math.min(32767, Math.round(v[k] * 65534)));
      nor[i * 3 + k] = Math.max(-127, Math.min(127, Math.round(v[3 + k] * 127)));
      col[i * 3 + k] = Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(v[6 + k], 0), 1 / 2.2) * 255)));
    }
  });
  const b64 = (arr) => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength).toString('base64');
  return {
    tris: widx.length / 3, verts: welded.length, srcSize: size.map((v) => +v.toFixed(3)),
    pos: b64(pos), nor: b64(nor), col: b64(col), idx: b64(new Uint16Array(widx)),
  };
}

function findModel(assetsDir, kit, file) {
  // Extracted zips: <kit>/Models/GLB format/<file> (nature: GLTF).
  for (const sub of ['Models/GLB format', 'Models/GLTF format', 'Models', '']) {
    const p = join(assetsDir, kit, sub, file);
    if (existsSync(p)) return p;
  }
  throw new Error(`model not found: ${kit}/${file} under ${assetsDir}`);
}

const assetsDir = process.argv[2];
if (!assetsDir) {
  console.error('usage: node tools/convert-models.mjs <assets-dir> [--report]');
  process.exit(1);
}
const report = [];
const models = MANIFEST.map(([name, kit, file, cap]) => {
  const m = convert(findModel(assetsDir, kit, file));
  report.push({ name, kit, file, cap, tris: m.tris, verts: m.verts, srcSize: m.srcSize,
                bytes: m.pos.length + m.nor.length + m.col.length + m.idx.length });
  return { name, ...m };
});
if (process.argv.includes('--report')) {
  console.log(JSON.stringify(report, null, 1));
  console.error('total tris', report.reduce((a, r) => a + r.tris, 0),
                'b64 bytes', report.reduce((a, r) => a + r.bytes, 0));
}
const out = `// GENERATED by tools/convert-models.mjs — do not edit by hand.
// CC0 Kenney models (see ASSETS.md), baked vertex colours,
// quantized base64 geometry. Mesh order = MESH_MODEL_* in
// core.blood (kind 6 + index). Unit-cube centred geometry.
export const MODELS = [
${models.map((m) => `  { name: '${m.name}', tris: ${m.tris},\n    pos: '${m.pos}',\n    nor: '${m.nor}',\n    col: '${m.col}',\n    idx: '${m.idx}' },`).join('\n')}
];
`;
const dest = join(dirname(fileURLToPath(import.meta.url)), '..', 'host', 'models.js');
writeFileSync(dest, out);
console.error(`wrote ${dest}: ${out.length} bytes, ${models.length} models`);
