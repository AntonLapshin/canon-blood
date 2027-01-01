// Canon Blood host shell: loads the Blood Wasm core, forwards input,
// and executes instanced WebGL2 draws from the frame packet.
// All game decisions live in Blood (see ../main.blood, PLAN.md §4).

const canvas = document.getElementById('gl');
const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
if (!gl) document.body.innerHTML = '<p style="padding:2em">WebGL2 is required.</p>';

// ---------------------------------------------------------------- shaders
const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iScale;
layout(location=4) in vec4 iQuat;
layout(location=5) in vec4 iColor;
layout(location=6) in float iMat;
uniform mat4 uVP;
uniform mat4 uLightVP;
uniform float uTime;
out vec3 vNormal; out vec3 vWorld; out vec4 vColor; out vec3 vLocal;
out float vMat; out vec4 vShadowPos;
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 local = aPos * iScale;
  vec3 world = iPos + qrot(iQuat, local);
  if (iMat > 6.5 && iMat < 7.5) {
    // Water: gentle vertex waves (plane grid geometry)
    world.y += sin(world.x * 0.35 + uTime * 1.4) * 0.09
             + cos(world.z * 0.42 + uTime * 1.1) * 0.07
             + sin((world.x + world.z) * 0.16 + uTime * 0.7) * 0.06;
  }
  vWorld = world;
  vLocal = aPos;
  vMat = iMat;
  vNormal = normalize(qrot(iQuat, aNormal / max(iScale, vec3(0.001))));
  vColor = iColor;
  vShadowPos = uLightVP * vec4(world, 1.0);
  gl_Position = uVP * vec4(world, 1.0);
}`;
const MESH_FS = `#version 300 es
precision highp float;
in vec3 vNormal; in vec3 vWorld; in vec4 vColor; in vec3 vLocal;
in float vMat; in vec4 vShadowPos;
uniform vec3 uCam; uniform float uTime;
uniform sampler2D uShadowMap;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float shadowFactor() {
  vec3 proj = vShadowPos.xyz / vShadowPos.w * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float bias = 0.0012;
  float sum = 0.0;
  vec2 texel = vec2(1.0 / 1536.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    float depth = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;
    sum += (proj.z - bias > depth) ? 0.0 : 1.0;
  }
  return sum / 9.0;
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec3 base = vColor.rgb;
  float alpha = vColor.a;
  float rough = 0.85;
  float metalness = 0.0;
  vec3 n = normalize(vNormal);
  int mat = int(vMat + 0.5);
  if (mat == 1) {            // wood: grain stripes + plank seams
    float grain = sin((vLocal.x + vLocal.z) * 28.0 + noise(vWorld.xz * 3.0) * 4.0) * 0.5 + 0.5;
    base *= 0.88 + grain * 0.20;
    base *= 0.92 + noise(vWorld.xy * 6.0 + vWorld.z) * 0.16;
  } else if (mat == 2) {     // stone: cellular noise + speckle
    float c = noise(vWorld.xz * 2.4 + vWorld.y * 1.7);
    base *= 0.78 + c * 0.42;
    base *= 0.94 + hash(floor(vWorld.xz * 14.0) + floor(vWorld.yy * 14.0)) * 0.12;
  } else if (mat == 3) {     // metal
    rough = 0.32; metalness = 0.85;
    base *= 0.92 + noise(vWorld.xy * 9.0) * 0.16;
  } else if (mat == 4) {     // glass: fresnel sheen
    rough = 0.08;
    vec3 view0 = normalize(uCam - vWorld);
    float fres = pow(1.0 - abs(dot(n, view0)), 2.0);
    base = mix(base, vec3(1.0), fres * 0.75);
    alpha = clamp(alpha + fres * 0.55, 0.0, 0.92);
  } else if (mat == 5) {     // grass: layered speckle
    float g = noise(vWorld.xz * 5.0) * 0.6 + noise(vWorld.xz * 17.0) * 0.4;
    base *= 0.72 + g * 0.55;
    base = mix(base, base * vec3(1.15, 1.05, 0.55), smoothstep(0.65, 0.95, noise(vWorld.xz * 1.3)));
  } else if (mat == 6) {     // rock strata
    float strata = sin(vWorld.y * 3.2 + noise(vWorld.xz * 1.8) * 3.0) * 0.5 + 0.5;
    base *= 0.74 + strata * 0.34 + noise(vWorld.xz * 4.0) * 0.18;
  } else if (mat == 7) {     // water: moving normal perturbation
    rough = 0.12;
    float w1 = sin(vWorld.x * 0.9 + uTime * 1.6) + sin(vWorld.z * 1.15 - uTime * 1.25);
    float w2 = cos(vWorld.x * 0.55 - uTime * 0.9) + cos(vWorld.z * 0.75 + uTime * 1.05);
    n = normalize(vec3(w1 * 0.055, 1.0, w2 * 0.055));
    float sparkle = smoothstep(0.92, 1.0, noise(vWorld.xz * 3.2 + uTime * 0.7));
    base += sparkle * 0.35;
    vec3 wview = normalize(uCam - vWorld);
    float wfres = pow(1.0 - max(dot(n, wview), 0.0), 3.0);
    base = mix(base, vec3(0.55, 0.72, 0.88), wfres * 0.65);
  } else if (mat == 8) {     // leaves
    float l = noise(vWorld.xz * 7.0 + vWorld.y * 5.0);
    base *= 0.70 + l * 0.60;
  } else if (mat == 9) {     // TNT barrel: bands + warning stripe
    rough = 0.55;
    float band = smoothstep(0.06, 0.02, abs(abs(vLocal.y) - 0.32));
    float stripe = smoothstep(0.05, 0.02, abs(vLocal.y));
    base = mix(base, vec3(0.16, 0.15, 0.16), band * 0.85);
    base = mix(base, vec3(0.98, 0.80, 0.25), stripe * 0.9);
    base *= 0.9 + noise(vWorld.xy * 8.0) * 0.2;
  } else if (mat == 10) {    // gold
    rough = 0.22; metalness = 0.9;
  } else if (mat == 11) {    // stucco over concrete block: seams + speckle
    float seamY = smoothstep(0.035, 0.0, abs(fract(vWorld.y / 0.42) - 0.5) * 0.42 - 0.175);
    float seamX = smoothstep(0.03, 0.0, abs(fract((vWorld.x + vWorld.z + floor(vWorld.y / 0.42) * 0.5)) - 0.5) - 0.46);
    base *= 1.0 - max(seamY, seamX) * 0.16;
    base *= 0.94 + noise(vWorld.xy * 22.0 + vWorld.z * 17.0) * 0.11;
  } else if (mat == 12) {    // concrete roof tile: barrel-tile ridges
    float ridge = sin(vLocal.z * 44.0) * 0.5 + 0.5;
    base *= 0.78 + ridge * 0.34;
    base *= 0.92 + noise(vWorld.xz * 9.0) * 0.16;
    rough = 0.7;
  } else if (mat == 13) {    // concrete slab/driveway: joints + stains
    float joint = smoothstep(0.04, 0.0, abs(fract(vWorld.x / 2.4) - 0.5) * 2.4 - 1.14);
    float joint2 = smoothstep(0.04, 0.0, abs(fract(vWorld.z / 2.4) - 0.5) * 2.4 - 1.14);
    base *= 1.0 - max(joint, joint2) * 0.22;
    base *= 0.90 + noise(vWorld.xz * 3.0) * 0.18;
  } else if (mat == 14) {    // fabric
    base *= 0.92 + noise(vWorld.xy * 30.0 + vWorld.z * 24.0) * 0.14;
    rough = 0.95;
  } else if (mat == 15) {    // palm fronds
    float rib = sin((vLocal.x + vLocal.y) * 30.0) * 0.5 + 0.5;
    base *= 0.78 + rib * 0.4;
  }
  vec3 sun = normalize(vec3(-0.45, 0.85, 0.35));
  float diff = max(dot(n, sun), 0.0);
  vec3 view = normalize(uCam - vWorld);
  vec3 hv = normalize(sun + view);
  float specPow = mix(90.0, 10.0, rough);
  float spec = pow(max(dot(n, hv), 0.0), specPow) * mix(0.06, 0.85, 1.0 - rough);
  vec3 specCol = mix(vec3(1.0), base, metalness);
  float hemi = 0.34 + 0.30 * (n.y * 0.5 + 0.5);
  float shadow = (mat == 7) ? 1.0 : shadowFactor();
  // subtle per-piece colour variation (tiles/blocks not uniform)
  float pieceVar = 0.94 + hash(floor(vWorld.xz * 1.4) + floor(vWorld.yy * 1.4)) * 0.12;
  base *= pieceVar;
  vec3 col = base * (hemi + diff * 1.05 * shadow) + specCol * spec * shadow;
  // fake ambient occlusion near the ground / slab
  col *= 0.82 + 0.18 * smoothstep(0.0, 1.6, vWorld.y);
  // Warm bounce from below (sand/grass) + cool sky ambient
  col += base * vec3(0.10, 0.08, 0.04) * clamp(-n.y, 0.0, 1.0);
  float dist = length(uCam - vWorld);
  float fog = smoothstep(60.0, 190.0, dist);
  col = mix(col, vec3(0.62, 0.76, 0.90), fog * 0.8);
  outColor = vec4(aces(col * 1.12), alpha);
}`;
const DEPTH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iScale;
layout(location=4) in vec4 iQuat;
layout(location=6) in float iMat;
uniform mat4 uLightVP;
out float vMat;
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vMat = iMat;
  vec3 world = iPos + qrot(iQuat, aPos * iScale);
  gl_Position = uLightVP * vec4(world, 1.0);
}`;
const DEPTH_FS = `#version 300 es
precision highp float; in float vMat; out vec4 outColor;
void main() {
  int mat = int(vMat + 0.5);
  if (mat == 4 || mat == 7) discard;   // glass + water cast no shadow
  outColor = vec4(gl_FragCoord.z, 0.0, 0.0, 1.0);
}`;
const SKY_VS = `#version 300 es
layout(location=0) in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.999, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 outColor; uniform float uTime;
void main() {
  vec3 top = vec3(0.30, 0.55, 0.85);
  vec3 mid = vec3(0.62, 0.78, 0.92);
  vec3 low = vec3(0.98, 0.88, 0.72);
  vec3 col = vUv.y > 0.55 ? mix(mid, top, smoothstep(0.55, 1.0, vUv.y))
                           : mix(low, mid, smoothstep(0.18, 0.55, vUv.y));
  // soft drifting cloud bands
  float cl = sin(vUv.x * 9.0 + uTime * 0.02 + sin(vUv.y * 14.0) * 1.6)
           * sin(vUv.y * 22.0 - uTime * 0.013);
  col += vec3(0.10) * smoothstep(0.35, 0.95, cl) * smoothstep(0.35, 0.75, vUv.y);
  vec2 sunPos = vec2(0.72, 0.78);
  float d = length((vUv - sunPos) * vec2(1.6, 1.0));
  col += vec3(1.0, 0.85, 0.55) * (smoothstep(0.16, 0.0, d) * 0.55 + smoothstep(0.045, 0.0, d) * 0.9);
  outColor = vec4(col, 1.0);
}`;
const POINTS_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aSize;
layout(location=2) in vec4 aColor;
uniform mat4 uVP; uniform float uPixelRatio;
out vec4 vColor;
void main() {
  vec4 clip = uVP * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * uPixelRatio * 320.0 / max(clip.w, 0.1), 1.0, 220.0);
  vColor = aColor;
}`;
const POINTS_FS = `#version 300 es
precision highp float; in vec4 vColor; out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.08, length(d)) * vColor.a;
  if (a < 0.004) discard;
  outColor = vec4(vColor.rgb, a);
}`;
const LANE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aIndex;
uniform mat4 uVP; uniform float uPixelRatio; uniform float uCount;
out float vFade;
void main() {
  vec4 clip = uVP * vec4(aPos, 1.0);
  gl_Position = clip;
  float f = aIndex / max(uCount, 1.0);
  vFade = 1.0 - f * 0.65;
  gl_PointSize = clamp((30.0 - f * 16.0) * uPixelRatio * 16.0 / max(clip.w, 0.1), 2.0, 48.0);
}`;
const LANE_FS = `#version 300 es
precision highp float; in float vFade; out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.12, length(d)) * 0.75 * vFade;
  if (a < 0.004) discard;
  outColor = vec4(mix(vec3(1.0, 0.45, 0.1), vec3(1.0, 0.78, 0.3), vFade), a);
}`;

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

