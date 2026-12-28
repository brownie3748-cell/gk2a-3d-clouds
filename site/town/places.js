// Two places added from the user's photos: the Soricheon stream by the station shops, and the wide deck in Unjeong Lake Park.
import * as THREE from '../lib/three.module.min.js';
import { Mesher, hex, mul, hash, canvas, tex, uni } from './geo.js';
import { ribbon } from './city.js';

// stream centre line (mapped); the cross-section comes from the photo: paths about 3.9 m and water about 4.6 m below the street
const MID = [[136.6, -318], [137, -286], [142, -182], [142, -161], [141, -110], [139.4, -84], [139.2, -51], [142.5, -28], [141, 5], [145, 51], [141, 91], [141.6, 126]];
export const mid = y => { let i = 1; while (i < MID.length - 1 && y > MID[i][1]) i++; const [a, b] = [MID[i - 1], MID[i]], f = Math.max(0, Math.min(1, (y - a[1]) / (b[1] - a[1]))), s = f * f * (3 - 2 * f); return a[0] + (b[0] - a[0]) * s; };
const PROF = [[-22, 0], [-11.6, -3.85], [-8.4, -3.9], [-4.7, -4.75], [4.7, -4.75], [6.3, -3.9], [9.2, -3.85], [18.5, 0]], Y0 = -318, Y1 = 126;
const solid = (G, M, { cast = true } = {}) => { const m = new THREE.Mesh(M.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: 2 })); m.castShadow = cast; m.receiveShadow = true; G.add(m); return m; };
const rail = (M, p, z, h, col, posts, bars, r = .03, every = 2) => { for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (const f of bars) M.beam([a[0], z(a) + h * f, a[1]], [b[0], z(b) + h * f, b[1]], r, col); const n = Math.max(1, Math.round(L / every)); for (let j = 0; j < n; j++) { const x = a[0] + (b[0] - a[0]) * j / n, y = a[1] + (b[1] - a[1]) * j / n; M.box(x, y, z(a), z(a) + h, posts, posts, Math.atan2(b[1] - a[1], b[0] - a[0]), col); } } };

