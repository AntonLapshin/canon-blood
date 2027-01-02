// Canon Blood shaders (0017 module split): all GLSL for mesh,
// depth/shadow, sky, particles and aiming lane. Material ids in
// MESH_FS must match MAT_* in core.blood.

// ---------------------------------------------------------------- shaders
export const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iScale;
layout(location=4) in vec4 iQuat;
layout(location=5) in vec4 iColor;
layout(location=6) in float iMat;
layout(location=7) in vec3 aColor;
uniform mat4 uVP;
uniform mat4 uLightVP;
uniform float uTime;
out vec3 vNormal; out vec3 vWorld; out vec4 vColor; out vec3 vLocal;
out vec3 vLocalM; out vec3 vScale; out vec4 vQuat; out vec3 vLocalNormal;
out vec3 vVertColor;
out vec2 vClip;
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
  vLocalM = local;            // position in the piece's own frame, metres
  vScale = iScale;
  vQuat = iQuat;
  vLocalNormal = aNormal;
  vMat = iMat;
  vNormal = normalize(qrot(iQuat, aNormal / max(iScale, vec3(0.001))));
  vColor = iColor;
  vVertColor = aColor;
  vShadowPos = uLightVP * vec4(world, 1.0);
  vec4 clip = uVP * vec4(world, 1.0);
  vClip = clip.xy / max(clip.w, 0.001);
  gl_Position = clip;
}`;
export const MESH_FS = `#version 300 es
precision highp float;
in vec3 vNormal; in vec3 vWorld; in vec4 vColor; in vec3 vLocal;
in vec3 vLocalM; in vec3 vScale; in vec4 vQuat; in vec3 vLocalNormal;
in vec3 vVertColor;
in vec2 vClip;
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
  vec2 texel = vec2(1.0 / 2048.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    float depth = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;
    sum += (proj.z - bias > depth) ? 0.0 : 1.0;
  }
  return sum / 9.0;
}
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec3 base = vColor.rgb;
  // Imported models (0018): baked vertex colours x instance tint.
  // Clouds ignore vertex colour (white rock geometry, soft alpha).
  if (int(vMat + 0.5) == 23) base = vColor.rgb * vVertColor;
  if (int(vMat + 0.5) == 24) base = vColor.rgb;
  float alpha = vColor.a;
  float rough = 0.85;
  float metalness = 0.0;
  vec3 n = normalize(vNormal);
  int mat = int(vMat + 0.5);
  vec3 lp = vLocalM;         // local position in metres
  if (mat == 1) {            // wood: grain in the piece's own frame
    float grain = sin((lp.x + lp.z) * 24.0 + noise(lp.xy * 3.0 + lp.z) * 4.0) * 0.5 + 0.5;
    base *= 0.88 + grain * 0.20;
    base *= 0.92 + noise(lp.xy * 6.0 + lp.z) * 0.16;
    // Crate plank gaps + frame battens (0017): horizontal planks in
    // the piece frame, darker batten near vertical edges.
    float plank = smoothstep(0.035, 0.0, abs(fract(lp.y / 0.30) - 0.5) * 0.30 - 0.115);
    float batten = smoothstep(0.10, 0.02, min((0.5 - abs(vLocal.x)) * vScale.x, (0.5 - abs(vLocal.z)) * vScale.z));
    base *= 1.0 - plank * 0.28;
    base *= 1.0 - batten * 0.16;
  } else if (mat == 2) {     // stone: cellular noise + speckle
    float c = noise(lp.xz * 2.4 + lp.y * 1.7);
    base *= 0.78 + c * 0.42;
    base *= 0.94 + hash(floor(lp.xz * 14.0) + floor(lp.yy * 14.0)) * 0.12;
  } else if (mat == 3) {     // metal
    rough = 0.32; metalness = 0.85;
    base *= 0.92 + noise(lp.xy * 9.0 + lp.z) * 0.16;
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
    float rib = smoothstep(0.05, 0.015, abs(abs(vLocal.y) - 0.16));
    float stripe = smoothstep(0.05, 0.02, abs(vLocal.y));
    base *= 1.0 - rib * 0.30;
    float seam = smoothstep(0.03, 0.0, abs(atan(vLocal.z, vLocal.x) - 1.2));
    base *= 1.0 - seam * 0.25;
    base = mix(base, vec3(0.16, 0.15, 0.16), band * 0.85);
    base = mix(base, vec3(0.98, 0.80, 0.25), stripe * 0.9);
    base *= 0.9 + noise(lp.xy * 8.0 + lp.z) * 0.2;
  } else if (mat == 10) {    // gold
    rough = 0.22; metalness = 0.9;
  } else if (mat == 11) {    // stucco block: mortar edges + speckle, local frame
    vec3 edgeDist = (vec3(0.5) - abs(vLocal)) * vScale;
    float seam = smoothstep(0.045, 0.0, min(edgeDist.x, min(edgeDist.y, edgeDist.z)));
    base *= 1.0 - seam * 0.20;
    base *= 0.94 + noise(lp.xy * 22.0 + lp.z * 17.0) * 0.11;
  } else if (mat == 12) {    // concrete roof tile: barrel ridges, local frame
    float ridge = sin(lp.z * 18.0) * 0.5 + 0.5;
    base *= 0.88 + ridge * 0.20;
    base *= 0.92 + noise(lp.xz * 9.0) * 0.16;
    rough = 0.7;
  } else if (mat == 13) {    // concrete slab/driveway: joints + stains
    float joint = smoothstep(0.04, 0.0, abs(fract(vWorld.x / 2.4) - 0.5) * 2.4 - 1.14);
    float joint2 = smoothstep(0.04, 0.0, abs(fract(vWorld.z / 2.4) - 0.5) * 2.4 - 1.14);
    base *= 1.0 - max(joint, joint2) * 0.22;
    base *= 0.90 + noise(vWorld.xz * 3.0) * 0.18;
  } else if (mat == 14) {    // fabric
    base *= 0.92 + noise(lp.xy * 30.0 + lp.z * 24.0) * 0.14;
    rough = 0.95;
  } else if (mat == 15) {    // palm fronds
    float rib = sin((lp.x + lp.y) * 18.0) * 0.5 + 0.5;
    base *= 0.78 + rib * 0.4;
  } else if (mat == 16) {    // garage door raised panel, local frame
    vec3 edgeDist = (vec3(0.5) - abs(vLocal)) * vScale;
    float inset = smoothstep(0.02, 0.09, min(edgeDist.y, edgeDist.z));
    base *= 0.82 + inset * 0.26;
    base *= 0.95 + noise(lp.zy * 18.0) * 0.09;
    rough = 0.6;
  } else if (mat == 17) {    // louvered shutter slats, local frame
    float slat = sin(lp.y * 85.0) * 0.5 + 0.5;
    base *= 0.62 + slat * 0.55;
    rough = 0.75;
  } else if (mat == 18) {    // paver driveway: running bond, world frame
    vec2 pp = vWorld.xz;
    float row = floor(pp.y / 0.42);
    pp.x += mod(row, 2.0) * 0.42;
    vec2 cell = vec2(fract(pp.x / 0.84), fract(pp.y / 0.42));
    float joint = smoothstep(0.06, 0.0, min(min(cell.x, 1.0 - cell.x) * 0.84, min(cell.y, 1.0 - cell.y) * 0.42));
    float tone = hash(vec2(floor(pp.x / 0.84), row));
    base *= (0.82 + tone * 0.30) * (1.0 - joint * 0.38);
    base *= 0.94 + noise(vWorld.xz * 24.0) * 0.10;
    rough = 0.9;
  } else if (mat == 19) {    // mulch bed
    base *= 0.72 + noise(vWorld.xz * 16.0) * 0.55;
    base *= 0.9 + hash(floor(vWorld.xz * 30.0)) * 0.2;
    rough = 1.0;
  } else if (mat == 20) {    // muntin-grid window glass, local frame
    rough = 0.08;
    vec3 view0 = normalize(uCam - vWorld);
    float fres = pow(1.0 - abs(dot(n, view0)), 2.0);
    base = mix(base, vec3(0.85, 0.92, 0.98), fres * 0.65);
    vec2 g = abs(fract(vec2(lp.z, lp.y) / 0.42) - 0.5);
    float muntin = smoothstep(0.46, 0.5, max(g.x, g.y));
    float frame = smoothstep(0.035, 0.0, min((0.5 - abs(vLocal.y)) * vScale.y, (0.5 - abs(vLocal.z)) * vScale.z));
    base = mix(base, vec3(0.95), max(muntin, frame) * 0.92);
    alpha = clamp(alpha + fres * 0.4 + max(muntin, frame) * 0.5, 0.0, 0.97);
  } else if (mat == 21) {    // painted entry door: panel grooves
    vec3 edgeDist = (vec3(0.5) - abs(vLocal)) * vScale;
    float groove = smoothstep(0.03, 0.0, abs(edgeDist.z - 0.14));
    base *= 1.0 - groove * 0.22;
    base *= 0.96 + noise(lp.zy * 14.0) * 0.07;
    rough = 0.5;
  } else if (mat == 22) {    // shipping container (0017): corrugation,
    rough = 0.5; metalness = 0.55;   // door frame, corner castings, rust
    float corr = sin(lp.x * 21.0) * 0.5 + 0.5;
    base *= 0.80 + corr * 0.34;
    vec3 ed = (vec3(0.5) - abs(vLocal)) * vScale;
    float frame = smoothstep(0.09, 0.02, min(ed.x, min(ed.y, ed.z)));
    base *= 1.0 - frame * 0.34;
    float rust = smoothstep(0.62, 0.95, noise(lp.xy * 4.0 + lp.z * 3.0));
    base = mix(base, vec3(0.42, 0.26, 0.16), rust * 0.45);
    base *= 0.94 + noise(lp.zy * 16.0) * 0.10;
  } else if (mat == 23) {    // imported CC0 model (0018)
    rough = 0.82;
  } else if (mat == 24) {    // cloud (0018): flat, unshadowed feel
    rough = 1.0;
  } else if (mat == 25) {    // iron cannonball (0019): smooth
    rough = 0.28; metalness = 0.85;   // sphere, brass equator band
    float band = smoothstep(0.10, 0.055, abs(vLocal.y));
    base = mix(base, vec3(0.72, 0.50, 0.20), band * 0.9);
    base *= 0.92 + noise(lp.xy * 26.0 + lp.z * 21.0) * 0.16;
    float scratch = smoothstep(0.75, 0.98, noise(lp.xz * 42.0 + lp.y * 30.0));
    base *= 1.0 - scratch * 0.18;
  } else if (mat == 26) {    // distant horizon silhouette (0019):
    rough = 1.0;              // pre-hazed colour, soft gradient
    base *= 0.86 + (vLocal.y + 0.5) * 0.26;
    base *= 0.96 + noise(vWorld.xz * 0.35 + vWorld.y * 0.8) * 0.08;
  }
  // Rounded-edge look for box pieces: bend the normal toward the edge
  // and darken the arris, so pieces catch a highlight like bevelled
  // geometry instead of razor-sharp CG boxes. Cheap, no geometry change.
  if (mat == 1 || mat == 3 || mat == 11 || mat == 12 || mat == 14 || mat == 0 || mat == 16 || mat == 17 || mat == 21 || mat == 22) {
    vec3 a = abs(vLocal) * 2.0;
    float hi = max(a.x, max(a.y, a.z));
    float lo = min(a.x, min(a.y, a.z));
    float mid = a.x + a.y + a.z - hi - lo;
    float edge = smoothstep(0.84, 1.0, mid) * step(max(vScale.x, max(vScale.y, vScale.z)), 4.0);
    if (edge > 0.001) {
      vec3 localN = normalize(vLocalNormal + sign(vLocal) * edge * 0.45 * (1.0 - abs(vLocalNormal)));
      n = normalize(qrot(vQuat, localN / max(vScale, vec3(0.001))));
      base *= 1.0 - edge * 0.10;
    }
  }
  vec3 sun = normalize(vec3(-0.45, 0.85, 0.35));
  float diff = max(dot(n, sun), 0.0);
  vec3 view = normalize(uCam - vWorld);
  vec3 hv = normalize(sun + view);
  float specPow = mix(90.0, 10.0, rough);
  float spec = pow(max(dot(n, hv), 0.0), specPow) * mix(0.06, 0.85, 1.0 - rough);
  vec3 specCol = mix(vec3(1.0), base, metalness);
  // Hemisphere light: cool sky from above, warm ground bounce below.
  // (Per-piece colour variation is baked in Blood by body index now.)
  vec3 hemiCol = mix(vec3(0.40, 0.33, 0.23), vec3(0.46, 0.59, 0.80), n.y * 0.5 + 0.5);
  float shadow = (mat == 7 || mat == 24 || mat == 26) ? 1.0 : shadowFactor();
  vec3 col = base * (hemiCol * 0.92 + vec3(1.06, 0.96, 0.82) * diff * 1.05 * shadow)
           + specCol * spec * shadow;
  // fake ambient occlusion near the ground / slab
  if (mat != 26) col *= 0.82 + 0.18 * smoothstep(0.0, 1.6, vWorld.y);
  // Warm bounce from below (sand/grass) + cool sky ambient
  col += base * vec3(0.10, 0.08, 0.04) * clamp(-n.y, 0.0, 1.0);
  float dist = length(uCam - vWorld);
  float fog = smoothstep(60.0, 190.0, dist);
  // Horizon instances are pre-hazed per chapter (0019); scene
  // fog would wash desert/port silhouettes blue.
  if (mat != 26) col = mix(col, vec3(0.62, 0.76, 0.90), fog * 0.8);
  if (mat == 24) col = mix(col, vec3(1.04, 1.02, 1.0), 0.55);
  col = aces(col * 1.12);
  // Warm grade + slight saturation + vignette (in-shader, no post pass)
  col *= vec3(1.03, 1.0, 0.96);
  col = mix(vec3(dot(col, vec3(0.3333))), col, 1.06);
  col *= 1.0 - 0.20 * smoothstep(0.55, 1.30, length(vClip * vec2(0.85, 1.0)));
  outColor = vec4(col, alpha);
}`;
export const DEPTH_VS = `#version 300 es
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
export const DEPTH_FS = `#version 300 es
precision highp float; in float vMat; out vec4 outColor;
void main() {
  int mat = int(vMat + 0.5);
  if (mat == 4 || mat == 7 || mat == 20 || mat == 26) discard; // glass/water/horizon: no shadow
  outColor = vec4(gl_FragCoord.z, 0.0, 0.0, 1.0);
}`;
export const SKY_VS = `#version 300 es
layout(location=0) in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.999, 1.0); }`;
export const SKY_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 outColor;
uniform float uTime; uniform float uChapter;
void main() {
  // Chapter skies (0016): Florida blue, desert warm haze, port gray.
  vec3 top = uChapter < 0.5 ? vec3(0.30, 0.55, 0.85)
           : uChapter < 1.5 ? vec3(0.42, 0.62, 0.88) : vec3(0.38, 0.48, 0.60);
  vec3 mid = uChapter < 0.5 ? vec3(0.62, 0.78, 0.92)
           : uChapter < 1.5 ? vec3(0.82, 0.78, 0.70) : vec3(0.62, 0.68, 0.74);
  vec3 low = uChapter < 0.5 ? vec3(0.98, 0.88, 0.72)
           : uChapter < 1.5 ? vec3(1.02, 0.82, 0.58) : vec3(0.84, 0.80, 0.72);
  vec3 col = vUv.y > 0.55 ? mix(mid, top, smoothstep(0.55, 1.0, vUv.y))
                           : mix(low, mid, smoothstep(0.18, 0.55, vUv.y));
  // soft drifting cloud bands
  float cl = sin(vUv.x * 9.0 + uTime * 0.02 + sin(vUv.y * 14.0) * 1.6)
           * sin(vUv.y * 22.0 - uTime * 0.013);
  col += vec3(0.10) * smoothstep(0.35, 0.95, cl) * smoothstep(0.35, 0.75, vUv.y);
  vec2 sunPos = vec2(0.72, 0.78);
  float d = length((vUv - sunPos) * vec2(1.6, 1.0));
  col += vec3(1.0, 0.85, 0.55) * (smoothstep(0.16, 0.0, d) * 0.55 + smoothstep(0.045, 0.0, d) * 0.9);
  col *= vec3(1.03, 1.0, 0.96);
  col *= 1.0 - 0.20 * smoothstep(0.55, 1.30, length((vUv * 2.0 - 1.0) * vec2(0.85, 1.0)));
  outColor = vec4(col, 1.0);
}`;
export const POINTS_VS = `#version 300 es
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
export const POINTS_FS = `#version 300 es
precision highp float; in vec4 vColor; out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.08, length(d)) * vColor.a;
  if (a < 0.004) discard;
  outColor = vec4(vColor.rgb, a);
}`;
export const LANE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aIndex;
uniform mat4 uVP; uniform float uPixelRatio; uniform float uCount;
uniform float uTier;
out float vFade;
void main() {
  vec4 clip = uVP * vec4(aPos, 1.0);
  gl_Position = clip;
  float f = aIndex / max(uCount, 1.0);
  vFade = 1.0 - f * 0.65;
  // Tier 1 (0016): small faint dots — a rough hint, not a solution.
  float size = uTier < 1.5 ? (16.0 - f * 8.0) : (30.0 - f * 16.0);
  gl_PointSize = clamp(size * uPixelRatio * 16.0 / max(clip.w, 0.1), 2.0, 48.0);
}`;
export const LANE_FS = `#version 300 es
precision highp float; in float vFade; out vec4 outColor;
uniform float uTier;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.12, length(d)) * (uTier < 1.5 ? 0.30 : 0.75) * vFade;
  if (a < 0.004) discard;
  outColor = vec4(mix(vec3(1.0, 0.45, 0.1), vec3(1.0, 0.78, 0.3), vFade), a);
}`;

