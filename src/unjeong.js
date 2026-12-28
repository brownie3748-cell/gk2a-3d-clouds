// ---------- Unjeong new town in detail. Its model has its own grid in metres (Korea 2000 central belt) and is fetched only when the eye comes near
const TW = (() => { const lat = 37.713, lon = 126.7592, o = LCC.xy(lat, lon), th = .147 * D2R + LCC.ll(...o)[2]; return { lat, o, th, c: Math.cos(th), s: Math.sin(th), km: LCC.k(lat), z: .014, k: 0, st: 0, use: true, T: null, near: 0, view: '' }; })();
const twMap = (e, n) => [TW.o[0] + (e * TW.c - n * TW.s) / 1000 * TW.km, TW.o[1] + (e * TW.s + n * TW.c) / 1000 * TW.km], twLoc = (x, y) => { const a = (x - TW.o[0]) / TW.km * 1000, b = (y - TW.o[1]) / TW.km * 1000; return [a * TW.c + b * TW.s, b * TW.c - a * TW.s]; };      // model metres to map km, and back
const twOut = (x, y) => { const [e, n] = twLoc(x, y); return Math.max(Math.abs(e / 1000 + 1) - 5, Math.abs(n / 1000 - .75) - 3.75); };      // km to the edge of the model, below 0 inside
const twLevel = (x, y, h) => { const e = twOut(x, y); return e > .8 ? h : lerp(h, TW.z, TW.k * (1 - sst(0, .8, e))); }, inTown = (x, y) => TW.k > .5 && twOut(x, y) < -.02;
// the lowest place for the eye: 30 m above the land, or a person's height in the streets of the model
const floorAt = (x, y) => { const g = demAt(x, y); if (!inTown(x, y)) return g + (S.walk ? .00165 : .03); const [e, n] = twLoc(x, y); const w = TW.T.inside(e, n, 0); return g + (w ? w + 2 : 1.65 + TW.T.hill(e, n)) / 1000; };
const walled = (x, y) => { const [e, n] = twLoc(x, y), h = (S.z - TW.z) * 1000 - .5; if (TW.T.inside(...twLoc(S.x, S.y), h)) return false; return !!TW.T.inside(e, n, h); };      // a building stands in the way
function glClean() {      // three.js leaves its own settings behind
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); for (const k of [gl.BLEND, gl.CULL_FACE, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.POLYGON_OFFSET_FILL, gl.SAMPLE_ALPHA_TO_COVERAGE, gl.DITHER]) gl.disable(k); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ZERO);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); for (const k of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_IMAGES, gl.UNPACK_IMAGE_HEIGHT]) gl.pixelStorei(k, 0); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.activeTexture(gl.TEXTURE0);
}
async function townLoad() {
  if (TW.st) return TW.go; TW.st = 1; const n = ['Loading Unjeong', 'Laying out the streets', 'Raising 13,000 buildings', 'Building the apartment towers', 'Fitting out the station', 'Planting trees', ''];
  return TW.go = (async () => { try { const m = await import('./town/town.js'); TW.T = await m.build(gl, cv, { phone, step: async i => { if (n[i]) say(n[i], 0); await wait(30); } }); TW.st = 2; say(''); } catch (e) { console.error(e); TW.st = 3; say('The detailed Unjeong did not load, so plain buildings are shown. Check the connection and choose it again.', 7000); TW.redo = performance.now(); } glClean(); still = 0; S.cut = 1; wake(); return TW.st === 2; })();
}
// how the model's frame lies in the eye's frame, on the round Earth
function townPose() {
  const dx = TW.o[0] - S.x, dy = TW.o[1] - S.y, r = Math.hypot(dx, dy) / GE.k, ph = r / GE.r, sh = Math.sin(ph / 2), ux = r > 1e-7 ? dx / (r * GE.k) : 0, uy = r > 1e-7 ? dy / (r * GE.k) : 0, h = TW.z, sp = Math.sin(ph), cp = Math.cos(ph), O = [ux * (GE.r + h) * sp, uy * (GE.r + h) * sp, h * cp - 2 * GE.r * sh * sh - S.z];
  const tilt = (x, y) => { const d = x * ux + y * uy; return [x + ux * d * (cp - 1), y + uy * d * (cp - 1), -d * sp]; }, E = tilt(TW.c, TW.s), N = tilt(-TW.s, TW.c), U = [ux * sp, uy * sp, cp], to = v => [dot3(v, E), dot3(v, N), dot3(v, U)]; return { O, E, N, U, to, at: (e, n, u) => [0, 1, 2].map(i => O[i] + (E[i] * e + N[i] * n + U[i] * u) / 1000) };
}
function townStep(agl) {      // near enough? Then fetch it, and fade it in
  const e = twOut(S.x, S.y), close = TW.use && !S.at && e < (TW.k ? 9 : 7) && S.z < (TW.k ? 7 : 6); if (close && e < 2.5 && S.z < 3 && !TW.st) townLoad(); const w = close && TW.st === 2 ? 1 : 0; if (w === TW.k) return; TW.k = w; SH.dirty = 1; still = 0; S.cut = 1; for (const t of tags) t.h = null; if (!w) S.orb = null;
}
function townDraw(c, aj, nz, night) {
  const q = TW.pose = townPose(), P = q.to(q.O).map(v => -v * 1000), F = q.to(c.F), T = TW.T, now = performance.now(), l = q.to(lowSun(LT.sun)), k = new Date(clock() + 324e5); T.light(l[0], l[1], l[2]); T.hour(k.getUTCHours() + k.getUTCMinutes() / 60, (k.getUTCMonth() + 1) * 100 + k.getUTCDate(), night ? 1 : 0);
  const size = P[2] > 2200 ? 3600 : P[2] > 550 ? 1500 : P[2] < 40 ? 300 : 420, d = clamp(P[2] / Math.max(-F[2], .12), size * .33, size * 1.5) * .75, m = Math.hypot(F[0], F[1]) || 1; T.focus(P[0] + F[0] / m * d, P[1] + F[1] / m * d, size); if (now - TW.near > 400) { TW.near = now; T.near(P[0], P[1], P[2]); }
  const t = T.render(W, H, { P, Rt: q.to(c.R), Up: q.to(c.U), Fw: F, tan: c.tan, j: aj, near: nz * 1000 }); glClean(); t.m = [...q.E, ...q.U, ...q.N.map(v => -v)]; const dy = (clock() + 324e5 - Date.UTC(k.getUTCFullYear(), 0, 1)) / 864e5; t.winter = dy > 200 ? sst(300, 330, dy) : 1 - sst(82, 108, dy); return t;
}

