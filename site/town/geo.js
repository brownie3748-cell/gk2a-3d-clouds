// Small mesh builder shared by every module. World axes: x = east, y = up, z = -north, metres.
import * as THREE from '../lib/three.module.min.js';

export class Mesher {
  constructor(extra = {}) { this.p = []; this.n = []; this.c = []; this.i = []; this.extra = extra; this.x = {}; for (const k in extra) this.x[k] = []; }
  get count() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, col, ex) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]);
    for (const k in this.extra) this.x[k].push(...(Array.isArray(ex) ? ex : ex[k])); // an array fills the only extra attribute
  }
  // corners given counter-clockwise when seen from outside; ex holds one entry per corner
  quad(a, b, c, d, n, col, ex) {
    const s = this.count; [a, b, c, d].forEach((q, j) => this.vert(q[0], q[1], q[2], n[0], n[1], n[2], col, ex ? ex[j] : null));
    this.i.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }
  // vertical wall between plan points A -> B (east, north), outward normal to the right of the direction of travel
  wall(ax, ay, bx, by, z0, z1, col, exf) {
    const L = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / L, ny = -(bx - ax) / L;
    this.quad([ax, z0, -ay], [bx, z0, -by], [bx, z1, -by], [ax, z1, -ay], [nx, 0, -ny], col, exf && [exf(0, z0), exf(L, z0), exf(L, z1), exf(0, z1)]);
  }
  // flat polygon (plan points, any winding) at height z
  cap(pts, z, col, exf, holes = []) {
    const v = pts.map(q => new THREE.Vector2(q[0], q[1])), h = holes.map(r => r.map(q => new THREE.Vector2(q[0], q[1])));
    if (THREE.ShapeUtils.isClockWise(v)) v.reverse();
    h.forEach(r => { if (!THREE.ShapeUtils.isClockWise(r)) r.reverse(); });
    const t = THREE.ShapeUtils.triangulateShape(v, h), s = this.count;
    for (const q of [v, ...h].flat()) this.vert(q.x, z, -q.y, 0, 1, 0, col, exf && exf(q.x, q.y));
    for (const f of t) this.i.push(s + f[0], s + f[1], s + f[2]);
  }
  // box with plan centre, half sizes along a rotated axis
  box(cx, cy, z0, z1, hx, hy, ang, col, exf) {
    const c = Math.cos(ang), s = Math.sin(ang), P = (u, v) => [cx + u * c - v * s, cy + u * s + v * c];
    const q = [P(-hx, -hy), P(hx, -hy), P(hx, hy), P(-hx, hy)];
    for (let j = 0; j < 4; j++) { const a = q[j], b = q[(j + 1) % 4]; this.wall(a[0], a[1], b[0], b[1], z0, z1, col, exf); }
    this.cap(q, z1, col, exf && (() => exf(0, z1)));
    if (z0 > .5) { const st = this.count; for (const w of q) this.vert(w[0], z0, -w[1], 0, -1, 0, col, exf && exf(0, z0)); this.i.push(st, st + 2, st + 1, st, st + 3, st + 2); }
  }
  // beam between two 3D points (east, up, north)
  beam(a, b, r, col, exf) {
    const A = new THREE.Vector3(a[0], a[1], -a[2]), B = new THREE.Vector3(b[0], b[1], -b[2]), d = B.clone().sub(A).normalize();
    const u = Math.abs(d.y) > .95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(d, u).normalize(), t = new THREE.Vector3().crossVectors(s, d);
    const o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => s.clone().multiplyScalar(p * r).addScaledVector(t, q * r));
    for (let j = 0; j < 4; j++) {
      const p = o[j], q = o[(j + 1) % 4], n = p.clone().add(q).normalize();
      this.quad([A.x + p.x, A.y + p.y, A.z + p.z], [A.x + q.x, A.y + q.y, A.z + q.z], [B.x + q.x, B.y + q.y, B.z + q.z], [B.x + p.x, B.y + p.y, B.z + p.z], [n.x, n.y, n.z], col, exf && [0, 0, 0, 0].map(() => exf(0, 0)));
    }
  }
  build() {
    const g = new THREE.BufferGeometry(), N = this.count;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n.map(v => Math.round(v * 127))), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c.map(v => Math.max(0, Math.min(255, Math.round(v * 255))))), 3, true));
    for (const k in this.extra) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this.x[k]), this.extra[k]));
    g.setIndex(new THREE.BufferAttribute(N > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.computeBoundingSphere(); this.p = this.n = this.c = this.i = null; this.x = null; return g;
  }
}
// vertex colours are stored in linear light
const tmp = new THREE.Color();
export const hex = h => { tmp.set(h); return [tmp.r, tmp.g, tmp.b]; };
export const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const unflat = (a, k = .1) => { const r = []; for (let i = 0; i < a.length; i += 2) r.push([a[i] * k, a[i + 1] * k]); return r; };
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const tex = (c, o = {}) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; Object.assign(t, o); return t; };
// one switch for the "How sure is it?" view, shared by all building materials
export const uni = { uConf: { value: 0 }, uNight: { value: 0 }, uLitR: { value: .5 }, uLitC: { value: .5 } }; // uNight 0..1, uLit = share of lit windows
export const confGLSL = `vec3 confCol(float c){return c<.5?vec3(.05,.42,.22):c<1.5?vec3(.08,.27,.68):vec3(.85,.33,.05);}`;
