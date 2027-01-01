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
uniform mat4 uVP;
out vec3 vNormal; out vec3 vWorld; out vec4 vColor;
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 local = aPos * iScale;
  vec3 world = iPos + qrot(iQuat, local);
  vWorld = world;
  vNormal = normalize(qrot(iQuat, aNormal / max(iScale, vec3(0.001))));
  vColor = iColor;
  gl_Position = uVP * vec4(world, 1.0);
}`;
const MESH_FS = `#version 300 es
precision highp float;
in vec3 vNormal; in vec3 vWorld; in vec4 vColor;
uniform vec3 uCam; uniform float uTime;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 sun = normalize(vec3(-0.45, 0.85, 0.35));
  float diff = max(dot(n, sun), 0.0);
  vec3 view = normalize(uCam - vWorld);
  vec3 hv = normalize(sun + view);
  float spec = pow(max(dot(n, hv), 0.0), 42.0) * 0.28;
  float hemi = 0.38 + 0.30 * (n.y * 0.5 + 0.5);
  vec3 col = vColor.rgb * (hemi + diff * 0.95) + spec;
  // subtle procedural variation so flat colours read as materials
  float grain = fract(sin(dot(floor(vWorld.xz * 3.0) + floor(vWorld.yy * 3.0), vec2(12.9898, 78.233))) * 43758.5453);
  col *= 0.96 + grain * 0.07;
  float dist = length(uCam - vWorld);
  float fog = smoothstep(55.0, 150.0, dist);
  col = mix(col, vec3(0.62, 0.76, 0.90), fog * 0.75);
  outColor = vec4(col, vColor.a);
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
const meshes = [makeMesh(boxGeometry()), makeMesh(sphereGeometry()),
                makeMesh(cylinderGeometry(22, false)), makeMesh(cylinderGeometry(18, true))];

// Instance buffer: 4 regions x 128 instances x 16 floats (see main.blood)
const instanceBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
gl.bufferData(gl.ARRAY_BUFFER, 512 * 16 * 4, gl.DYNAMIC_DRAW);
const particleBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer);
gl.bufferData(gl.ARRAY_BUFFER, 4096 * 8 * 4, gl.DYNAMIC_DRAW);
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
const aim = { az: 0, el: 16, power: 24 };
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
  aim.power = Math.max(14, Math.min(36, aim.power - Math.sign(e.deltaY) * 0.8));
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
let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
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
    const instances = new Float32Array(mem, packetPtr + 128, 512 * 16);
    const particles = new Float32Array(mem, packetPtr + 128 + 8192 * 4, 4096 * 8);
    const lane = new Float32Array(mem, packetPtr + 128 + 8192 * 4 + 32768 * 4, 160 * 3);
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

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(meshProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(meshProg, 'uVP'), false, vp);
    gl.uniform3fv(gl.getUniformLocation(meshProg, 'uCam'), cam);
    gl.uniform1f(gl.getUniformLocation(meshProg, 'uTime'), header[7]);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances);
    const counts = [header[17], header[18], header[19], header[20]];
    for (let kind = 0; kind < 4; kind++) {
      if (counts[kind] <= 0) continue;
      gl.bindVertexArray(meshes[kind].vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      const base = kind * 128 * 16 * 4, stride = 16 * 4;
      const attribs = [[2, 3, 0], [3, 3, 12], [4, 4, 24], [5, 4, 40]];
      for (const [loc, size, off] of attribs) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, base + off);
        gl.vertexAttribDivisor(loc, 1);
      }
      gl.drawElementsInstanced(gl.TRIANGLES, meshes[kind].count, gl.UNSIGNED_INT, 0, counts[kind]);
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
    $('shots').textContent = Math.floor(header[8]);
    $('remaining').textContent = Math.floor(header[10]);
    $('score').textContent = Math.floor(header[9]);
    $('fire-btn').disabled = header[8] <= 0 || header[14] > 0;
    if ((header[14] > 0 || header[15] > 0) && !bannerShown) {
      bannerShown = true;
      $('banner-title').textContent = header[14] > 0 ? 'Victory! 🎉' : 'Out of shots';
      $('banner-text').textContent = header[14] > 0
        ? `Table cleared with ${Math.floor(header[8])} shots to spare · score ${Math.floor(header[9])}`
        : `${Math.floor(header[10])} still on the table · score ${Math.floor(header[9])}`;
      $('banner').classList.add('show');
    }
    if (header[14] <= 0 && header[15] <= 0) bannerShown = false;
    if ((frame++ & 31) === 0) {
      $('fps').textContent = `${fpsEma.toFixed(0)} fps · ${Math.floor(header[11])} instances · ${pcount} particles`;
      // Adaptive resolution
      if (fpsEma < 50 && pixelRatio > 1.0) pixelRatio = Math.max(1.0, pixelRatio - 0.25);
      else if (fpsEma > 58 && pixelRatio < Math.min(window.devicePixelRatio || 1, 1.75)) pixelRatio += 0.25;
    }
  }
  requestAnimationFrame(tick);
}
start().catch((err) => {
  document.body.insertAdjacentHTML('beforeend',
    `<div style="position:fixed;inset:auto 20px 20px 20px;z-index:9;background:#7a1f1f;color:#fff;padding:16px 20px;border-radius:14px;font-family:system-ui">Failed to start Canon Blood: ${err.message}</div>`);
  console.error(err);
});
