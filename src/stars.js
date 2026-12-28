// ---------- the real night sky: where stars and planets stand, how bright the sky is there, and what the eye can see
const NS = { on: false, ms: 0, live: true, pick: null, span: null, lines: true, d: null, key: '', sky: null };      // on = star mode, ms = time shown, live = follows the clock
const clock = () => NS.on ? NS.ms : TM.on ? TM.ms : S.fr.ms, dayN = ms => ms / 864e5 + 2440587.5 - 2451545, dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Sky brightness is counted in natural night skies: 1 = 22.0 magnitudes per square arcsecond. EYE = the faintest star for eyes used to the dark under such a sky
const EYE = L => 7.93 - 5 * Math.log10(1 + .8241 * Math.sqrt(L)), magOf = L => 22 - 2.5 * Math.log10(L), SHOWN = L => { const x = .042 * L ** .66; return .11 * x / (1 + x); };
// Bortle classes from the brightness overhead on a clear night without moon (the limits that most light pollution maps use)
const BLIM = [21.99, 21.89, 21.69, 20.49, 19.5, 18.94, 18.38, 17.8], bortle = m => 1 + BLIM.filter(b => m < b).length, BNAME = ['', 'pristine sky', 'truly dark sky', 'rural sky', 'countryside sky', 'suburban sky', 'bright suburban sky', 'edge-of-city sky', 'city sky', 'inner-city sky'];

// J2000 directions to the page's axes (x and y as on the map, z overhead): precession since 2000, then the turning Earth
function skyTurn(x, y, ms) {
  const [lat, lon, cv_] = LCC.ll(x, y), D = dayN(ms), T = D / 36525, as = D2R / 3600, a = (2306.2181 * T + .30188 * T * T) * as, b = (2306.2181 * T + 1.09468 * T * T) * as, c = (2004.3109 * T - .42665 * T * T) * as;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c), P = [[ca * cc * cb - sa * sb, -sa * cc * cb - ca * sb, -sc * cb], [ca * cc * sb + sa * cb, -sa * cc * sb + ca * cb, -sc * sb], [ca * sc, -sa * sc, cc]];
  const t = (280.46061837 + 360.98564736629 * D + lon) * D2R, f = lat * D2R, st = Math.sin(t), ct = Math.cos(t), sf = Math.sin(f), cf = Math.cos(f), E = [-st, ct, 0], N = [-sf * ct, -sf * st, cf], U = [cf * ct, cf * st, sf], cg = Math.cos(cv_), sg = Math.sin(cv_);
  const row = q => [0, 1, 2].map(j => q[0] * P[0][j] + q[1] * P[1][j] + q[2] * P[2][j]); return [row(E.map((v, i) => v * cg - N[i] * sg)), row(N.map((v, i) => v * cg + E[i] * sg)), row(U)];
}
const turn = (M, v) => [dot3(M[0], v), dot3(M[1], v), dot3(M[2], v)], back3 = (M, v) => [0, 1, 2].map(j => M[0][j] * v[0] + M[1][j] * v[1] + M[2][j] * v[2]), upAz = v => ({ v, el: Math.asin(clamp(v[2], -1, 1)) / D2R, az: Math.atan2(v[0], v[1]) }), seenAt = (M, v) => lift(upAz(turn(M, v)));

// planets: orbits of E. M. Standish (JPL), brightness after Mallama and Hilton (2018)
const ORB = { Mercury: [.38709927, .20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 3.7e-7, 1.906e-5, -.00594749, 149472.67411175, .16047689, -.12534081], Venus: [.72333566, .00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 3.9e-6, -4.107e-5, -.0007889, 58517.81538729, .00268329, -.27769418], Earth: [1.00000261, .01671123, -1.531e-5, 100.46457166, 102.93768193, 0, 5.62e-6, -4.392e-5, -.01294668, 35999.37244981, .32327364, 0], Mars: [1.52371034, .0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 1.847e-5, 7.882e-5, -.00813131, 19140.30268499, .44441088, -.29257343], Jupiter: [5.202887, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -.00011607, -.00013253, -.00183714, 3034.74612775, .21252668, .20469106], Saturn: [9.53667594, .05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -.0012506, -.00050991, .00193609, 1222.49362201, -.41897216, -.28867794], Uranus: [19.18916464, .04725744, .77263783, 313.23810451, 170.9542763, 74.01692503, -.00196176, -4.397e-5, -.00242939, 428.48202785, .40805281, .04240589] };
function helio(n, T) {
  const q = ORB[n], [a, e, I, L, w, O] = [0, 1, 2, 3, 4, 5].map(i => q[i] + q[i + 6] * T), m = (L - w) % 360 * D2R; let E = m + e * Math.sin(m); for (let i = 0; i < 7; i++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E), o = (w - O) * D2R, n_ = O * D2R, i = I * D2R, co = Math.cos(o), so = Math.sin(o), cn = Math.cos(n_), sn = Math.sin(n_), ci = Math.cos(i), si = Math.sin(i); return [(co * cn - so * sn * ci) * x - (so * cn + co * sn * ci) * y, (co * sn + so * cn * ci) * x - (so * sn - co * cn * ci) * y, so * si * x + co * si * y];
}
const PMAG = { Mercury: a => -.613 + a * (.06328 + a * (-.0016336 + a * (3.3644e-5 + a * (-3.4265e-7 + a * (1.6893e-9 - 3.0334e-12 * a))))), Venus: a => -4.384 + a * (-.001044 + a * (3.687e-4 + a * (-2.814e-6 + 8.938e-9 * a))), Mars: a => -1.601 + a * (.02267 - 1.302e-4 * a), Jupiter: a => -9.395 + a * (-3.7e-4 + 6.16e-4 * a), Saturn: (a, s) => -8.914 - 1.825 * s + .026 * a - .378 * s * Math.exp(-2.25 * a), Uranus: a => -7.11 + a * (.006587 + 1.045e-4 * a) };
function planets(ms) {
  const T = dayN(ms) / 36525, E = helio('Earth', T), R = Math.hypot(...E), e = 23.43928 * D2R; return Object.keys(PMAG).map(n => {
    const P = helio(n, T), g = P.map((v, i) => v - E[i]), d = Math.hypot(...g), r = Math.hypot(...P), al = Math.acos(clamp((r * r + d * d - R * R) / (2 * r * d), -1, 1)) / D2R, la = Math.atan2(g[1], g[0]), be = Math.asin(g[2] / d), i = 28.05 * D2R, s = Math.abs(Math.sin(i) * Math.cos(be) * Math.sin(la - 169.53 * D2R) - Math.cos(i) * Math.sin(be));      // s = how far the rings of Saturn are tipped open
    return { n, d, m: 5 * Math.log10(r * d) + PMAG[n](al, s), v: [g[0] / d, (Math.cos(e) * g[1] - Math.sin(e) * g[2]) / d, (Math.sin(e) * g[1] + Math.cos(e) * g[2]) / d] };
  });
}