// ---------------------------------------------------------------- geometry
function boxGeometry() {
  const faces = [
    [[0, 0, 1], [-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]],
    [[0, 0, -1], [.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]],
    [[1, 0, 0], [.5, -.5, .5], [.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5]],
    [[-1, 0, 0], [-.5, -.5, -.5], [-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5]],
    [[0, 1, 0], [-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5], [-.5, .5, -.5]],
    [[0, -1, 0], [-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5]],
  ];
  const pos = [], nor = [], idx = [];
  faces.forEach(([n, a, b, c, d], f) => {
    pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) nor.push(...n);
    const o = f * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return { pos, nor, idx };
}
function sphereGeometry(seg = 20, rings = 14) {
  const pos = [], nor = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * Math.PI;
    for (let s = 0; s <= seg; s++) {
      const th = (s / seg) * Math.PI * 2;
      const x = Math.sin(phi) * Math.cos(th) * 0.5, y = Math.cos(phi) * 0.5, z = Math.sin(phi) * Math.sin(th) * 0.5;
      pos.push(x, y, z); nor.push(x * 2, y * 2, z * 2);
    }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
    const a = r * (seg + 1) + s, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos, nor, idx };
}
function cylinderGeometry(seg = 22, cone = false) {
  const pos = [], nor = [], idx = [];
  const topR = cone ? 0.0 : 0.5;
  for (let s = 0; s <= seg; s++) {
    const th = (s / seg) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
    pos.push(c * 0.5, -0.5, sn * 0.5); nor.push(c, cone ? 0.45 : 0, sn);
    pos.push(c * topR, 0.5, sn * topR); nor.push(c, cone ? 0.45 : 0, sn);
  }
  for (let s = 0; s < seg; s++) { const a = s * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  // caps
  const capStart = pos.length / 3;
  pos.push(0, 0.5, 0); nor.push(0, 1, 0);
  pos.push(0, -0.5, 0); nor.push(0, -1, 0);
  for (let s = 0; s < seg; s++) {
    const th = (s / seg) * Math.PI * 2, th2 = ((s + 1) / seg) * Math.PI * 2;
    if (!cone) {
      let o = pos.length / 3;
      pos.push(Math.cos(th) * .5, .5, Math.sin(th) * .5, Math.cos(th2) * .5, .5, Math.sin(th2) * .5);
      nor.push(0, 1, 0, 0, 1, 0); idx.push(capStart, o + 1, o);
    }
    let o = pos.length / 3;
    pos.push(Math.cos(th) * .5, -.5, Math.sin(th) * .5, Math.cos(th2) * .5, -.5, Math.sin(th2) * .5);
    nor.push(0, -1, 0, 0, -1, 0); idx.push(capStart + 1, o, o + 1);
  }
  return { pos, nor, idx };
}
function makeMesh(geo) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const pb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.pos), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const nb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, nb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.nor), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(geo.idx), gl.STATIC_DRAW);
  return { vao, count: geo.idx.length };
}
function planeGeometry(seg = 72) {
  const pos = [], nor = [], idx = [];
  for (let r = 0; r <= seg; r++) for (let c = 0; c <= seg; c++) {
    pos.push(c / seg - 0.5, 0, r / seg - 0.5); nor.push(0, 1, 0);
  }
  for (let r = 0; r < seg; r++) for (let c = 0; c < seg; c++) {
    const a = r * (seg + 1) + c, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos, nor, idx };
}
function ringGeometry(seg = 56) {
  const pos = [], nor = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
    pos.push(c * 0.42, 0, sn * 0.42); nor.push(0, 1, 0);
    pos.push(c * 0.5, 0, sn * 0.5); nor.push(0, 1, 0);
  }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  return { pos, nor, idx };
}
const meshes = [makeMesh(boxGeometry()), makeMesh(sphereGeometry()),
                makeMesh(cylinderGeometry(22, false)), makeMesh(cylinderGeometry(18, true)),
                makeMesh(planeGeometry()), makeMesh(ringGeometry())];