export function buildStream() {
  const G = new THREE.Group(), M = new Mesher(), W = new Mesher(), S = new Mesher(), N = 64, ys = [...Array(N + 1)].map((_, i) => Y0 + (Y1 - Y0) * i / N), grass = hex('#7f9a4c'), red = hex('#a8574c'), rock = hex('#8d8d88'), bed = hex('#5b615a');
  // everything below street level is only visible through this opening
  const hole = new Mesher(), L = ys.map(y => [mid(y) - 22, y]), R = ys.map(y => [mid(y) + 18.5, y]); hole.cap([[-6000, -3000], [4000, -3000], [4000, 4500], [-6000, 4500]], -.06, [0, 0, 0], null, [[...L, ...R.slice().reverse()]]);
  const lid = new THREE.Mesh(hole.build(), new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })); lid.renderOrder = -45; G.add(lid);
  const cols = [grass, red, rock, bed, rock, red, grass];
  for (let i = 0; i < N; i++) for (let k = 0; k < PROF.length - 1; k++) { const [o0, z0] = PROF[k], [o1, z1] = PROF[k + 1], a = mid(ys[i]), b = mid(ys[i + 1]), l = Math.hypot(o1 - o0, z1 - z0), c = mul(cols[k], .94 + .1 * hash(i, k)); M.quad([a + o0, z0, -ys[i]], [a + o1, z0 + z1 - z0, -ys[i]], [b + o1, z1, -ys[i + 1]], [b + o0, z0, -ys[i + 1]], [-(z1 - z0) / l, (o1 - o0) / l, 0], c); }
  for (const [y, s] of [[Y0, 1], [Y1, -1]]) { const x = mid(y); M.quad([x - 22, -5, -y], [x + 18.5, -5, -y], [x + 18.5, 0, -y], [x - 22, 0, -y], [0, 0, -s], hex('#a09c94')); }
  for (let i = 0; i < N; i++) { const a = mid(ys[i]), b = mid(ys[i + 1]), z = ys[i] < -90 ? -4.55 : -4.35; W.quad([a - 5.2, z, -ys[i]], [a + 5.2, z, -ys[i]], [b + 5.2, z, -ys[i + 1]], [b - 5.2, z, -ys[i + 1]], [0, 1, 0], hex('#53686a')); }
  const wm = new THREE.Mesh(W.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .16, metalness: .1, side: 2 })); wm.receiveShadow = true; G.add(wm);
  for (let i = 0; i < 7; i++) S.box(mid(-95) - 4.6 + i * 1.5, -95 + (i % 2) * .15, -4.8, -4.22, .55, .45, .1, hex('#b3ab9c')); // stepping stones
  S.box(mid(-89), -89, -4.9, -4.3, 5.4, .5, 0, hex('#9a958a')); // low weir
  // boulders along both edges
  const rg = new THREE.IcosahedronGeometry(1, 0), n = 520, rm = new THREE.InstancedMesh(rg, new THREE.MeshLambertMaterial({ color: '#97968f', flatShading: true }), n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), cc = new THREE.Color();
  for (let i = 0; i < n; i++) { const y = Y0 + (Y1 - Y0) * hash(i, 1), s = i % 2 ? 1 : -1, x = mid(y) + (s > 0 ? 5.6 : -6.6) + (hash(i, 2) - .5) * 2.2, r = .3 + .45 * hash(i, 3); q.setFromEuler(e.set(hash(i, 4) * 6, hash(i, 5) * 6, hash(i, 6) * 6)); m4.compose(new THREE.Vector3(x, -4.35 + .2 * hash(i, 7), -y), q, new THREE.Vector3(r * 1.4, r * .75, r)); rm.setMatrixAt(i, m4); rm.setColorAt(i, cc.setScalar(.75 + .35 * hash(i, 8))); } rm.computeBoundingSphere(); rm.receiveShadow = true; G.add(rm);
  // brown-post railing on both banks
  const brown = hex('#4d3630'), met = hex('#b9bec2'), skip = y => Math.abs(y + 122) < 4 || Math.abs(y - 6) < 6;
  for (const o of [-21.4, 19.2]) for (let y = Y0 + 2; y < Y1 - 2; y += 2) { if (skip(y)) continue; const x = mid(y) + o, x1 = mid(y + 2) + o; S.box(x, y, 0, 1.12, .07, .07, 0, brown); if (!skip(y + 2)) for (const z of [.55, .95]) S.beam([x, z, y], [x1, z, y + 2], .028, met); }
  // footbridge on a round pier, about 122 m south of the station's own footbridge line (not in the map data; placed from the photo)
  const yb = -122, xa = mid(yb) - 24.5, xb = mid(yb) + 21.5, deck = x => .55 + .5 * Math.sin((x - xa) / (xb - xa) * Math.PI), white = hex('#dcdedd'), gr = hex('#8f959a'), pts = [...Array(17)].map((_, i) => [xa + (xb - xa) * i / 16, yb]);
  for (let i = 1; i < 17; i++) { const a = pts[i - 1][0], b = pts[i][0], z = deck((a + b) / 2); S.box((a + b) / 2, yb, z - .75, z, (b - a) / 2 + .01, 1.75, 0, mul(white, i % 2 ? 1 : .97)); S.box((a + b) / 2, yb, z, z + .03, (b - a) / 2, 1.6, 0, hex('#9d9890')); }
  for (const s of [-1.65, 1.65]) { const p = pts.map(([x]) => [x, yb + s]); rail(S, p, a => deck(a[0]), 1.12, gr, .035, [.08, 1], .035, 1.45); for (let x = xa + .2; x < xb; x += .24) S.beam([x, deck(x) + .08, yb + s], [x, deck(x) + 1.1, yb + s], .011, gr); }
  const pier = new THREE.Mesh(new THREE.CylinderGeometry(.85, .85, 5, 20), new THREE.MeshLambertMaterial({ color: '#a5a29b' })); pier.position.set(mid(yb) - 2.6, -2.6, -yb); pier.castShadow = pier.receiveShadow = true; G.add(pier); S.box(mid(yb) - 2.6, yb, -.55, .1, 1, 1.7, 0, hex('#aeaba4'));
  const p2 = pier.clone(); p2.position.set(mid(7) - 1, -2.5, -8); G.add(p2);
  solid(G, M, { cast: false }); solid(G, S); return G;
}