// ---------- data: stars (ESA Hipparcos), names and figures (d3-celestial), town light (VIIRS) and how it spreads in the air
const GT = { lo: -32.23619130191664, hi: 5.591643060182397, z: [.05, .5, 1.5, 4, 10], d0: .15, dr: Math.log(1.4263709341357145), nd: 22, el: [1, 4, 8, 13, 20, 30, 42, 60, 90], na: 25, s: Math.log(3738.507732822655 / .05) / 254, rat: [53.23, 22.91, 12.89, 7.68, 4.55, 2.74, 1.83, 1.26, 1].map(Math.log) };
const PKO = { Mercury: '수성', Venus: '금성', Mars: '화성', Jupiter: '목성', Saturn: '토성', Uranus: '천왕성' };
// star clusters and clouds: right ascension, declination, total magnitude, and the magnitude of a star that is as hard to see
const DEEP = [['Pleiades', '플레이아데스 (좀생이별)', 'M45, star cluster in Taurus', 56.75, 24.117, 1.2, 3.2, 444], ['Hyades', '히아데스', 'Star cluster in Taurus', 66.75, 15.87, .5, 3.7, 153], ['Beehive Cluster', '프레세페 성단', 'M44, star cluster in Cancer', 130.1, 19.667, 3.1, 5, 600], ['Orion Nebula', '오리온 대성운', 'M42, birthplace of stars in Orion', 83.82, -5.39, 4, 4.6, 1344], ['Andromeda Galaxy', '안드로메다 은하', 'M31, nearest large galaxy', 10.685, 41.269, 3.4, 5.1, 2.5e6], ['Double Cluster', '페르세우스 이중 성단', 'Two star clusters in Perseus', 34.95, 57.13, 3.7, 5, 7500], ['Lagoon Nebula', '석호 성운', 'M8, birthplace of stars in Sagittarius', 270.92, -24.38, 5, 5.5, 4100], ['Ptolemy Cluster', '프톨레마이오스 성단', 'M7, star cluster in Scorpius', 268.46, -34.79, 3.3, 4.2, 980], ['Hercules Cluster', '헤르쿨레스 구상 성단', 'M13, ball of old stars in Hercules', 250.42, 36.46, 5.8, 6.2, 23500]];
const unit = (ra, de) => [Math.cos(de * D2R) * Math.cos(ra * D2R), Math.cos(de * D2R) * Math.sin(ra * D2R), Math.sin(de * D2R)];
let skyJob = null; const loadSky = () => skyJob ||= (async () => {
  const at = DATA + 'sky/', raw = async n => { const r = await fetch(at + n); if (!r.ok) throw Error('load ' + n); return r; };
  const [tb, nj, la, bo, mw] = await Promise.all([raw('tables.json').then(r => r.json()), raw('names.json').then(r => r.json()), pic(at + 'lamps.webp'), pic(at + 'bortle.webp'), pic(at + 'milky.webp')]);
  const sb = b64(tb.stars).buffer, gb = b64(tb.glow).buffer, n = sb.byteLength / 12, s16 = new Int16Array(sb), u16 = new Uint16Array(sb), s8 = new Int8Array(sb), u8 = new Uint8Array(sb), d = { n, m: new Float32Array(n), v: new Float32Array(n * 3), bv: new Float32Array(n), ly: new Float32Array(n), c: new Uint8Array(n), sb };
  for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) d.v[i * 3 + j] = s16[i * 6 + j] / 32767; d.m[i] = s16[i * 6 + 3] / 100; d.ly[i] = u16[i * 6 + 4] / 10; d.bv[i] = s8[i * 12 + 10] / 50; d.c[i] = u8[i * 12 + 11]; }
  const g = new Uint16Array(gb), nz = GT.z.length, ne = GT.el.length; d.gl = new Float32Array(g.length); for (let i = 0; i < g.length; i++) d.gl[i] = Math.exp(GT.lo + (GT.hi - GT.lo) * g[i] / 65535); if (g.length !== nz * GT.nd * ne * GT.na) throw Error('glow');
  const lv = pixels(la, 900, 836); d.lamp = lv.map(v => v ? .05 * Math.exp((v - 1) * GT.s) : 0); d.far = new Float32Array(225 * 209); for (let j = 0; j < 836; j++) for (let i = 0; i < 900; i++) d.far[(j >> 2) * 225 + (i >> 2)] += d.lamp[j * 900 + i];
  d.bort = pixels(bo, 640, 576); d.mw = pixels(mw, 1024, 512); R.mw = gray(mw);
  d.con = nj.con; d.star = i => [d.v[i * 3], d.v[i * 3 + 1], d.v[i * 3 + 2]]; const seg = []; d.con.forEach((c, k) => { const st = new Set(); let q = [0, 0, 0]; for (const l of c.l) { const p = l.map(e => { if (Array.isArray(e)) return unit(...e); st.add(e); return d.star(e); }); for (let i = 1; i < p.length; i++) seg.push(...p[i - 1], k, ...p[i], k); p.forEach(v => q = q.map((a, i) => a + v[i])); } const L = Math.hypot(...q); c.v = q.map(a => a / L); c.st = [...st].sort((a, b) => a - b); });
  d.name = new Map(); for (const l of nj.names.split('\n')) { const [i, en, ko, ds] = l.split('|'); d.name.set(+i, [en, ko, ds]); }
  d.obj = [{ id: 'moon', t: 'moon', n: 'Moon', k: '달' }, ...Object.keys(PMAG).map(p => ({ id: p, t: 'planet', n: p, k: PKO[p] })), ...[...d.name].filter(([, q]) => q[0]).map(([i]) => starObj(d, i)), ...d.con.map((c, i) => ({ id: 'c' + c.id, t: 'con', n: c.n, k: c.k, c: i, v: c.v, m: d.m[c.st[Math.min(3, c.st.length - 1)]], r: c.r })), ...DEEP.map(([n_, k, w, ra, de, tm, m, ly]) => ({ id: 'd' + n_, t: 'deep', n: n_, k, w, v: unit(ra, de), m, tm, ly })), ...(nj.deep || '').split('\n').filter(Boolean).map(l => { const [id, n, k, w, m, sz, ra, de] = l.split('|'); return { id: 'd' + id, t: 'deep', n: n ? id + ' ' + n : id, k, w, v: unit(+ra, +de), m: +m + (/cluster|field/i.test(w) ? .8 : 1.4), tm: +m, sz: +sz, ly: 0, more: 1 }; }), { id: 'mw', t: 'mw', n: 'Milky Way', k: '은하수', w: 'The band of light of our own galaxy' }]; d.by = new Map(d.obj.map(o => [o.id, o]));
  starGL(d, seg); NS.d = d; NS.key = ''; return d;
})().catch(e => { skyJob = null; throw e; });
const greek = s => (s || '').replace(/^([α-ω])/, (a, b) => (GREEK[b] || b) + ' ').replace(/ +/g, ' '), GREEK = { α: 'Alpha', β: 'Beta', γ: 'Gamma', δ: 'Delta', ε: 'Epsilon', ζ: 'Zeta', η: 'Eta', θ: 'Theta', ι: 'Iota', κ: 'Kappa', λ: 'Lambda', μ: 'Mu', ν: 'Nu', ξ: 'Xi', ο: 'Omicron', π: 'Pi', ρ: 'Rho', σ: 'Sigma', τ: 'Tau', υ: 'Upsilon', φ: 'Phi', χ: 'Chi', ψ: 'Psi', ω: 'Omega' };
function starObj(d, i) { const q = d.name.get(i) || ['', '', ''], c = d.con[d.c[i]], g = greek(q[2]); return { id: 's' + i, t: 'star', i, n: q[0] || g || 'Star without a name', k: q[1] || (c ? c.k : ''), w: `Star${c ? ' in ' + c.n : ''}`, ds: q[2], v: d.star(i), m: d.m[i], ly: d.ly[i] }; }
const objOf = id => NS.d.by.get(id) || (id[0] === 's' ? starObj(NS.d, +id.slice(1)) : null);