// Shadow map (single directional light, PCF in the mesh shader)
const SHADOW_SIZE = 1536;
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
gl.bufferData(gl.ARRAY_BUFFER, 3072 * 16 * 4, gl.DYNAMIC_DRAW);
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

// ---------------------------------------------------------------- input/UI
const $ = (id) => document.getElementById(id);
const aim = { az: 0, el: 13, power: 30 };
let fireQueued = 0, restartQueued = 0;
function syncSliders() {
  $('az').value = aim.az; $('el').value = aim.el; $('power').value = aim.power;
  $('az-out').textContent = `${aim.az.toFixed(0)}°`;
  $('el-out').textContent = `${aim.el.toFixed(0)}°`;
  $('power-out').textContent = `${aim.power.toFixed(0)}`;
}
for (const key of ['az', 'el', 'power']) {
  $(key).addEventListener('input', (e) => { aim[key] = parseFloat(e.target.value); syncSliders(); });
}
$('fire-btn').addEventListener('click', () => { fireQueued = 1; });
$('again-btn').addEventListener('click', () => { restartQueued = 1; $('banner').classList.remove('show'); });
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
  aim.power = Math.max(14, Math.min(44, aim.power - Math.sign(e.deltaY) * 0.8));
  syncSliders();
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') { fireQueued = 1; e.preventDefault(); }
  if (e.code === 'KeyR') restartQueued = 1;
  if (e.code === 'ArrowLeft') aim.az = Math.max(-30, aim.az - 1);
  if (e.code === 'ArrowRight') aim.az = Math.min(30, aim.az + 1);
  if (e.code === 'ArrowUp') aim.el = Math.min(55, aim.el + 1);
  if (e.code === 'ArrowDown') aim.el = Math.max(4, aim.el - 1);
  syncSliders();
});
syncSliders();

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

  let last = performance.now(), fpsEma = 60, frame = 0, bannerShown = false;
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (dt > 0) fpsEma = fpsEma * 0.95 + (1 / dt) * 0.05;
    resize();
    e.cb_tick(statePtr, packetPtr, dt, fireQueued, restartQueued, aim.az, aim.el, aim.power);
    fireQueued = 0; restartQueued = 0;
    const mem = e.memory.buffer;
    const header = new Float32Array(mem, packetPtr, 32);
    const instances = new Float32Array(mem, packetPtr + 128, 3072 * 16);
    const particles = new Float32Array(mem, packetPtr + 128 + 49152 * 4, 16384 * 8);
    const lane = new Float32Array(mem, packetPtr + 128 + 49152 * 4 + 131072 * 4, 160 * 3);
    const cam = [header[0], header[1], header[2]];
    const target = [header[3], header[4], header[5]];
    const aspect = canvas.width / Math.max(canvas.height, 1);
    const fov = aspect < 1 ? header[6] + 12 : header[6];
    const vp = multiply(perspective(fov, aspect, 0.1, 320), lookAt(cam, target));

    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(skyProg);
    gl.uniform1f(gl.getUniformLocation(skyProg, 'uTime'), header[7]);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Shadow pass
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances);
    const counts = [header[17], header[18], header[19], header[20], header[21], header[22]];
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depthProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(depthProg, 'uLightVP'), false, lightVP);
    for (let kind = 0; kind < 4; kind++) {
      if (counts[kind] <= 0) continue;
      gl.bindVertexArray(meshes[kind].vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      const base = kind * 512 * 16 * 4, stride = 16 * 4;
      for (const [loc, size, off] of [[2, 3, 0], [3, 3, 12], [4, 4, 24], [6, 1, 60]]) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, base + off);
        gl.vertexAttribDivisor(loc, 1);
      }
      gl.drawElementsInstanced(gl.TRIANGLES, meshes[kind].count, gl.UNSIGNED_INT, 0, counts[kind]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    resize();

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(meshProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(meshProg, 'uVP'), false, vp);
    gl.uniformMatrix4fv(gl.getUniformLocation(meshProg, 'uLightVP'), false, lightVP);
    gl.uniform3fv(gl.getUniformLocation(meshProg, 'uCam'), cam);
    gl.uniform1f(gl.getUniformLocation(meshProg, 'uTime'), header[7]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.uniform1i(gl.getUniformLocation(meshProg, 'uShadowMap'), 0);
    for (let kind = 0; kind < 6; kind++) {
      if (counts[kind] <= 0) continue;
      gl.bindVertexArray(meshes[kind].vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      const base = kind * 512 * 16 * 4, stride = 16 * 4;
      const attribs = [[2, 3, 0], [3, 3, 12], [4, 4, 24], [5, 4, 40], [6, 1, 60]];
      for (const [loc, size, off] of attribs) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, base + off);
        gl.vertexAttribDivisor(loc, 1);
      }
      if (kind === 5) { gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); }
      gl.drawElementsInstanced(gl.TRIANGLES, meshes[kind].count, gl.UNSIGNED_INT, 0, counts[kind]);
      if (kind === 5) { gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
    }
    gl.bindVertexArray(null);

    // Particles
    const pcount = Math.floor(header[12]);
    if (pcount > 0) {
      gl.depthMask(false);
      gl.useProgram(pointsProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(pointsProg, 'uVP'), false, vp);
      gl.uniform1f(gl.getUniformLocation(pointsProg, 'uPixelRatio'), pixelRatio);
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
      gl.uniformMatrix4fv(gl.getUniformLocation(laneProg, 'uVP'), false, vp);
      gl.uniform1f(gl.getUniformLocation(laneProg, 'uPixelRatio'), pixelRatio);
      gl.uniform1f(gl.getUniformLocation(laneProg, 'uCount'), laneCount);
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

    // HUD
    $('shots').textContent = '∞';
    const destroyedPct = header[23] > 0 ? Math.floor(header[24] / header[23] * 100) : 0;
    $('remaining').textContent = destroyedPct + '%';
    $('score').textContent = Math.floor(header[9]);
    $('fire-btn').disabled = header[8] <= 0 || header[14] > 0;
    if ((header[14] > 0 || header[15] > 0) && !bannerShown) {
      bannerShown = true;
      $('banner-title').textContent = header[14] > 0 ? 'Demolished! 🎉' : 'Out of shots';
      $('banner-text').textContent = header[14] > 0
        ? `${destroyedPct}% of the house destroyed with ${Math.floor(header[8])} shots to spare · score ${Math.floor(header[9])}`
        : `${destroyedPct}% destroyed (need 50%) · score ${Math.floor(header[9])}`;
      $('banner').classList.add('show');
    }
    if (header[14] <= 0 && header[15] <= 0) bannerShown = false;
    if ((frame++ & 31) === 0) {
      $('fps').textContent = `${fpsEma.toFixed(0)} fps · ${Math.floor(header[11])} instances · ${pcount} particles`;
      // Adaptive resolution
      if (fpsEma < 55 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); resize(); }
      else if (fpsEma > 59 && pixelRatio < Math.min(window.devicePixelRatio || 1, 1.25)) { pixelRatio += 0.25; resize(); }
    }
  }
  requestAnimationFrame(tick);
}
start().catch((err) => {
  document.body.insertAdjacentHTML('beforeend',
    `<div style="position:fixed;inset:auto 20px 20px 20px;z-index:9;background:#7a1f1f;color:#fff;padding:16px 20px;border-radius:14px;font-family:system-ui">Failed to start Canon Blood: ${err.message}</div>`);
  console.error(err);
});
