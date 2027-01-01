// Canon Blood geometry (0017): instanced mesh shapes. Higher
// segment counts than 0016 (sphere 28x20, cylinder 32) and a
// chamfered box — more polygons per instance, same instance count.

// ---------------------------------------------------------------- geometry
export function boxGeometry() {
  // Chamfered box (0017): 6 inset faces + 12 edge bevels + 8 corner
  // facets (44 triangles vs 12) so pieces catch edge highlights like
  // real milled/ cast objects instead of razor-sharp CG cubes. The
  // shader edge-bend remains as a cheap complement.
  const c = 0.07, h = 0.5, i = h - c;
  const pos = [], nor = [], idx = [];
  const quad = (a, b, cc, d, n) => {
    const o = pos.length / 3;
    pos.push(...a, ...b, ...cc, ...d);
    const l = Math.hypot(...n) || 1;
    for (let k = 0; k < 4; k++) nor.push(n[0] / l, n[1] / l, n[2] / l);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const tri = (a, b, cc, n) => {
    const o = pos.length / 3;
    pos.push(...a, ...b, ...cc);
    const l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) nor.push(n[0] / l, n[1] / l, n[2] / l);
    idx.push(o, o + 1, o + 2);
  };
  for (const s of [1, -1]) {
    quad([s*h,-i,-i],[s*h,i,-i],[s*h,i,i],[s*h,-i,i],[s,0,0]);
    quad([-i,s*h,-i],[i,s*h,-i],[i,s*h,i],[-i,s*h,i],[0,s,0]);
    quad([-i,-i,s*h],[i,-i,s*h],[i,i,s*h],[-i,i,s*h],[0,0,s]);
    for (const t of [1, -1]) {
      quad([s*h,t*i,-i],[s*h,t*i,i],[s*i,t*h,i],[s*i,t*h,-i],[s,t,0]);
      quad([s*h,-i,t*i],[s*h,i,t*i],[s*i,i,t*h],[s*i,-i,t*h],[s,0,t]);
      quad([-i,s*h,t*i],[i,s*h,t*i],[i,s*i,t*h],[-i,s*i,t*h],[0,s,t]);
      tri([s*h,t*i,t*i],[s*i,t*h,t*i],[s*i,t*i,t*h],[s,t,t]);
    }
  }
  return { pos, nor, idx };
}
export function sphereGeometry(seg = 28, rings = 20) {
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
export function cylinderGeometry(seg = 32, cone = false) {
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
export function makeMesh(gl, geo) {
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
export function planeGeometry(seg = 96) {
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
export function ringGeometry(seg = 72) {
  const pos = [], nor = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const th = (i / seg) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
    pos.push(c * 0.42, 0, sn * 0.42); nor.push(0, 1, 0);
    pos.push(c * 0.5, 0, sn * 0.5); nor.push(0, 1, 0);
  }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  return { pos, nor, idx };
}
export function makeMeshes(gl) {
  return [makeMesh(gl, boxGeometry()), makeMesh(gl, sphereGeometry()),
          makeMesh(gl, cylinderGeometry(32, false)), makeMesh(gl, cylinderGeometry(28, true)),
          makeMesh(gl, planeGeometry()), makeMesh(gl, ringGeometry())];
}