// ---------- how bright the sky is
// light of all towns within 250 km, sorted by distance and direction, then spread over the sky with the scattering table: 9 heights by 24 directions
function cityGlow(x, y, z) {
  const d = NS.d, k = LCC.k(LCC.ll(x, y)[0]), nd = GT.nd, B = new Float32Array(nd * 48), put = (dx, dy, s) => { const r = Math.max(Math.hypot(dx, dy) / k, GT.d0), u = Math.min(Math.log(r / GT.d0) / GT.dr, nd - 1.001), i = u | 0, f = u - i, a = (Math.atan2(dx, dy) / D2R + 360) % 360 / 7.5, j = a | 0, g = a - j, j0 = j % 48, j1 = (j + 1) % 48; B[i * 48 + j0] += s * (1 - f) * (1 - g); B[i * 48 + j1] += s * (1 - f) * g; B[i * 48 + 48 + j0] += s * f * (1 - g); B[i * 48 + 48 + j1] += s * f * g; };
  const ci = Math.floor((x + 760) / 8), cj = Math.floor((732 - y) / 8), R2 = (250 * k) ** 2; for (let j = Math.max(0, cj - 33); j <= Math.min(208, cj + 33); j++) for (let i = Math.max(0, ci - 33); i <= Math.min(224, ci + 33); i++) {
    if (Math.abs(i - ci) > 3 || Math.abs(j - cj) > 3) { const s = d.far[j * 225 + i]; if (s) { const dx = i * 8 - 756 - x, dy = 728 - j * 8 - y; if (dx * dx + dy * dy < R2) put(dx, dy, s); } continue; }
    for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const s = d.lamp[(j * 4 + b) * 900 + i * 4 + a]; if (!s) continue; const dx = (i * 4 + a) * 2 - 759 - x, dy = 731 - (j * 4 + b) * 2 - y; if (dx * dx + dy * dy > 36) put(dx, dy, s); else for (let q = 0; q < 16; q++) put(dx + (q % 4) * .5 - .75, dy + (q >> 2) * .5 - .75, s / 16); }
  }
  const h = GT.z, zz = clamp(z, h[0], h[4]); let q = 0; while (q < 3 && zz > h[q + 1]) q++; const f = (zz - h[q]) / (h[q + 1] - h[q]), ne = GT.el.length, na = GT.na, sz = nd * ne * na, o = new Float32Array(ne * 24), up = z > 10 ? Math.exp((10 - z) / 6) : 1;
  for (let e = 0; e < ne; e++) for (let b = 0; b < 24; b++) { let s = 1e-6; for (let a = 0; a < 48; a++) { let w = Math.abs(a - b * 2); if (w > 24) w = 48 - w; for (let i = 0; i < nd; i++) { const l = B[i * 48 + a]; if (l) { const t = q * sz + (i * ne + e) * na + w; s += l * (d.gl[t] * (1 - f) + d.gl[t + sz] * f); } } } o[e * 24 + b] = Math.log(s * up); }
  const E = GT.el; return { over: Math.exp(o[(ne - 1) * 24]), at(v) { const el = clamp(Math.asin(clamp(v[2], -1, 1)) / D2R, 1, 90); let i = 0; while (i < ne - 2 && el > E[i + 1]) i++; const u = (el - E[i]) / (E[i + 1] - E[i]), a = (Math.atan2(v[0], v[1]) / D2R + 360) % 360 / 15, j = a | 0, g = a - j, p = j % 24, r = (j + 1) % 24, n = i * 24; return Math.exp((o[n + p] * (1 - g) + o[n + r] * g) * (1 - u) + (o[n + 24 + p] * (1 - g) + o[n + 24 + r] * g) * u); } };
}
const airOver = s => 1 / (s + .025 * Math.exp(-11 * s)), airGlow = s => 1 / Math.sqrt(1 - .96 * (1 - s * s));      // how much air a line of sight crosses, 1 = overhead
// natural glow, moonlight (Krisciunas and Schaefer 1991), twilight and town light at a place and time. hz = haze there
function nightSky(x, y, z, ms, hz, city) {
  const su = sunAt(x, y, ms), mo = moonAt(x, y, ms), al = Math.acos(clamp(2 * mo.lit - 1, -1, 1)) / D2R, tau = .0973 * Math.exp(-z / 8) + .016 + hz[0] * hz[1] * Math.exp(-Math.max(z - hz[2], 0) / hz[1]) + .0105 * Math.exp(-z / 3), k = 1.086 * tau;
  const Im = mo.el > -1 ? 10 ** (-.4 * (3.84 + .026 * al + 4e-9 * al ** 4) - .4 * k * airGlow(Math.max(mo.v[2], .02))) * sst(-1, 2, mo.el) : 0, Z = Math.max(90 - su.el, 94), q = Z - 95, V = q < 10.5 ? 11.84 + 1.518 * q - .057 * q * q : 22 - 2.5 * Math.log10(1 + .68 * 10 ** (-.45 * (q - 10.5))), tw = Math.max(0, 10 ** (.4 * (22 - V)) - 1), sx = Math.sin(su.az), sy = Math.cos(su.az);
  const at = v => {
    const s = Math.max(v[2], .002), xa = airGlow(s), n = xa * 10 ** (-.4 * k * (xa - 1)); let m = 0, t = 0; if (Im) { const c = clamp(dot3(v, mo.v), -1, 1), r = Math.max(Math.acos(c) / D2R, .4); m = (r > 10 ? 10 ** 5.36 * (1.06 + c * c) + 10 ** (6.15 - r / 40) : 6.2e7 / (r * r)) * Im * (1 - 10 ** (-.4 * k * xa)) / 54; }
    if (tw > .001) { const h = Math.hypot(v[0], v[1]) || 1, w = (1 + (v[0] * sx + v[1] * sy) / h) / 2; t = tw * (1 + (1 - s) ** 1.5 * (1.5 + 38 * w ** 3)); } const c = city ? city.at(v) : 0; return { n, m, t, c, L: n + m + t + c };
  };
  return { ms, su, mo, al, k, Im, at, dip: dip(z) / D2R, loss: s => k * airOver(Math.max(s, .002)) - .3 };
}

