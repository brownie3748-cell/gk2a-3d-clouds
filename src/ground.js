// Detailed ground: pictures and heights in tiles that follow the eye, and every building of South Korea
const GX = -500, GY = 472, TILE = 'data/';
// three picture windows around the eye (16 m, 64 m, 256 m per pixel). A window is one texture that wraps around; when the eye moves only the new strip is loaded
const LVL = [32.768, 131.072, 524.288].map((s, k) => ({ k, s, b: s / 8, n: 2048, g: [1024, 512, 0][k], bx: 1e9, by: 1e9, have: new Array(64).fill(''), on: 0, busy: 0, cx: 0, cy: 0 }));
let IDX = null; const packs = new Map(), hiMid = new Map(), hiNear = new Map();
const b64 = s => { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s); const q = atob(s), n = q.length, o = new Uint8Array(n); for (let i = 0; i < n; i++) o[i] = q.charCodeAt(i); return o; };
const getJson = async fn => { for (let k = 0; ; k++) try { const r = await fetch(TILE + fn); if (!r.ok) throw Error(fn + ' ' + r.status); return await r.json(); } catch (e) { if (k > 1) throw e; await new Promise(r => setTimeout(r, 700 * (k + 1))); } };
function pack(fn, make, keep) { let p = packs.get(fn); if (p) { packs.delete(fn); packs.set(fn, p); return p; } p = getJson(fn).then(make); p.catch(() => packs.delete(fn)); packs.set(fn, p); p.keep = keep; let n = 0; for (const q of packs.values()) n += q.keep === keep; if (n > keep) for (const [k, q] of packs) if (q.keep === keep) { packs.delete(k); q.then(v => v && v.free && v.free()).catch(() => { }); break; } return p; }
const crop = async (b, x, y, w, h) => { try { return await createImageBitmap(b, x, y, w, h, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); } catch (e) { const im = await bmp(b), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, x, y, w, h, 0, 0, w, h); im.close?.(); return c; } };
const near8 = (i, j) => IDX.near[i + '_' + j], midOf = (i, j) => IDX.mid.has(i + '_' + j);
function rgba(im, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, w, h).data; }
// 64 m picture and 256 m heights. Heights use two bytes that overlap, so a browser that blurs pixel reads by one step does no harm
const midPack = (i, j) => pack(`m/${i}_${j}.json`, async q => {
  const im = await bmp(new Blob([b64(q.h)], { type: 'image/webp' })), d = rgba(im, 514, 514), n = 514 * 514, h = new Float32Array(n), w = new Uint8Array(n); im.close?.(); for (let k = 0; k < n; k++) { const c = d[k * 4] * 11 + 5.5, g = d[k * 4 + 1] * 44 / 256; h[k] = Math.max(0, g + 44 * Math.round((c - g) / 44)); w[k] = d[k * 4 + 2]; }
  const o = new Float32Array(512 * 512 * 4); for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const k = (y + 1) * 514 + x + 1, a = (y * 512 + x) * 4; o[a] = h[k] / 1000; o[a + 1] = (h[k + 1] - h[k - 1]) / 512; o[a + 2] = (h[k - 514] - h[k + 514]) / 512; o[a + 3] = w[k] / 255; }
  const v = { img: new Blob([b64(q.i)], { type: 'image/webp' }), h, w, geo: o }; hiMid.set(i + '_' + j, v); v.free = () => hiMid.delete(i + '_' + j); return v;
}, 12);
const nearPack = (i, j) => pack(`t/${i}_${j}.json`, async q => {
  const v = { img: new Blob([b64(q.i)], { type: 'image/webp' }), res: new Blob([b64(q.h)], { type: 'image/webp' }), s: q.s, r: null, i, j, b: q.b ? boxes(b64(q.b), q.n, i, j) : null }; hiNear.set(i + '_' + j, v); v.free = () => { hiNear.delete(i + '_' + j); if (v.b) gl.deleteBuffer(v.b.buf); }; return v;
}, 14);
const half4 = a => { const o = new Uint16Array(a.length); for (let i = 0; i < o.length; i++) o[i] = half(a[i]); return o; };