// ---- wide brick deck between the two lakes (mapped line; width, paving, rails and lamps from the photo; height estimated)
export function buildDeck() {
  const G = new THREE.Group(), A = [15.1, 812.1], B = [-317, 744], L = Math.hypot(B[0] - A[0], B[1] - A[1]), d = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], nr = [d[1], -d[0]]; // d runs west, nr points north
  const P = (s, o) => [A[0] + d[0] * s + nr[0] * (o + 2.3), A[1] + d[1] * s + nr[1] * (o + 2.3)], H = 4.5, z = s => H * Math.min(1, (L - s) / 45, .35 + s / 4), hw = 6.45, st = [...Array(44)].map((_, i) => L * i / 43);
  const c = canvas(512, 512), g = c.getContext('2d'); g.fillStyle = '#b99a80'; g.fillRect(0, 0, 512, 512); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { const h = hash(x + y * 9, y), o = y % 2 ? 32 : 0; g.fillStyle = `rgb(${184 + h * 26 | 0},${146 + h * 24 | 0},${116 + h * 22 | 0})`; g.fillRect((x * 64 + o) % 512 + 1.5, y * 32 + 1.5, 61, 29); } 
  const map = tex(c, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }), top = new Mesher({ uv: 2 }), lane = new Mesher(), M = new Mesher(), con = hex('#b5b1a9'), grass = hex('#7c9350');
  const strip = (T, o0, o1, dz, col, ex) => { for (let i = 1; i < st.length; i++) { const [s, t] = [st[i - 1], st[i]], p = [P(s, o1), P(t, o1), P(t, o0), P(s, o0)], zz = [z(s), z(t), z(t), z(s)]; T.quad(...p.map((q, k) => [q[0], zz[k] + dz, -q[1]]), [0, 1, 0], col, ex && [[s / 2, o1 / 2], [t / 2, o1 / 2], [t / 2, o0 / 2], [s / 2, o0 / 2]]); } };
  strip(top, -hw + 2.3, hw - 2.3, 0, [1, 1, 1], true); strip(lane, -hw + .2, -hw + 2.3, 0, hex('#2f8a74')); strip(lane, hw - 2.3, hw - .2, 0, hex('#2f8a74')); strip(lane, -hw + 2.3, -hw + 2.45, .012, hex('#c9b3a0')); strip(lane, hw - 2.45, hw - 2.3, .012, hex('#c9b3a0'));
  for (const s of [-1, 1]) { strip(lane, s * hw - .2, s * hw + .2, .14, con); for (let i = 1; i < st.length; i++) { const a = P(st[i - 1], s * (hw + .2)), b = P(st[i], s * (hw + .2)), z0 = z(st[i - 1]), z1 = z(st[i]), bridge = st[i] < 100, lo = q => bridge ? q - 1.1 : 0, n = [nr[0] * s, 0, -nr[1] * s]; M.quad([a[0], lo(z0), -a[1]], [b[0], lo(z1), -b[1]], [b[0], z1 + .14, -b[1]], [a[0], z0 + .14, -a[1]], n, con);
    if (!bridge) { const a2 = P(st[i - 1], s * (hw + .3 + z0 * 1.7)), b2 = P(st[i], s * (hw + .3 + z1 * 1.7)); M.quad([a2[0], 0, -a2[1]], [b2[0], 0, -b2[1]], [b[0], z1 - .25, -b[1]], [a[0], z0 - .25, -a[1]], [n[0] * .5, .86, n[2] * .5], grass); } } }
  { const a = P(0, -hw), b = P(0, hw); M.quad([a[0], 0, -a[1]], [b[0], 0, -b[1]], [b[0], z(0), -b[1]], [a[0], z(0), -a[1]], [-d[0], 0, d[1]], con); const u = P(4, -hw), v = P(100, -hw), w = P(100, hw), x = P(4, hw), q = H - 1.1; M.quad([u[0], q, -u[1]], [v[0], q, -v[1]], [w[0], q, -w[1]], [x[0], q, -x[1]], [0, -1, 0], mul(con, .8)); }
  const an = Math.atan2(d[1], d[0]); for (let s = 14; s < 96; s += 16) for (const o of [-3.4, 3.4]) { const p = P(s, o); M.box(p[0], p[1], 0, H - 1, .7, .9, an, mul(con, .92)); }
  // white-grey posts with tube rail and cables
  const R = new Mesher(), wt = hex('#c3cad2'), cab = hex('#8e979e'); for (const s of [-1, 1]) for (let i = 1; i < st.length; i++) { const p = [P(st[i - 1], s * hw), P(st[i], s * hw)], zz = [z(st[i - 1]) + .14, z(st[i]) + .14]; for (let k = 0; k < 4; k++) { const f = k / 4, x = p[0][0] + (p[1][0] - p[0][0]) * f, y = p[0][1] + (p[1][1] - p[0][1]) * f, q = zz[0] + (zz[1] - zz[0]) * f; R.box(x, y, q, q + 1.2, .035, .1, an, wt); } R.beam([p[0][0], zz[0] + 1.18, p[0][1]], [p[1][0], zz[1] + 1.18, p[1][1]], .05, wt); for (const h of [.18, .38, .58, .78, .98]) R.beam([p[0][0], zz[0] + h, p[0][1]], [p[1][0], zz[1] + h, p[1][1]], .008, cab); }
  const heads = []; for (let s = 34.5; s < L - 20; s += 30) { const p = P(s, -.4), q = z(s); R.beam([p[0], q, p[1]], [p[0], q + 5.4, p[1]], .075, hex('#4a5052')); R.box(p[0], p[1], q + 5.4, q + 5.55, .45, .3, an, hex('#4a5052')); R.box(p[0], p[1], q + 5.62, q + 5.72, .62, .42, an, hex('#2c3540')); heads.push([p[0], p[1], q + 5.36, q]); }
  const tm = new THREE.Mesh(top.build(), new THREE.MeshLambertMaterial({ map, side: 2 })); tm.receiveShadow = tm.castShadow = true; G.add(tm); solid(G, lane, { cast: false }); solid(G, M); solid(G, R); return { group: G, heads };
}