// ---------- hills and clouds in the way
function hills(x, y, z) {      // height of the ground along the horizon, in degrees, for 48 directions
  const o = new Float32Array(48), k = GE.k; for (let a = 0; a < 48; a++) { const s = Math.sin(a * 7.5 * D2R), c = Math.cos(a * 7.5 * D2R); let m = -dip(z) / D2R - .2; for (let r = .12; r < 90; r *= 1.27) { const X = x + s * r * k, Y = y + c * r * k; if (X < MAPX || X > MAPX + MAPW || Y > MAPY || Y < MAPY - MAPH) break; m = Math.max(m, Math.atan((demAt(X, Y) - z - r * r / 2 / GE.r) / r) / D2R); } o[a] = m; }
  return az => { const u = (az / D2R + 720) % 360 / 7.5, i = u | 0, f = u - i; return lerp(o[i % 48], o[(i + 1) % 48], f); };
}
function cloudLoss(x, y, z, v) {      // magnitudes that the clouds of the latest image take from a star in direction v
  if (!G || v[2] < .02 || bareNow()) return 0; const m = Math.max(v[2], .05), kx = v[0] / m, ky = v[1] / m, f = field(x, y), ub = field(x, y, G.X)[3], b = ub < 0 ? f[2] - 1.3 : ub, hl = Math.max((f[0] + f[1]) / 2 - z, 0), hu = Math.max((b + f[2]) / 2 - z, 0), l = z < f[1] ? samp(G.cl, 1280, 1152, x + kx * hl, y + ky * hl) : 0, h = z < f[2] ? samp(G.ch, 640, 576, x + kx * hu, y + ky * hu) : 0;
  const wet = z < 3 && rainAt(x, y).r > .1 ? 4 : 0; return 1.086 * ((l > 9 ? decV(l) : 0) + .6 * (h > 5 ? decV(h) : 0) + wet) / Math.max(m, .18);
}

