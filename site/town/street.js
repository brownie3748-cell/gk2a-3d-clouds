// Station, footbridge, street furniture, trees and vehicles around the station front.
import * as THREE from '../lib/three.module.min.js';
import { Mesher, hex, mul, hash, unflat, canvas, tex } from './geo.js';
import { hillAt } from './city.js';

const FONT = '"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
const add = (G, M, o = {}) => { const m = new THREE.Mesh(M.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: 2, ...o })); m.castShadow = m.receiveShadow = true; G.add(m); return m; };
const board = (text, w, h, { bg = '#1c3f94', fg = '#fff', px = 64, sub = '', alpha = false } = {}) => {
  const H = px * 2, W = Math.round(H * w / h), c = canvas(W, H), g = c.getContext('2d'); if (!alpha) { g.fillStyle = bg; g.fillRect(0, 0, W, H); } g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${sub ? px * .95 : px * 1.35}px ${FONT}`; g.fillText(text, W / 2, sub ? H * .36 : H * .53, W * .94); if (sub) { g.font = `600 ${px * .55}px ${FONT}`; g.fillText(sub, W / 2, H * .78, W * .92); }
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex(c), transparent: alpha, side: alpha ? 0 : 2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
};
const put = (m, x, y, n, nx, ny) => { m.position.set(x, y, -n); m.rotation.y = Math.atan2(nx, -ny); return m; };

function train(M, a, dir, len, base) { // one car
  const c = [a[0] + dir[0] * len / 2, a[1] + dir[1] * len / 2], ang = Math.atan2(dir[1], dir[0]);
  M.box(c[0], c[1], base + 1.0, base + 3.7, len / 2 - .25, 1.5, ang, hex('#d7dadb')); M.box(c[0], c[1], base + 1.25, base + 1.6, len / 2 - .24, 1.53, ang, hex('#35a59c')); M.box(c[0], c[1], base + 2.05, base + 2.95, len / 2 - .8, 1.54, ang, hex('#27323a'));
  M.box(c[0], c[1], base + 3.7, base + 3.95, len / 2 - 1.2, 1.1, ang, hex('#a9adae')); M.box(c[0], c[1], base + .35, base + 1.0, len / 2 - 1.5, 1.1, ang, hex('#3a3d40'));
}

export function buildStation(D) {
  const G = new THREE.Group(), M = new Mesher(), glass = new Mesher(), e1 = [.967, -.253], e2 = [.253, .967], O = [185.1, -46.7], P = (u, v) => [O[0] + e1[0] * u + e2[0] * v, O[1] + e1[1] * u + e2[1] * v], ang = Math.atan2(e1[1], e1[0]);
  const bx = (T, u0, u1, v0, v1, z0, z1, c) => { const q = P((u0 + u1) / 2, (v0 + v1) / 2); T.box(q[0], q[1], z0, z1, (u1 - u0) / 2, (v1 - v0) / 2, ang, c); };
  const con = hex('#c9c6c0'), steel = hex('#8f979c'), wh = hex('#e3e4e2'), gl = hex('#5b7f8d'), dk = hex('#4b5358');
  // concourse over the tracks (footprint mapped, two storeys reported; form estimated)
  bx(M, 0, 21, 0, 54, 6.4, 7.2, con); bx(glass, .5, 20.5, .5, 53.5, 7.2, 12.4, gl);
  for (let v = 0; v <= 54; v += 3) { bx(M, .3, .7, v - .1, v + .1, 7.2, 12.6, wh); bx(M, 20.3, 20.7, v - .1, v + .1, 7.2, 12.6, wh); }
  for (let u = 0; u <= 21; u += 3) { bx(M, u - .1, u + .1, .3, .7, 7.2, 12.6, wh); bx(M, u - .1, u + .1, 53.3, 53.7, 7.2, 12.6, wh); }
  bx(M, .2, 20.8, .2, 53.8, 9.6, 9.95, wh);
  for (let v = 4; v < 54; v += 11.5) for (const u of [.8, 10.4, 20.2]) bx(M, u - .45, u + .45, v - .45, v + .45, 0, 6.4, con);
  // roof that sweeps up to the north, after the "rising into the sky" description
  const rz = (u, v) => 12.8 + 4.6 * Math.pow(Math.max(0, (v + 3) / 62), 2.1) + .9 * Math.sin((u + 2) / 25 * Math.PI), NU = 10, NV = 18, rc = hex('#dfe3e5'), under = hex('#d2d6d8');
  for (let a = 0; a < NU; a++) for (let b = 0; b < NV; b++) { const u = i => -2.5 + 26 * i / NU, v = j => -3 + 62 * j / NV, q = (i, j, o) => { const w = P(u(i), v(j)); return [w[0], rz(u(i), v(j)) + o, -w[1]]; };
    M.quad(q(a, b, 0), q(a + 1, b, 0), q(a + 1, b + 1, 0), q(a, b + 1, 0), [0, 1, 0], mul(rc, a % 2 ? 1 : .96)); M.quad(q(a, b, -.5), q(a, b + 1, -.5), q(a + 1, b + 1, -.5), q(a + 1, b, -.5), [0, -1, 0], under);
    if (b === NV - 1) M.quad(q(a + 1, b + 1, -.5), q(a, b + 1, -.5), q(a, b + 1, 0), q(a + 1, b + 1, 0), [e2[0], 0, -e2[1]], steel); if (b === 0) M.quad(q(a, 0, -.5), q(a + 1, 0, -.5), q(a + 1, 0, 0), q(a, 0, 0), [-e2[0], 0, e2[1]], steel);
    if (a === 0) M.quad(q(0, b + 1, -.5), q(0, b, -.5), q(0, b, 0), q(0, b + 1, 0), [-e1[0], 0, e1[1]], steel); if (a === NU - 1) M.quad(q(NU, b, -.5), q(NU, b + 1, -.5), q(NU, b + 1, 0), q(NU, b, 0), [e1[0], 0, -e1[1]], steel); }
  // mapped arms: west escalator halls beside the tracks and the east passage
  const arm = (a, b, w, z0, z1) => { const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.atan2(b[1] - a[1], b[0] - a[0]); glass.box(c[0], c[1], z0 + .4, z1 - .3, L / 2, w / 2, t, gl); M.box(c[0], c[1], z1 - .3, z1, L / 2 + .3, w / 2 + .3, t, wh); M.box(c[0], c[1], z0, z0 + .4, L / 2 + .1, w / 2 + .1, t, con);
    const n = Math.round(L / 3); for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; M.box(x, y, z0, z1, .09, w / 2 + .06, t, wh); if (z0 > 3 && i % 3 === 1) M.box(x, y, 0, z0, .35, .35, t, con); } };
  arm([187.3, 2.2], [194.4, 31.2], 3.6, 0, 4.6); arm([187.8, -2.8], [181.0, -26.2], 6.6, 0, 5); arm([220, -7.3], [256.5, -16.7], 7.4, 5.6, 10); arm([193, 1.5], [184.5, 3.8], 8, 0, 8.5);
  M.box(259, -17.4, 0, 10, 2.6, 4.2, Math.atan2(-9.4, 36.5), con);
  // rails, platforms, screen doors, masts
  const near = r => r.filter(p => Math.abs(p[1]) < 900 && Math.abs(p[0]) < 900), tracks = D.rails.map(near).filter(r => r.length > 1 && r.some(p => Math.hypot(p[0] - 200, p[1]) < 60)), at = [];
  for (const r of tracks) { const q = r.slice().sort((a, b) => a[1] - b[1]); at.push(y => { for (let i = 1; i < q.length; i++) if (y <= q[i][1]) { const k = (y - q[i - 1][1]) / (q[i][1] - q[i - 1][1] || 1); return q[i - 1][0] + (q[i][0] - q[i - 1][0]) * k; } return q[q.length - 1][0]; }); }
  if (at.length >= 2) {
    const w = at[0](0) < at[1](0) ? at[0] : at[1], e = w === at[0] ? at[1] : at[0], pt = (f, y, o) => { const d = [f(y + 1) - f(y - 1), 2], l = Math.hypot(...d); return [f(y) + d[1] / l * o, y - d[0] / l * o]; };
    const strip = (f, o, hw, z0, z1, y0, y1, c, st = 6) => { for (let y = y0; y < y1; y += st) { const a = pt(f, y, o), b = pt(f, Math.min(y1, y + st), o); M.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z0, z1, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + .02, hw, Math.atan2(b[1] - a[1], b[0] - a[0]), c); } };
    for (const f of [w, e]) { strip(f, 0, 1.7, 0, .28, -640, 640, hex('#7c756b'), 20); for (const o of [-.72, .72]) strip(f, o, .05, .28, .45, -640, 640, hex('#8b6f5c'), 20); }
    for (const [f, s] of [[w, -1], [e, 1]]) { strip(f, s * 4.1, 2.4, 0, 1.35, -118, 86, con); strip(f, s * 1.95, .1, 1.35, 3.6, -118, 86, hex('#6f8c97')); strip(f, s * 4.6, 2.5, 4.9, 5.15, -110, 78, wh); strip(f, s * 6.4, .08, 1.35, 3.0, -118, 86, hex('#9aa5a8')); for (let y = -106; y < 78; y += 9) { const a = pt(f, y, s * 5.2); M.box(a[0], a[1], 1.35, 4.9, .13, .13, 0, steel); } }
    for (let y = -600; y <= 620; y += 45) { if (y > -130 && y < 90) continue; const a = pt(w, y, -3.4), b = pt(e, y, 3.4); for (const q of [a, b]) M.box(q[0], q[1], 0, 7.6, .14, .14, 0, steel); M.beam([a[0], 7.2, a[1]], [b[0], 7.2, b[1]], .1, steel); }
    for (const f of [w, e]) for (let y = -600; y < 600; y += 45) { const a = pt(f, y, 0), b = pt(f, y + 45, 0); M.beam([a[0], 6.2, a[1]], [b[0], 6.2, b[1]], .02, dk); }
    let y = -78; for (let i = 0; i < 8; i++) { const a = pt(e, y, 0), b = pt(e, y + 19.3, 0), l = Math.hypot(b[0] - a[0], b[1] - a[1]); train(M, a, [(b[0] - a[0]) / l, (b[1] - a[1]) / l], l, .1); y += 19.6; }
  }
  // footbridge over the stream to the station (mapped)
  const fb = [[183, 2], [164, 8.4], [122, 9]]; for (let i = 1; i < 3; i++) { const a = fb[i - 1], b = fb[i], t = Math.atan2(b[1] - a[1], b[0] - a[0]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2; M.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0, .35, l, 2.6, t, hex('#b7a183')); for (const s of [-1, 1]) for (const z of [.8, 1.35]) M.beam([a[0] - Math.sin(t) * 2.5 * s, z, a[1] + Math.cos(t) * 2.5 * s], [b[0] - Math.sin(t) * 2.5 * s, z, b[1] + Math.cos(t) * 2.5 * s], .04, steel); }
  add(G, M); const gm = new THREE.Mesh(glass.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .12, metalness: .25, envMapIntensity: 1 })); gm.castShadow = gm.receiveShadow = true; G.add(gm); gm.material.emissive.set('#d9c9a0'); G.userData.night = k => { gm.material.emissiveIntensity = .55 * k; };
  const s = P(-.05, 30), t = P(21.05, 27); G.add(put(board('야당역', 9, 2.4, { bg: '#f1f3f3', fg: '#1b4f9c', sub: 'Yadang Station' }), s[0] - e1[0] * .1, 11, s[1] - e1[1] * .1, -e1[0], -e1[1])); G.add(put(board('야당역', 9, 2.4, { bg: '#f1f3f3', fg: '#1b4f9c', sub: 'Yadang Station' }), t[0] + e1[0] * .1, 11, t[1] + e1[1] * .1, e1[0], e1[1]));
  return G;
}

export function buildStreet(D, named) {
  const G = new THREE.Group(), M = new Mesher(), con = hex('#a9a7a3'), rail = hex('#a3b0b6'), yel = hex('#e29a12'), dk = hex('#33373b'), gls = hex('#8fb0ab');
  // ---- footbridge across Gyeongui-ro (mapped line; height from the photo)
  const a = [-11.5, 59], b = [38, 57], t = Math.atan2(b[1] - a[1], b[0] - a[0]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, n = [-Math.sin(t), Math.cos(t)], zd = 4.9;
  M.box(c[0], c[1], zd - 1.15, zd, L + 1.5, 1.7, t, con); M.box(c[0], c[1], zd - .25, zd + .05, L + 1.6, 2.0, t, hex('#c6c4c0'));
  for (const s of [-1, 1]) { for (const z of [.5, .85, 1.2]) M.beam([a[0] + n[0] * 1.9 * s, zd + z, a[1] + n[1] * 1.9 * s], [b[0] + n[0] * 1.9 * s, zd + z, b[1] + n[1] * 1.9 * s], .035, rail); for (let i = 0; i <= 24; i++) { const x = a[0] + (b[0] - a[0]) * i / 24, y = a[1] + (b[1] - a[1]) * i / 24; M.beam([x + n[0] * 1.9 * s, zd, y + n[1] * 1.9 * s], [x + n[0] * 1.9 * s, zd + 1.25, y + n[1] * 1.9 * s], .035, rail); } }
  for (const p of [a, b]) M.box(p[0], p[1], 0, zd - 1.1, .8, 1.3, t, con);
  const stairs = (p, q, w) => { const k = 26, l = Math.hypot(q[0] - p[0], q[1] - p[1]), d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], m = [-d[1], d[0]], g = Math.atan2(d[1], d[0]); for (let i = 0; i < k; i++) { const f = (i + .5) / k, z = zd * (1 - (i + 1) / k); M.box(p[0] + d[0] * l * f, p[1] + d[1] * l * f, Math.max(0, z - .45), z + .12, l / k / 2 + .02, w / 2, g, hex('#b8b4ae')); }
    for (const s of [-1, 1]) for (const z of [.5, 1.1]) M.beam([p[0] + m[0] * w / 2 * s, zd + z, p[1] + m[1] * w / 2 * s], [q[0] + m[0] * w / 2 * s, z, q[1] + m[1] * w / 2 * s], .04, rail); };
  stairs([-13.5, 61], [-7.5, 76.5], 2.4); stairs([40, 56.9], [50.5, 56.4], 2.4);
  M.box(-17.2, 61.5, 0, zd + 3.4, 1.4, 1.5, t, gls); M.box(-17.2, 61.5, zd + 3.4, zd + 3.8, 1.8, 1.9, t, dk); M.box(-14.6, 59.6, zd - .5, zd, 2.2, 1.8, t, con); M.box(41, 60.5, 0, zd + 3.4, 1.4, 1.5, t, gls); M.box(41, 60.5, zd + 3.4, zd + 3.8, 1.8, 1.9, t, dk);
  for (const [x, w, col] of [[6, 9, '#2e8f6b'], [17, 11, '#28509e']]) { const p = [x, a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0])]; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, .95), new THREE.MeshLambertMaterial({ color: col, side: 2 })); G.add(put(m, p[0] + n[0] * 1.99, zd + .68, p[1] + n[1] * 1.99, n[0], n[1])); }
  // ---- camera pole from the photo
  const px = 44.2, py = 148.1; M.box(px, py, 0, 1.0, .19, .19, .7, yel); M.beam([px, 1, py], [px, 6.9, py], .085, yel); M.beam([px, 6.9, py], [px, 8.9, py], .07, dk);
  const r = [-.73, .68], arm = (z0, d, z1, col, w) => M.beam([px, z0, py], [px + r[0] * d, z1, py + r[1] * d], w, col); // r points to the photo's right
  { let q = [px - r[0] * .3, 7.9, py - r[1] * .3]; for (let i = 1; i <= 8; i++) { const f = i / 8, d = -.3 + 1.5 * f, z = 7.9 + .85 * Math.sin(f * 2.1), k = [px + r[0] * d, z, py + r[1] * d]; M.beam(q, k, .035, dk); q = k; } M.box(q[0], q[2], q[1] - .12, q[1] + .06, .28, .12, Math.atan2(r[1], r[0]), dk); }
  arm(3.75, -1.25, 4.15, yel, .05); arm(4.2, -.55, 4.75, yel, .035); M.box(px - r[0] * .75, py - r[1] * .75, 4.75, 4.9, .32, .14, Math.atan2(r[1], r[0]), hex('#8c8a84')); M.box(px - r[0] * 1.2, py - r[1] * 1.2, 4.15, 4.4, .14, .14, 0, yel); M.box(px - r[0] * 1.2, py - r[1] * 1.2, 3.85, 4.12, .13, .13, 0, hex('#eeeeee')); M.box(px - r[0] * 1.2, py - r[1] * 1.2, 3.66, 3.86, .1, .1, 0, dk);
  M.box(px + .04, py + .05, 1.95, 2.45, .3, .16, Math.atan2(r[1], r[0]), yel); M.box(px + r[0] * .34, py + r[1] * .34, 1.95, 2.6, .19, .13, Math.atan2(r[1], r[0]), dk);
  const face = [.7, .714]; G.add(put(board('소리천로', 1.05, .4, { sub: 'Soricheon-ro' }), px - r[0] * .62 + .06, 2.72, py - r[1] * .62 + .06, face[0], face[1])); M.beam([px, 2.98, py], [px - r[0] * 1.15, 2.98, py - r[1] * 1.15], .03, hex('#b9b7b2'));

  // ---- street lamps, bus stops, signals
  const lamps = [], cars = [], nearRoads = D.roads.filter(q => ['primary', 'secondary'].includes(q[0]) && q[3] === 0).map(q => ({ w: q[1], ow: q[2], p: unflat(q[5]), c: q[0] }));
  let k = 0; for (const q of nearRoads) { let v = 0; for (let i = 1; i < q.p.length; i++) { const A = q.p[i - 1], B = q.p[i], l = Math.hypot(B[0] - A[0], B[1] - A[1]), d = [(B[0] - A[0]) / l, (B[1] - A[1]) / l]; for (let s = 0; s < l; s += 7) { v += 7; k++; const x = A[0] + d[0] * s, y = A[1] + d[1] * s; if (Math.hypot(x - 40, y) > 620) continue;
      if (k % 5 === 0) for (const e of q.ow ? [-1] : [1, -1]) { const o = q.w / 2 + 1.1; lamps.push([x - d[1] * o * e, y + d[0] * o * e, Math.atan2(-d[0] * e, d[1] * e)]); }
      if (hash(k, 3) < .24 && s > 6 && s < l - 6) { const n2 = Math.max(1, Math.round((q.ow ? q.w : q.w / 2) / 3.2)), ln = Math.floor(hash(k, 5) * n2), o = q.ow ? -q.w / 2 + (ln + .5) * q.w / n2 : -(ln + .5) * q.w / 2 / n2; cars.push([x - d[1] * o, y + d[0] * o, Math.atan2(d[1], d[0]), hash(k, 7)]); } } } }
  const heads = [];
  for (const [x, y, g] of lamps) { if (Math.hypot(x - px, y - py) < 9) continue; const d = [Math.cos(g), Math.sin(g)]; M.beam([x, 0, y], [x, 8.2, y], .075, dk); M.beam([x, 8.1, y], [x + d[0] * 1.9, 8.6, y + d[1] * 1.9], .045, dk); M.box(x + d[0] * 2.1, y + d[1] * 2.1, 8.5, 8.64, .36, .15, g, dk); heads.push([x + d[0] * 2.3, y + d[1] * 2.3, 8.46, 0]); }
  for (const [kd, x, y, an] of D.points) { if (Math.hypot(x - 40, y) > 700) continue;
    if (kd === 'b') { M.box(x, y, 2.45, 2.6, 2.6, .85, an, dk); for (const s of [-2.4, 2.4]) M.box(x + Math.cos(an) * s, y + Math.sin(an) * s, 0, 2.45, .06, .7, an, hex('#7d8b90')); M.box(x - Math.sin(an) * .1, y + Math.cos(an) * .1, .42, .5, 1.8, .2, an, hex('#9a7a55')); }
    if (kd === 't') { const d = [-Math.sin(an), Math.cos(an)]; M.beam([x + d[0] * 5, 0, y + d[1] * 5], [x + d[0] * 5, 6, y + d[1] * 5], .09, dk); M.beam([x + d[0] * 5, 5.7, y + d[1] * 5], [x - d[0], 5.7, y - d[1]], .06, dk); M.box(x, y, 5.45, 5.85, .16, .6, an, dk); } }
  // planting in the green buffer beside the road
  for (let i = 0; i < 150; i++) { const y = -240 + hash(i, 1) * 620, x0 = 11 + (y - 7) * .15 - 30, x = x0 - 2 - hash(i, 2) * 9; if (y > 330) continue; M.box(x, y, 0, .5 + hash(i, 4) * .35, 1 + hash(i, 5) * 2.4, .45 + hash(i, 6) * .3, 1.42, hex(hash(i, 8) < .3 ? '#7f8f36' : '#4d6a31')); }
  add(G, M);

  // ---- vehicles: plain shapes, no plates
  const V = new Mesher(), body = hex('#ffffff'), dark = hex('#15191d'); V.box(0, 0, .3, .82, 2.25, .9, 0, body); V.box(-.1, 0, .82, .95, 2.0, .86, 0, body);
  { const lo = [[-1.6, -.82], [1.15, -.82], [1.15, .82], [-1.6, .82]], hi = [[-1.05, -.66], [.35, -.66], [.35, .66], [-1.05, .66]]; for (let i = 0; i < 4; i++) { const a = lo[i], b = lo[(i + 1) % 4], c = hi[(i + 1) % 4], d = hi[i], nn = [[0, .3, 1], [.8, .5, 0], [0, .3, -1], [-.8, .5, 0]][i]; V.quad([a[0], .95, -a[1]], [b[0], .95, -b[1]], [c[0], 1.46, -c[1]], [d[0], 1.46, -d[1]], nn, dark); } V.cap(hi, 1.47, body); } for (const x of [-1.35, 1.4]) for (const y of [-.8, .8]) V.box(x, y, 0, .62, .32, .12, 0, dark);
  const ci = new THREE.InstancedMesh(V.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), cars.length), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), cc = new THREE.Color(), pc = ['#f2f2f0', '#e9e9e7', '#2a2c30', '#54585e', '#8f9499', '#23324e', '#7d1f1f'];
  cars.forEach(([x, y, g, h], i) => { m4.compose(new THREE.Vector3(x, 0, -y), q4.setFromAxisAngle(Y, g), new THREE.Vector3(1, 1, 1)); ci.setMatrixAt(i, m4); ci.setColorAt(i, cc.set(pc[Math.floor(h * pc.length)])); }); ci.castShadow = ci.receiveShadow = true; ci.computeBoundingSphere(); G.add(ci);

  // ---- mapped building names on the station-front blocks, in plain lettering
  for (const b of named) { if (Math.hypot(b.cx - 100, b.cy) > 520 || b.h < 12 || b.cx > 262 || /^\d/.test(b.name)) continue;
    const text = b.name.replace('유은타원', '유은타워').replace('오프스텔', '오피스텔'); let best = null, bl = 0;
    for (const side of [-1, 1]) { best = null; bl = 0; b.p.forEach((A, i) => { const B = b.p[(i + 1) % b.p.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]), nx = (B[1] - A[1]) / l; if (nx * side > .8 && l > bl) { bl = l; best = [A, B, nx, -(B[0] - A[0]) / l]; } }); if (!best || bl < 9) continue;
      const w = Math.min(bl * .7, text.length * 2.1), h = w / Math.max(3, text.length * .92); G.add(put(board(text, w, h, { alpha: true, fg: '#2b2f36' }), (best[0][0] + best[1][0]) / 2 + best[2] * .12, b.h - h * .62 - .2, (best[0][1] + best[1][1]) / 2 + best[3] * .12, best[2], best[3])); } }
  return { group: G, heads };
}
// ---- lamp light: glowing heads and a soft pool on the ground (no real lights, so it stays fast)
export function buildLamps(heads) {
  const G = new THREE.Group(), n = heads.length, c = canvas(128, 128), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, 'rgba(255,205,140,1)'); r.addColorStop(.35, 'rgba(255,180,105,.42)'); r.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); const map = tex(c), m = new THREE.Matrix4();
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false }), n), bulb = new THREE.InstancedMesh(new THREE.BoxGeometry(.6, .1, .36), new THREE.MeshBasicMaterial({ color: '#ffe2b0' }), n), pt = new THREE.BufferGeometry(), pp = new Float32Array(n * 3);
  heads.forEach(([x, y, z, f], i) => { pool.setMatrixAt(i, m.makeTranslation(x, f + .05, -y)); bulb.setMatrixAt(i, m.makeTranslation(x, z, -y)); pp.set([x, z - .1, -y], i * 3); }); pool.computeBoundingSphere(); bulb.computeBoundingSphere(); pt.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const halo = new THREE.Points(pt, new THREE.PointsMaterial({ map, size: 2.6, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 })); G.add(pool, bulb, halo); G.visible = false;
  return { group: G, set: k => { G.visible = k > .02; pool.material.opacity = .34 * k; halo.material.opacity = .8 * k; } };
}

// ---- trees: crossed cards with drawn foliage. Type 0 = tall conifer from the photo, 1 = broadleaf, 2 = pine
function treeAtlas() {
  const c = canvas(2048, 512), g = c.getContext('2d'); let sd = 5; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647; g.lineCap = 'round';
  const blob = (x, y, r, cols, n) => { for (let i = 0; i < n; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * r; g.fillStyle = cols[Math.floor(R() * cols.length)]; g.beginPath(); g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * .8, 1.6 + R() * 3.2, 1.2 + R() * 2.2, R() * 3, 0, 6.3); g.fill(); } };
  // metasequoia: straight trunk, rising side branches, light spring leaf
  g.strokeStyle = '#3d3129'; g.lineWidth = 11; g.beginPath(); g.moveTo(256, 512); g.lineTo(256, 250); g.stroke(); g.lineWidth = 5; g.beginPath(); g.moveTo(256, 260); g.lineTo(255, 24); g.stroke();
  for (let y = 415; y > 30; y -= 13) { const f = (415 - y) / 385, w = 150 * Math.pow(1 - f, .8) * (.75 + R() * .4) + 6; for (const s of [-1, 1]) { const x1 = 256 + s * w, y1 = y - w * .42; g.strokeStyle = '#4b3c30'; g.lineWidth = 2.4 * (1 - f) + .8; g.beginPath(); g.moveTo(256, y); g.quadraticCurveTo(256 + s * w * .6, y - 4, x1, y1); g.stroke(); for (let k = .25; k <= 1.05; k += .13) blob(256 + s * w * k, y - w * .42 * k * k - 2, 12 * (1.15 - f * .5), ['#8d9a55', '#76853f', '#9ba866', '#637338'], 5); } }
  // broadleaf
  g.strokeStyle = '#4a3c31'; g.lineWidth = 15; g.beginPath(); g.moveTo(768, 512); g.lineTo(768, 300); g.stroke(); g.lineWidth = 7; for (const [x, y] of [[-90, 200], [80, 190], [-30, 130], [40, 260]]) { g.beginPath(); g.moveTo(768, 350); g.lineTo(768 + x, y); g.stroke(); }
  for (let i = 0; i < 30; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * 125; blob(768 + Math.cos(a) * d * 1.15, 205 + Math.sin(a) * d, 62, Math.sin(a) * d > 30 ? ['#4c6a2c', '#587534', '#3f5a27'] : ['#7d9148', '#6b8140', '#8a9d55', '#5c7238'], 130); }
  // pine
  g.strokeStyle = '#5a3f2f'; g.lineWidth = 13; g.beginPath(); g.moveTo(1280, 512); g.quadraticCurveTo(1262, 380, 1284, 130); g.stroke();
  for (let i = 0; i < 24; i++) { const f = i / 24, y = 330 - f * 250, w = 120 * (1 - f * .7), x = 1280 + (R() - .5) * 2 * w; g.strokeStyle = '#513a2c'; g.lineWidth = 4; g.beginPath(); g.moveTo(1278, y + 26); g.lineTo(x, y); g.stroke(); blob(x, y, 40, ['#35512f', '#40603a', '#2b4428', '#4b6b3e'], 85); }
  // cherry in bloom (first photo of the stream)
  g.strokeStyle = '#4b3a36'; g.lineWidth = 14; g.beginPath(); g.moveTo(1792, 512); g.lineTo(1792, 350); g.stroke(); g.lineWidth = 7; for (const [x, y] of [[-120, 230], [110, 215], [-40, 150], [60, 160], [-150, 300], [150, 290]]) { g.beginPath(); g.moveTo(1792, 400); g.quadraticCurveTo(1792 + x * .5, 330, 1792 + x, y); g.stroke(); }
  for (let i = 0; i < 34; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * 130; blob(1792 + Math.cos(a) * d * 1.25, 235 + Math.sin(a) * d * .85, 60, ['#ecd3da', '#e2bfca', '#f4e6e8', '#d9b0bd'], 105); }
  return tex(c, { generateMipmaps: true });
}
export function buildTrees(D, share = 1) {
  const map = treeAtlas(), G = new THREE.Group(), size = [[8.5, 13.5], [8, 9], [7.5, 9.5], [8.5, 7.6], [8, 7.6]], cellOf = [0, 1, 2, 3, 1];
  const mat = new THREE.MeshLambertMaterial({ map, alphaTest: .42, side: 2 });
  const geo = [0, 1, 2, 3, 4].map(k => { const at = cellOf[k]; const [w, h] = size[k], p = [], u = [], n = [], ix = []; for (let j = 0; j < 3; j++) { const a = j * Math.PI / 3, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, b = p.length / 3; p.push(-c, 0, -s, c, 0, s, c, h, s, -c, h, -s); u.push(at / 4 + .002, 0, (at + 1) / 4 - .002, 0, (at + 1) / 4 - .002, 1, at / 4 + .002, 1); for (let q = 0; q < 4; q++) n.push(0, 1, 0); ix.push(b, b + 1, b + 2, b, b + 2, b + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g; });
  // both faces of a card are lit from above, so the crossed cards do not show as dark planes
  mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize(vNormal);'); };
  const cells = new Map(); D.trees.forEach(([x, y, t, s], i) => { const X = x / 10, Y = y / 10, d = Math.hypot(X - 40, Y); if (d > 900 && hash(i, 9) > share) return; const k = [t, Math.floor(X / 500), Math.floor(Y / 500)].join(); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([X, Y, s / 100, i]); });
  for (const [k, l] of [...cells]) if (k[0] === '3') cells.set('4' + k.slice(1), l); // cherries: in bloom, and in leaf for the rest of the year
  const bloom = [], leaf = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Yx = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (const [k, l] of cells) { const t = +k[0], im = new THREE.InstancedMesh(geo[t], mat, l.length); l.forEach(([x, y, s, i], j) => { const r = hash(i, 2); m4.compose(new THREE.Vector3(x, hillAt(D.hills, x, y), -y), q.setFromAxisAngle(Yx, r * 6.28), new THREE.Vector3(s, s * (.9 + hash(i, 4) * .25), s)); im.setMatrixAt(j, m4); im.setColorAt(j, t === 3 ? c.setScalar(.8 + .2 * r) : c.setHSL(.17 + r * .06, .16, .6 + hash(i, 6) * .2)); }); im.computeBoundingSphere(); im.castShadow = Math.hypot(l[0][0] - 40, l[0][1]) < 900; im.receiveShadow = false; G.add(im); if (t === 3) bloom.push(im); if (t === 4) leaf.push(im); }
  return { group: G, season: on => { bloom.forEach(m => { m.visible = on; }); leaf.forEach(m => { m.visible = !on; }); } };
}