// ---------- its views and names. eye, look = [east, north, height] in metres; cam = solved from a photo; at = where you stand
const VIEWS = {
  complex9: { n: 'Lotte Castle, complex 9', eye: [165, -300, 135], look: [-112, -80, 34] }, castle: { n: 'Lotte Castle tower', eye: [10, 95, 84], look: [-78, 8, 72] }, station: { n: 'Yadang Station', eye: [122, -66, 27], look: [203, 0, 7] }, town: { n: 'Whole new town', eye: [820, -1050, 700], look: [-420, 420, 0] }, lake: { n: 'Lake Park', eye: [-60, 380, 190], look: [-420, 900, 0] },
  photo: { n: 'Gyeongui-ro corner', cam: 1 }, stream: { n: 'Soricheon stream', cam: 1 }, deck: { n: 'Lake Park deck', cam: 1, when: [1, 4, 14, 24] }, gaon: { n: 'Gaon-ro crossing', cam: 1 }, shops: { n: 'Station front street', at: [104, -76, 1.65], yaw: 348, pitch: 9 }, overpass: { n: 'Gyeongui-ro overpass', at: [12, 58, 6.6], yaw: 200, pitch: 13 }, above9: { n: 'Above complex 9, March sun', at: [-210, 110, 118], yaw: 132, pitch: 10, when: [3, 2, 9, 22] }
};
async function townView(k) {
  const v = VIEWS[k], e = v.eye || v.at || [0, 0, 150]; if (NS.on) await starMode(false); if (cmp) endCmp(); TW.use = true; if (TW.st === 3) TW.st = 0; if (TW.st !== 2) { const [x, y] = twMap(e[0], e[1]); if (twOut(S.x, S.y) > 3) { place(x, y); S.z = TW.z + Math.max(e[2], 120) / 1000; S.pitch = -.3; S.fov = 1; ui(); } wake(); if (!await townLoad()) return; } TW.k = 0; townStep(.1);
  if (v.when) { const [m, d, h, mi] = v.when; run(false); setTime(Date.UTC(new Date(clock() + 324e5).getUTCFullYear(), m - 1, d, h, mi) - 324e5); } const as = W / H, wide = as > 1, turn = a => a * D2R - TW.th;
  if (v.eye) { const [a, b, c] = v.look, dx = e[0] - a, dy = e[1] - b, dz = e[2] - c, r = Math.hypot(dx, dy, dz) * (wide ? 1 : 1.25), yaw = Math.atan2(-dx, -dy) - TW.th, pitch = -Math.asin(dz / Math.hypot(dx, dy, dz)), [ox, oy] = twMap(a, b), o = { x: ox, y: oy, z: TW.z + c / 1000, r: r / 1000 }, cp = Math.cos(pitch); flyTo({ x: ox - Math.sin(yaw) * cp * o.r * TW.km, y: oy - Math.cos(yaw) * cp * o.r * TW.km, z: o.z - Math.sin(pitch) * o.r, yaw, pitch, fov: 1, orb: o }); }
  else { let p = { x: e[0], n: e[1], h: e[2], yaw: v.yaw, pitch: v.pitch, hf: 68 }; if (v.cam) { const q = TW.T.cams[k], c = q.c; p = { x: c[0], n: c[1], h: c[5], yaw: c[2], pitch: c[3], hf: 2 * Math.atan(q.w / 2 / c[4]) / D2R }; } const t = Math.tan(p.hf / 2 * D2R), [x, y] = twMap(p.x, p.n); flyTo({ x, y, z: TW.z + p.h / 1000, yaw: turn(p.yaw), pitch: p.pitch * D2R, fov: clamp((wide ? t : Math.min(t / as, .85)) / .7, .3, 1.3) }); }
  say(v.when ? `The clock is set to ${dateT(clock())}, ${hmT(clock())}` : v.eye ? 'Drag to turn around it, pinch to come closer. Push the pad to fly on.' : 'Drag to look around. Push the pad to walk.', 5000); ui();
}
// text, east, north, height, kind, farthest distance shown (m)
const TLAB = [['야당역', 196, -5, 22, 'tw big', 5000], ['한빛마을 9단지 롯데캐슬', -120, -95, 134, 'tw big', 4500], ['한빛마을 5단지', -190, 190, 128, 'tw', 1800], ['한빛마을 4단지 롯데캐슬 2차', -270, -110, 126, 'tw', 1500], ['운정호수공원', -330, 800, 14, 'tw big', 6000], ['경의로', 24, 205, 5, 'tw', 700], ['소리천로', 80, 131, 5, 'tw', 600], ['야당과선교', 150, -324, 14, 'tw', 1200], ['운정역', 700, 1385, 24, 'tw', 6000], ['소리천', 141, -200, 2, 'tw', 700], ['해솔마을 7단지 롯데캐슬', -640, 950, 98, 'tw', 2200], ['가온로', -486, 1166, 6, 'tw', 500]];
const TNAME = Array.from({ length: 18 }, () => { const e = document.createElement('i'); $('names').append(e); return { e, t: '', c: '', o: 0, w: 0 }; }); let tall = null;
function townNames(show, put, z) {
  let k = 0; if (show && TW.k && TW.pose) {
    if (!tall) tall = [...TLAB, ...TW.T.towers.map(t => [t.id + '동', t.x, t.n, t.top + 4, 'tw', t.cx === '9' ? 620 : 330])]; const c = basis(), w = win.clientWidth, h = win.clientHeight, P = TW.pose, low = P.O[2] > -.012;
    for (const [t, e, n, u, cl, far] of tall) { if (k >= TNAME.length) break; const v = P.at(e, n, u), d = Math.hypot(...v) * 1000; if (d > far || low && d > 900) continue; const p = shot(v, c); if (p.k <= 0) continue; const s = TNAME[k]; if (s.t !== t || s.c !== cl) { s.e.textContent = t; s.e.className = cl; s.t = t; s.c = cl; s.w = s.e.offsetWidth; } const x = p.x - s.w / 2, y = p.y - 20; if (x < 4 || x + s.w > w - z.r || y < z.t || y > h - z.b || x < z.pad && y > h - z.pb || put.some(q => x < q[0] + q[2] + 6 && q[0] < x + s.w + 6 && Math.abs(q[1] - y) < 25)) continue; put.push([x, y, s.w]); s.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (!s.o) { s.e.style.opacity = 1; s.o = 1; } k++; }
  } for (; k < TNAME.length; k++) if (TNAME[k].o) { TNAME[k].o = 0; TNAME[k].e.style.opacity = 0; }
}