// ---------- can it be seen? q = place in the sky, m = magnitude, N = the sky, hill = height of the ground there
function verdict(q, m, N, hill, cl = 0) {
  if (q.el < -N.dip - .1) return { see: false, why: 'low', gap: -9 }; if (q.el < hill + .3) return { see: false, why: 'hill', gap: -9 }; const p = N.at(q.v), l = N.loss(q.v[2]), lim = EYE(p.L), gap = lim - m - l; if (gap >= 0) return { see: cl <= gap, why: 'cloud', gap, p, lim };
  return { see: false, why: EYE(1) < m - .1 ? ['faint'] : blame(p, L => EYE(L) >= m + l), gap, p, lim };
}
// what hides it: the one light that is enough by itself to blame, or the two strongest together, or the air low in the sky
function blame(p, ok) { const A = [['dusk', p.t], ['town', p.c], ['moon', p.m]].sort((a, b) => b[1] - a[1]); for (const [w, v] of A) if (v > .05 && ok(p.L - v)) return [w]; return ok(p.n) ? A.filter(q => q[1] > .15 * p.L).map(q => q[0]) : ['haze']; }
// where an object stands at a time (T = one row of tonight's table, or the moment shown)
function whereIs(o, T) { return o.t === 'moon' ? T.N.mo : o.t === 'mw' ? milky(T) : seenAt(T.M, o.t === 'planet' ? T.P.find(p => p.n === o.n).v : o.v); }
const magAt = (o, T) => o.t === 'moon' ? -12.73 + .026 * T.N.al + 4e-9 * T.N.al ** 4 : o.t === 'planet' ? T.P.find(p => p.n === o.n).m : o.m;
const MWB = (ra, de) => { const u = Math.floor((ra % 360 + 360) % 360 / 360 * 1024) % 1024, v = clamp(Math.floor((90 - de) / 180 * 512), 0, 511), q = NS.d.mw[v * 1024 + u] / 255; return q * q * 3.2; };
let MWL = null; function milky(T) {      // the part of the Milky Way that stands out best
  MWL ||= Array.from({ length: 60 }, (_, i) => { const l = i * 6 * D2R, g = [Math.cos(l), Math.sin(l)], v = [-.0548755 * g[0] + .4941094 * g[1], -.8734371 * g[0] - .4448296 * g[1], -.4838350 * g[0] + .7469822 * g[1]], ra = Math.atan2(v[1], v[0]) / D2R, de = Math.asin(v[2]) / D2R; let b = 0; for (let a = -4; a <= 4; a += 2) for (let c = -4; c <= 4; c += 2) b = Math.max(b, MWB(ra + a / Math.cos(de * D2R), de + c)); return { v, b }; });
  let best = null; for (const q of MWL) { const p = seenAt(T.M, q.v); if (p.el < 12) continue; const s = T.N.at(p.v), r = q.b * 10 ** (-.4 * T.N.k * airOver(p.v[2])) / s.L; if (!best || r > best.r) best = { ...p, r, s }; } return best || { ...seenAt(T.M, MWL[0].v), r: 0 };
}
function judge(o, T, hill, cl = 0) {
  const q = whereIs(o, T); if (o.t !== 'mw') return { ...q, ...verdict(q, magAt(o, T), T.N, hill(q.az), cl), m: magAt(o, T) }; const r = q.r || 0, s = q.s; if (!s) return { ...q, see: false, why: 'low', gap: -9, m: 0 };
  const gap = 2.5 * Math.log10(Math.max(r, 1e-6) / .12); return { ...q, m: 0, gap, lim: EYE(s.L), see: gap >= 0 && cl < gap, why: gap >= 0 ? 'cloud' : blame(s, L => r * s.L / L >= .12) };
}