function initGround() {
  for (const L of LVL) { L.col = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, L.col); gl.texStorage2D(gl.TEXTURE_2D, 9, gl.RGBA8, L.n, L.n); if (L.g) { L.geo = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, L.geo); gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RGBA16F, L.g, L.g); } for (const t of [L.col, L.geo]) if (t) { gl.bindTexture(gl.TEXTURE_2D, t); for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b); } L.fb = gl.createFramebuffer(); }
  R.box = gl.createVertexArray(); gl.bindVertexArray(R.box); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  // walls 0-7 (0-3 below ground, 4-7 at the eaves), roof with a ridge from 8 to 9
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 9, 4, 9, 8, 6, 7, 8, 6, 8, 9, 5, 6, 9, 7, 4, 8]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribDivisor(0, 1); gl.bindVertexArray(null);
  R.shB = gl.createFramebuffer(); R.shT = tex(SHN, SHN, gl.R8, gl.RED, gl.UNSIGNED_BYTE, null, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, R.shB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, R.shT, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
}
const mod = (a, n) => ((a % n) + n) % n;
async function fillTile(L, ti, tj, x0, y0, x1, y1) {      // blocks x0..x1, y0..y1 (0..8) of one tile into the window
  const p = L.n / 8, q = L.g / 8, X = x0 * p, Y = y0 * p, w = (x1 - x0) * p, h = (y1 - y0) * p; let im = null, geo = null, src = null, mid = null;
  if (L.k === 2) { if (IDX.far.has(ti + '_' + tj)) im = await crop(await grab(`${TILE}f/${ti}_${tj}.webp`), X, Y, w, h); }
  else if (L.k === 1) { if (midOf(ti, tj)) { src = await midPack(ti, tj); im = await crop(src.img, X, Y, w, h); } }
  else { const a = near8(ti, tj); mid = midOf(ti >> 2, tj >> 2) ? await midPack(ti >> 2, tj >> 2) : null; if (a) { src = await nearPack(ti, tj);[im, geo] = await Promise.all([crop(src.img, X, Y, w, h), crop(src.res, x0 * q, y0 * q, (x1 - x0) * q + 2, (y1 - y0) * q + 2)]); if (!src.r) crop(src.res, 0, 0, 1026, 1026).then(b => { const d = rgba(b, 1026, 1026), r = new Uint8Array(1026 * 1026); for (let k = 0; k < r.length; k++) r[k] = d[k * 4 + 1]; src.r = r; b.close?.(); }).catch(() => { }); } }
  return () => {      // on the GPU, once everything for this step has arrived
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, L.col); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); if (im) { gl.texSubImage2D(gl.TEXTURE_2D, 0, X, Y, gl.RGBA, gl.UNSIGNED_BYTE, im); im.close?.(); } else gl.texSubImage2D(gl.TEXTURE_2D, 0, X, Y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(w * h * 4));
    if (L.k === 1) { const gw = (x1 - x0) * q, gh = (y1 - y0) * q, a = new Float32Array(gw * gh * 4); if (src) for (let y = 0; y < gh; y++) a.set(src.geo.subarray(((y0 * q + y) * 512 + x0 * q) * 4, ((y0 * q + y) * 512 + x1 * q) * 4), y * gw * 4); else for (let k = 3; k < a.length; k += 4) a[k] = 1; gl.bindTexture(gl.TEXTURE_2D, L.geo); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0 * q, y0 * q, gw, gh, gl.RGBA, gl.HALF_FLOAT, half4(a)); }
    if (L.k === 0) {
      const base = new Float32Array(130 * 130 * 2), ox = (ti & 3) * 128, oy = (tj & 3) * 128; for (let y = 0; y < 130; y++) for (let x = 0; x < 130; x++) { const k = (oy + y) * 514 + ox + x, a = (y * 130 + x) * 2; base[a] = mid ? mid.h[k] : 0; base[a + 1] = mid ? mid.w[k] / 255 : 1; }
      const tb = tex(130, 130, gl.RG32F, gl.RG, gl.FLOAT, base, gl.NEAREST), tr = geo ? tex(0, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, geo, gl.NEAREST) : tb; gl.bindFramebuffer(gl.FRAMEBUFFER, L.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, L.geo, 0); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(x0 * q, y0 * q, (x1 - x0) * q, (y1 - y0) * q); use(prog.geo, { uR: tr, uB: tb, uO: [x0 * q, y0 * q, geo ? src.s : 0] }); gl.bindVertexArray(R.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.deleteTexture(tb); if (geo) { gl.deleteTexture(tr); geo.close?.(); }
    }
  };
}
async function shift(L, bx, by) {
  L.busy = 1; const far = Math.max(Math.abs(bx - L.bx), Math.abs(by - L.by)) > 1, me = L.job = (L.job || 0) + 1; if (far) L.on = 0;
  const T = new Map(); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = bx + i, y = by + j, s = mod(y, 8) * 8 + mod(x, 8), id = x + ',' + y; if (L.have[s] === id) continue; const ti = Math.floor(x / 8), tj = Math.floor(y / 8), k = ti + '_' + tj, q = T.get(k) || { ti, tj, x0: 8, y0: 8, x1: 0, y1: 0, l: [] }; q.x0 = Math.min(q.x0, mod(x, 8)); q.y0 = Math.min(q.y0, mod(y, 8)); q.x1 = Math.max(q.x1, mod(x, 8) + 1); q.y1 = Math.max(q.y1, mod(y, 8) + 1); q.l.push([s, id]); T.set(k, q); }
  try {
    const up = await Promise.all([...T.values()].map(async q => [q, await fillTile(L, q.ti, q.tj, q.x0, q.y0, q.x1, q.y1)])); if (!ready && !window.__keep) return;
    for (const [q, f] of up) { f(); for (const [s, id] of q.l) L.have[s] = id; } for (const t of [L.col, L.geo]) if (t) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
    L.bx = bx; L.by = by; L.cx = GX + (bx + 4) * L.b; L.cy = GY - (by + 4) * L.b; if (far) L.t0 = performance.now(); L.bad = 0; SH.dirty = 1; still = 0; if (window.wake) wake();
  } catch (e) { L.bad = performance.now(); } finally { L.busy = 0; }
}
function ground(X, Y, Z) {      // called before every picture
  if (!IDX) return; for (const L of LVL) {
    if (L.t0 && L.on < 1) { L.on = window.__keep ? 1 : Math.min(1, (performance.now() - L.t0) / 500); still = 0; } if (L.busy || L.k === 0 && Z > 22 || L.bad && performance.now() - L.bad < 6000) continue;
    const bx = Math.round((X - GX) / L.b) - 4, by = Math.round((GY - Y) / L.b) - 4; if (L.bx > 1e8 || Math.max(Math.abs((X - L.cx) / L.b), Math.abs((Y - L.cy) / L.b)) > .72) if (bx !== L.bx || by !== L.by) shift(L, bx, by);
  }
}
const winU = L => [L.cx, L.cy, L.s * .375, L.bx > 1e8 ? 0 : L.on];
// height above sea level in km at a point, from the finest data at hand
function fineAt(x, y) {
  const u = (x - GX) / .256 - .5, v = (GY - y) / .256 - .5, i = Math.floor(u / 512 + 1e-9), j = Math.floor(v / 512 + 1e-9), m = hiMid.get(i + '_' + j); if (!m) return null; const a = u - i * 512 + 1, b = v - j * 512 + 1, p = Math.floor(a), q = Math.floor(b), f = a - p, g = b - q, k = clamp(q, 0, 512) * 514 + clamp(p, 0, 512), H = m.h; let h = lerp(lerp(H[k], H[k + 1], f), lerp(H[k + 514], H[k + 515], f), g);
  const s = 32.768, ni = Math.floor((x - GX) / s), nj = Math.floor((GY - y) / s), n = hiNear.get(ni + '_' + nj); if (n && n.r) { const c = ((x - GX) / s - ni) * 1024 - .5 + 1, d = ((GY - y) / s - nj) * 1024 - .5 + 1, P = Math.floor(c), Q = Math.floor(d), e = c - P, o = d - Q, z = clamp(Q, 0, 1024) * 1026 + clamp(P, 0, 1024), r = n.r; h += (lerp(lerp(r[z], r[z + 1], e), lerp(r[z + 1026], r[z + 1027], e), o) - 128) * n.s; } return Math.max(0, h) / 1000;
}