// ---------- tonight: from the end of dusk to the start of dawn (sun 6 degrees down), one row every ten minutes
function nightSpan(x, y, ms) {      // the night that is on, or the next one
  const down = t => sunAt(x, y, t).el < -6, edge = (a, b) => { const s = down(a); for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (down(m) === s) a = m; else b = m; } return (a + b) / 2; }; let a, b, t = ms, st = 9e5; if (down(ms)) { while (down(t)) t -= st; a = edge(t, t + st); t = ms; while (down(t)) t += st; b = edge(t - st, t); } else { while (!down(t)) t += st; a = edge(t - st, t); while (down(t)) t += st; b = edge(t - st, t); } return [a, b];
}
const rowAt = (x, y, z, ms, hz, city) => ({ ms, M: skyTurn(x, y, ms), N: nightSky(x, y, z, ms, hz, city), P: planets(ms) });
function night() {      // tonight's table for this place
  const n = NS.now, k = n.key + '|' + NS.span[0]; if (NS.tabK === k) return NS.tab; const [a, b] = NS.span, m = Math.max(8, Math.round((b - a) / 6e5)); NS.tab = Array.from({ length: m + 1 }, (_, i) => rowAt(n.x, n.y, n.z, a + (b - a) * i / m, n.hz, n.city)); NS.tabK = k; NS.trk = new Map(); return NS.tab;
}
function track(o) {      // when it can be seen tonight, as far as light and height go (later clouds are not known)
  const T = night(), h = NS.trk.get(o.id); if (h) return h; const j = T.map(t => judge(o, t, NS.now.hill)), runs = []; let best = null; j.forEach((q, i) => { if (!q.see || q.el < 3) return; const l = runs[runs.length - 1]; if (l && l[1] === i - 1) l[1] = i; else runs.push([i, i]); const w = Math.min(q.gap, 2.5) + q.el / 30; if (!best || w > best.w) best = { w, i, q }; });
  const r = { j, runs, best: best && { ms: T[best.i].ms, ...best.q } }; NS.trk.set(o.id, r); return r;
}
// the moment and place in view: sky brightness, hills, and the soft light of the sky as a small picture in the sky texture
function skyNow() {
  const d = NS.d; if (!d) return null; const ms = clock(), hz = LT.hz, z = Math.max(S.z, .02), pk = `${Math.round(S.x * 2.5)},${Math.round(S.y * 2.5)},${Math.round(Math.log(z + .3) * 6)}`, key = pk + `,${hz[0].toPrecision(2)},${hz[2].toFixed(1)}`, k = key + ',' + Math.round(ms / 3e4); if (NS.key === k) return NS.now;
  if (NS.placeK !== pk) { NS.placeK = pk; NS.city = cityGlow(S.x, S.y, z); NS.hill = hills(S.x, S.y, z); } const n = NS.now = { ...rowAt(S.x, S.y, z, ms, hz, NS.city), key, x: S.x, y: S.y, z, hz: hz.slice(), city: NS.city, hill: NS.hill }; NS.key = k; still = 0; if (NS.zm) { const [la, lo] = LCC.ll(S.x, S.y), Z = n.Z = NS.zm.look(ms, la, lo); for (const p of n.P) { const q = Z.pl.find(r => r.n === p.n); if (q) p.v = q.v; } }
  const w = 80, h = 48, o = NS.buf ||= new Uint16Array(w * h * 4), hr = dip(S.z); let p = 0; for (let j = 0; j < h; j++) { const e = (j / (h - 1)) ** 2 * (Math.PI / 2 + hr) - hr, ce = Math.cos(e), se = Math.sin(e); for (let i = 0; i < w; i++) {
    const a = (i / (w - 1) * 2 - 1) * Math.PI, v = [Math.sin(a) * ce, Math.cos(a) * ce, se], q = n.N.at(v), g = SHOWN(q.L) / q.L, lo = (1 - Math.max(se, 0)) ** 3, u = [q.n * .8 + q.c * 1.16 + q.t * lerp(.62, 1.5, lo), q.n + q.c * .97 + q.t * .96, q.n * 1.14 + q.c * .72 + q.t * lerp(1.75, .55, lo)]; for (let c = 0; c < 3; c++) o[p++] = half(u[c] * g); o[p++] = half(Math.min(q.L, 6e4)); } }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.sky.t[0]); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 192, w, h, gl.RGBA, gl.HALF_FLOAT, o); return n;
}
// moonlight on clouds and land in star mode follows the real phase; without the moon only a trace of light is left
function starLight(x, y, ms, s, m) { const a = Math.acos(clamp(2 * m.lit - 1, -1, 1)) / D2R; if (m.el > .5) return { ...m, n: Math.max(.06, .62 * 10 ** (-.248 * (.026 * a + 4e-9 * a ** 4)) * sst(-4, 32, m.el)), kind: 1, sun: s.el }; const el = 42 * D2R, az = 2.4; return { v: [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)], el: 42, n: .06, kind: 2, sun: s.el }; }

// ---------- drawing
GLSL.starv = GLSL.head + GLSL.glowfun + `layout(location=0) in vec3 aV; layout(location=1) in float aM; layout(location=2) in float aC; uniform vec3 uMx,uMy,uMz,uFw,uRt,uUp; uniform vec2 uTan,uJ; uniform vec4 uSt; out vec3 vC; flat out vec2 vS;      // uSt = light lost overhead (magnitudes), pixels per screen unit, 1 in star mode
void main(){ vec3 d=vec3(dot(uMx,aV),dot(uMy,aV),dot(uMz,aV)); float e=degrees(asin(clamp(d.z,-1.,1.))), w; vC=vec3(0.); vS=vec2(1.); gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; if(e<-3.) return;
  { float q=max(e,-1.); e+=1.02/tan(radians(q+10.3/(q+5.11)))/60.*exp(-uCam.z/8.)*clamp(e+2.,0.,1.); vec2 h=normalize(d.xy+1e-9); d=vec3(h*cos(radians(e)),sin(radians(e))); } if(radians(e)<uHz-.003||(w=dot(d,uFw))<=.05) return;
  float s=max(d.z,.002), L=max(glowT(d).a,.3), D=7.93-2.17147*log(1.+.8241*sqrt(L))-(aM*.01+uSt.x/(s+.025*exp(-11.*s))-.3)+uSt.w; if(D<-.25) return;
  float b=aC*.02; vec3 c=b<.4?mix(vec3(.66,.79,1.),vec3(1.,.97,.93),clamp((b+.3)/.7,0.,1.)):mix(vec3(1.,.97,.93),vec3(1.,.70,.42),clamp((b-.4)/1.2,0.,1.)); c=mix(vec3(1.),c,smoothstep(.3,3.,D));
  float q=.042*pow(L,.66), sh=uSt.z>.5?.11*q/(1.+q):.07; D=min(D,8.); vC=c*(.05+1.3*sh)*exp2(.6*D)*smoothstep(-.25,.35,D); float r=(.68+.13*D)*uSt.y; vS=vec2(r,ceil(r*7.)+2.); gl_PointSize=vS.y; gl_Position=vec4(dot(d,uRt)/uTan.x+uJ.x*w,dot(d,uUp)/uTan.y+uJ.y*w,0.,w); }`;