// ---------- buildings: 8 bytes each, sorted into cells and four classes (A tallest or largest ... D smallest)
const CLS = [{ n: 8, r: 26 }, { n: 16, r: 11 }, { n: 32, r: 5 }, { n: 32, r: 2.6 }], SHN = phone ? 1024 : 2048, SH = { dirty: 1, x: 1e9, y: 1e9, s: phone ? 2.6 : 3.6, r: 0 }, more = new Map();
function boxes(u8, counts, i, j, cls = [0, 1], sub = null) {      // counts: two characters per cell
  const C = [], buf = gl.createBuffer(); let k = 0, at = 0; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, u8, gl.STATIC_DRAW);
  for (const c of cls) { const n = CLS[c].n, s = 32.768 / n, [a, b, m] = sub ? [sub[0] * n, sub[1] * n, sub[2] * n] : [0, 0, n]; for (let y = b; y < b + m; y++) for (let x = a; x < a + m; x++) { const q = (counts.charCodeAt(k++) - 35) * 91 + counts.charCodeAt(k++) - 35; if (q) { C.push([c, GX + i * 32.768 + x * s, GY - j * 32.768 - y * s, s, at, q]); at += q; } } }
  return { buf, C, u32: new Uint32Array(u8.buffer, u8.byteOffset, u8.byteLength >> 2) };
}
function boxFiles(X, Y, R) {      // files with the small buildings near the eye
  const o = []; if (!IDX) return o; const s = 32.768; for (let j = Math.floor((GY - Y - R) / s); j <= Math.floor((GY - Y + R) / s); j++) for (let i = Math.floor((X - R - GX) / s); i <= Math.floor((X + R - GX) / s); i++) { const a = near8(i, j); if (!a) continue; for (const f of a) { const [q, u, v, m] = f, x = GX + (i + u) * s, y = GY - (j + v) * s, dx = Math.max(x - X, 0, X - x - m * s), dy = Math.max(Y - y, 0, y - m * s - Y); if (dx < R && dy < R) o.push([q, i, j, [u, v, m], Math.hypot(dx, dy)]); } } return o.sort((a, b) => a[4] - b[4]);
}
const cdPack = (q, i, j, sub) => pack(`b/${q}.json`, async d => { const v = { b: boxes(b64(d.b), d.n, i, j, [2, 3], sub) }; more.set(q, v); v.free = () => { more.delete(q); gl.deleteBuffer(v.b.buf); }; return v; }, 10);
let Bbusy = 0;
function wantBoxes(X, Y, Z, agl) { if (!IDX || Bbusy || agl > 6.5) return; const l = boxFiles(X, Y, 3.2).filter(q => !more.has(q[0])); if (!l.length || wantBoxes.bad && performance.now() - wantBoxes.bad < 6000) return; Bbusy = 1; const q = l[0]; cdPack(q[0], q[1], q[2], q[3]).then(() => { SH.dirty = 1; still = 0; if (window.wake) wake(); }).catch(() => { wantBoxes.bad = performance.now(); }).finally(() => { Bbusy = 0; }); }
function cellsFor(X, Y, reach, cone) {      // [class, x, y, size, first, count, buffer, distance], nearest first
  const o = [], add = b => { for (const c of b.C) { const x = Math.max(c[1] - X, 0, X - c[1] - c[3]), y = Math.max(Y - c[2], 0, c[2] - c[3] - Y), d = Math.hypot(x, y); if (d > reach[c[0]]) continue; if (cone && d > c[3] * .3) { const mx = c[1] + c[3] / 2 - X, my = c[2] - c[3] / 2 - Y, m = Math.hypot(mx, my); if (mx * cone[0] + my * cone[1] < m * cone[2] - c[3] * .75) continue; } o.push([c[0], c[1], c[2], c[3], c[4], c[5], b.buf, d]); } };
  for (const n of hiNear.values()) if (n.b) add(n.b); for (const n of more.values()) add(n.b); return o.sort((a, b) => a[7] - b[7]);
}
function drawCells(P, l, reach) { let n = 0; gl.bindVertexArray(R.box); for (const c of l) { gl.uniform4f(P.u.uCell.l, c[1], c[2], c[3], reach[c[0]]); gl.bindBuffer(gl.ARRAY_BUFFER, c[6]); gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, c[4] * 8); gl.drawElementsInstanced(gl.TRIANGLES, 42, gl.UNSIGNED_BYTE, 0, c[5]); n += c[5]; } gl.bindVertexArray(null); return n; }
function boxReach(agl, lim) {      // how far each class is drawn: less far from high up, and within what this device can take
  const h = agl; return CLS.map((c, k) => h > [28, 15, 7, 3.6][k] ? 0 : c.r * lim * (1 - .35 * sst(.3, 1, h / [28, 15, 7, 3.6][k])));
}
function boxShadows(X, Y, base) {      // plan view: how high the shadow of the buildings reaches above the ground
  const k = LT.sh, moved = Math.max(Math.abs(X - SH.x), Math.abs(Y - SH.y)) > SH.s * .14, turned = !SH.l || Math.abs(SH.l[0] - k[0]) + Math.abs(SH.l[1] - k[1]) + Math.abs(SH.l[2] - k[2]) > .004; if (!moved && !turned && !SH.dirty) return; SH.x = X; SH.y = Y; SH.l = k.slice(); SH.dirty = 0;
  gl.bindFramebuffer(gl.FRAMEBUFFER, R.shB); gl.viewport(0, 0, SHN, SHN); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); const r = SH.s * .72, l = cellsFor(X, Y, [r + 2, r + .6, r, Math.min(r, 1.5)], null); let n = 0; const cut = []; for (const c of l) { n += c[5]; if (n > Q.box * 1.5) break; cut.push(c); }
  gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); use(prog.boxsh, { ...base, uSw: [X, Y, 1 / SH.s, 0], uSh: k }); drawCells(prog.boxsh, cut, [99, 99, 99, 99]); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
}