GLSL.starf = `#version 300 es
precision highp float; uniform highp sampler2D uScene; uniform vec3 uPut; in vec3 vC; flat in vec2 vS; out vec4 o;
void main(){ if(texelFetch(uScene,ivec2(gl_FragCoord.xy),0).a>0.) discard; float r=length(gl_PointCoord-.5)*vS.y/vS.x; o=vec4(vC*(exp(-.5*r*r)+.05*exp(-r)*max(1.-r/3.5,0.))*uPut,0.); }`;
GLSL.figv = `#version 300 es
precision highp float; layout(location=0) in vec4 aV; uniform vec3 uMx,uMy,uMz,uFw,uRt,uUp; uniform vec2 uTan; uniform float uOne; out float vA; void main(){ vec3 d=vec3(dot(uMx,aV.xyz),dot(uMy,aV.xyz),dot(uMz,aV.xyz)); vA=abs(aV.w-uOne)<.5?.95:.34; vA*=smoothstep(-.02,.05,d.z); gl_Position=vec4(dot(d,uRt)/uTan.x,dot(d,uUp)/uTan.y,0.,dot(d,uFw)); }`;
GLSL.figf = `#version 300 es
precision highp float; uniform highp sampler2D uScene; in float vA; out vec4 o; void main(){ if(texelFetch(uScene,ivec2(gl_FragCoord.xy),0).a>0.||vA<=0.) discard; o=vec4(vec3(.52,.80,.86)*vA,vA); }`;
function starGL(d, seg) {
  prog.star = mk(GLSL.starv, GLSL.starf, 'star'); prog.fig = mk(GLSL.figv, GLSL.figf, 'fig'); const vao = (data, use_) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use_); return [v, b]; };
  const st = () => { for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 12, 0); gl.vertexAttribPointer(1, 1, gl.SHORT, false, 12, 6); gl.vertexAttribPointer(2, 1, gl.BYTE, false, 12, 10); };
  R.starV = vao(d.sb, gl.STATIC_DRAW)[0]; st();[R.planV, R.planB] = vao(new Uint8Array(12 * 6), gl.DYNAMIC_DRAW); st(); R.figV = vao(new Float32Array(seg), gl.STATIC_DRAW)[0]; gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); R.nfig = seg.length / 4; gl.bindVertexArray(null);
}
const PBV = { Mercury: .97, Venus: .81, Mars: 1.43, Jupiter: .87, Saturn: 1.09, Uranus: .5 };
function starDraw(to, base, mix) {      // stars and planets, added to the sky behind the clouds
  const n = NS.now, d = NS.d; if (!n || !LT.n) return; const p = new DataView(new ArrayBuffer(72)); n.P.forEach((q, i) => { q.v.forEach((v, j) => p.setInt16(i * 12 + j * 2, Math.round(v * 32767), true)); p.setInt16(i * 12 + 6, Math.round((discPx(q.n) > 1.6 ? 90 : q.m) * 100), true); p.setInt8(i * 12 + 10, Math.round(PBV[q.n] * 50)); });
  gl.bindBuffer(gl.ARRAY_BUFFER, R.planB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, p.buffer); gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, to.w, to.h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  use(prog.star, { ...base, uScene: R.scene.t[0], uMx: n.M[0], uMy: n.M[1], uMz: n.M[2], uSt: [n.N.k, H / Math.max(1, cv.clientHeight), NS.on ? 1 : 0, gain()], uPut: LT.tint.map(v => mix / v / S.ex) }); let k = d.n; const lim = EYE(Math.max(.6, n.N.at([0, 0, 1]).n * .9 + n.N.at([0, 0, 1]).c)) + .6 + gain(); while (k > 40 && d.m[k - 1] > lim) k -= 200; gl.bindVertexArray(R.starV); gl.drawArrays(gl.POINTS, 0, Math.max(k, 40)); gl.bindVertexArray(R.planV); gl.drawArrays(gl.POINTS, 0, 6); gl.bindVertexArray(null); gl.disable(gl.BLEND);
}
const gain = () => clamp(5 * Math.log10(.45 / S.fov), 0, 5), pxPer = () => H / 2 / basis().tan[1], discPx = n => { const z = NS.now && NS.now.Z, q = z && z.pl.find(p => p.n === n); return q ? q.rad * pxPer() : 0; };
function discDraw(base) {      // planets large enough to show a disc, and Jupiter's moons beside it
  const n = NS.now, Z = n && n.Z; if (!Z || !NS.on || S.fov > .2) return; const c = basis(), ppx = pxPer(), M = n.M; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(R.empty);
  const put = (v, rad, big, kind, p) => { const d = seenAt(M, v).v, w = dot3(d, c.F); if (w < .5) return; const t = turn(M, v), U = nrm([t[1], -t[0], 0]), V = [U[1] * t[2] - U[2] * t[1], U[2] * t[0] - U[0] * t[2], U[0] * t[1] - U[1] * t[0]], ax = q => [dot3(q, c.R) * rad / w / c.tan[0], dot3(q, c.U) * rad / w / c.tan[1]], x = dot3(d, c.R) / w / c.tan[0], y = dot3(d, c.U) / w / c.tan[1]; if (Math.abs(x) > 1.6 || Math.abs(y) > 1.6) return; const into = q => p ? p.axes.map(e => dot3(turn(M, e), q)) : [0, 0, 1];
    use(prog.disc, { uAt: [x, y, 0, 0], uAx: [...ax(U), ...ax(V)], uBig: big, uKind: kind, uScene: R.scene.t[0], uC: R.h1.t[0], uRes: [W, H], ub: into(U), vb: into(V), db: into(t), sb: p ? p.axes.map(e => dot3(e, p.sun)) : [0, 0, 1], uFl: p ? p.flat : 0, uShow: 1 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  Z.pl.forEach((p, i) => { if (p.rad * ppx < 1.6) return; const ms = p.moons || []; for (const m of ms) if (!m.hidden) put(m.v, Math.max(m.rad, 1.5 / ppx), 1.15, 7, null); put(p.v, p.rad, i === 4 ? 2.35 : 1.15, i, p); }); gl.bindVertexArray(null); gl.disable(gl.BLEND);
}
const nrm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
let zmJob = null; const loadZoom = () => zmJob ||= import('./zoom/zoom.js').then(m => { prog.disc = mk(m.VS, m.FS, 'disc'); const f = m.moonMap(); R.face = tex(f.W, f.H, gl.R8, gl.RED, gl.UNSIGNED_BYTE, f.d, gl.LINEAR, true); gl.bindTexture(gl.TEXTURE_2D, R.face); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); NS.zm = m; NS.key = ''; still = 0; wake(); }).catch(e => { zmJob = null; console.error(e); say('The close-ups did not load. Check the connection and try again.'); });
function figDraw(base) {      // lines between the stars of each constellation
  const n = NS.now; if (!n || !NS.on || !NS.lines) return; const o = NS.pick; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  use(prog.fig, { ...base, uScene: R.scene.t[0], uMx: n.M[0], uMy: n.M[1], uMz: n.M[2], uOne: o && o.t === 'con' ? o.c : -9 }); gl.bindVertexArray(R.figV); gl.drawArrays(gl.LINES, 0, R.nfig); gl.bindVertexArray(null); gl.disable(gl.BLEND);
}
