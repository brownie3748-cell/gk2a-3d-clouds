// GK2A 3D Clouds: data loading, WebGL2 passes and the free camera
const $ = i => document.getElementById(i), RE_ = 6371, D2R = Math.PI / 180, ZTOP = 100;
const MAPX = -500, MAPY = 472, MAPW = 1280, MAPH = 1152, MARGIN = 6;            // detailed Korea map: north-west corner and size, km
// frames of the satellite, newest first: t = UTC time, j = its file. The file holds c Korea layers, w wide layers, f heights, m photo, v airport visibility [x, y, km], h haze and how sure it is
let FR = []; const kst = t => { const d = new Date(Date.UTC(+t.slice(0, 4), t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(8, 10), +t.slice(10, 12)) + 324e5), p = v => String(v).padStart(2, '0'); return { ms: d - 324e5, hm: p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()), day: d.getUTCDate() + ' ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getUTCMonth()], y: d.getUTCFullYear() }; };
// name, lat, lon, rank (1 = always on the map)
const CITIES = [['Seoul', 37.571, 126.966, 1], ['Cheongju', 36.639, 127.441, 1], ['Busan', 35.105, 129.032, 1], ['Jeju', 33.514, 126.530, 1], ['Ulleungdo', 37.481, 130.899, 1], ['Gangneung', 37.752, 128.891, 2], ['Gwangju', 35.173, 126.892, 2], ['Pyongyang', 39.03, 125.78, 1], ['Unjeong', 37.713, 126.7592, 2], ['Fukuoka', 33.582, 130.375, 2], ['Daegu', 35.878, 128.653, 2], ['Daejeon', 36.372, 127.372, 3], ['Gunsan', 36.005, 126.761, 3], ['Jeonju', 35.841, 127.119, 3], ['Incheon', 37.478, 126.625, 3], ['Pohang', 36.032, 129.380, 3], ['Mokpo', 34.817, 126.381, 3], ['Sokcho', 38.251, 128.565, 3], ['Daegwallyeong', 37.677, 128.718, 3], ['Chungju', 36.971, 127.953, 3], ['Chupungnyeong', 36.220, 127.995, 3], ['Uljin', 36.992, 129.413, 3], ['Tsushima', 34.20, 129.29, 3], ['Baengnyeongdo', 37.974, 124.712, 2], ['Heuksando', 34.687, 125.451, 3], ['Hamhung', 39.93, 127.55, 2], ['Wonsan', 39.18, 127.43, 3], ['Dalian', 38.91, 121.61, 2], ['Qingdao', 36.07, 120.38, 2], ['Matsue', 35.457, 133.066, 2], ['Hiroshima', 34.40, 132.46, 3], ['Kagoshima', 31.55, 130.55, 3], ['Osaka', 34.68, 135.52, 9], ['Tokyo', 35.69, 139.75, 9], ['Shanghai', 31.4, 121.47, 9], ['Beijing', 39.93, 116.28, 9], ['Vladivostok', 43.12, 131.93, 9], ['Sapporo', 43.06, 141.33, 9], ['Taipei', 25.04, 121.51, 9], ['Shenyang', 41.73, 123.45, 9], ['Harbin', 45.75, 126.65, 9]];

// ---------- map projection (Lambert conformal conic 30/60, 126E 38N, WGS84), km
const LCC = (() => {
  const a = 6378.137, f = 1 / 298.257223563, e = Math.sqrt(2 * f - f * f), m = p => Math.cos(p) / Math.sqrt(1 - (e * Math.sin(p)) ** 2), t = p => Math.tan(Math.PI / 4 - p / 2) / ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2);
  const p1 = 30 * D2R, p2 = 60 * D2R, l0 = 126 * D2R, n = Math.log(m(p1) / m(p2)) / Math.log(t(p1) / t(p2)), F = m(p1) / (n * t(p1) ** n), r0 = a * F * t(38 * D2R) ** n;
  return {
    k(lat) { const p = lat * D2R; return n * F * t(p) ** n / m(p); },      // map km per real km
    xy(lat, lon) { const r = a * F * t(lat * D2R) ** n, th = n * (lon * D2R - l0); return [r * Math.sin(th), r0 - r * Math.cos(th)]; },
    ll(x, y) { const r = Math.hypot(x, r0 - y), th = Math.atan2(x, r0 - y), q = (r / (a * F)) ** (1 / n); let p = Math.PI / 2 - 2 * Math.atan(q); for (let i = 0; i < 5; i++) p = Math.PI / 2 - 2 * Math.atan(q * ((1 - e * Math.sin(p)) / (1 + e * Math.sin(p))) ** (e / 2)); return [p / D2R, (l0 + th / n) / D2R, th]; }
  };
})();
// where the light comes from, in map axes: the sun, or at night the moon (almanac formulas, within a third of a degree)
const dirOf = (lat, conv, ha, sd, cd) => { const la = lat * D2R, mu = Math.sin(la) * sd + Math.cos(la) * cd * Math.cos(ha), az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - sd / Math.max(cd, 1e-6) * Math.cos(la)) + Math.PI - conv, c = Math.sqrt(Math.max(1 - mu * mu, 0)); return { v: [Math.sin(az) * c, Math.cos(az) * c, mu], el: Math.asin(mu) / D2R, az }; };
// the air lifts what stands near the horizon, by half a degree at most (Bennett 1982), less from high up
const lift = q => { if (q.el < -2) return q; const e = Math.max(q.el, -1), el = q.el + 1.02 / Math.tan((e + 10.3 / (e + 5.11)) * D2R) / 60 * Math.exp(-S.z / 8) * clamp(q.el + 2, 0, 1), c = Math.cos(el * D2R); return { ...q, v: [Math.sin(q.az) * c, Math.cos(q.az) * c, Math.sin(el * D2R)], el }; };
function sunAt(x, y, ms) {
  const [lat, lon, conv] = LCC.ll(x, y), D = ms / 864e5 + 2440587.5 - 2451545, g = (357.529 + .98560028 * D) * D2R, l = (280.46 + .98564736 * D + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * D2R, e = 23.437 * D2R, sd = Math.sin(e) * Math.sin(l);
  return lift(dirOf(lat, conv, (280.46061837 + 360.98564736629 * D + lon) * D2R - Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), sd, Math.sqrt(1 - sd * sd)));
}
function moonAt(x, y, ms) {
  const [lat, lon, conv] = LCC.ll(x, y), D = ms / 864e5 + 2440587.5 - 2451545, T = D / 36525, sn = q => Math.sin(q * D2R), cs = q => Math.cos(q * D2R);
  const l = 218.32 + 481267.881 * T + 6.29 * sn(135 + 477198.87 * T) - 1.27 * sn(259.3 - 413335.36 * T) + .66 * sn(235.7 + 890534.22 * T) + .21 * sn(269.9 + 954397.74 * T) - .19 * sn(357.5 + 35999.05 * T) - .11 * sn(186.5 + 966404.03 * T);
  const b = 5.13 * sn(93.3 + 483202.02 * T) + .28 * sn(228.2 + 960400.89 * T) - .28 * sn(318.3 + 6003.15 * T) - .17 * sn(217.6 - 407332.21 * T), g = 357.528 + .9856003 * D, ls = 280.46 + .9856474 * D + 1.915 * sn(g) + .02 * sn(2 * g);
  const L = cs(b) * cs(l), M = .9175 * cs(b) * sn(l) - .3978 * sn(b), N = .3978 * cs(b) * sn(l) + .9175 * sn(b), ha = (280.46061837 + 360.98564736629 * D + lon) * D2R - Math.atan2(M, L);
  const hp = .9508 + .0518 * cs(135 + 477198.87 * T) + .0095 * cs(259.3 - 413335.36 * T) + .0078 * cs(235.7 + 890534.22 * T) + .0028 * cs(269.9 + 954397.74 * T), q = dirOf(lat, conv, ha, N, Math.sqrt(1 - N * N));      // the moon is so near that it stands up to a degree lower for us than for the Earth's centre
  q.el -= hp * cs(q.el); const c = cs(q.el); q.v = [Math.sin(q.az) * c, Math.cos(q.az) * c, sn(q.el)]; return { ...lift(q), lit: (1 - cs(b) * cs(l - ls)) / 2, r: .2725 * hp * D2R };
}
// the light in use at a place and time. n = night strength (0 by day), kind: 0 sun, 1 moon, 2 neither
function lightAt(x, y, ms) {
  const s = sunAt(x, y, ms); if (s.el > (NS.on ? -4 : -9)) return { ...s, n: 0, kind: 0, sun: s.el };      // the glow after sunset lasts until the sun is 9 degrees down
  const m = moonAt(x, y, ms); if (NS.on) return starLight(x, y, ms, s, m); if (m.el > 3) return { ...m, n: .45 + .55 * m.lit * Math.min(1, m.el / 25), kind: 1, sun: s.el };
  const el = 42 * D2R, az = 2.4; return { v: [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)], el: 42, n: .36, kind: 2, sun: s.el };
}

// ---------- state. at = the place looked at when the eye is at the satellite (comparison), otherwise null
const S = { at: null, fr: null,  x: 0, y: 0, z: 3.1, yaw: 0, pitch: -.1, fov: 1, tgt: null, look: null, vx: 0, vy: 0, cut: 1, snap: 1 };
let G = null, CPU = null, ST = null, W = 0, H = 0, frameNo = 0, still = 0;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// The curve of the Earth. Radius: WGS84 at this latitude. Light bends a little in the air, and along a ray n * r * cos(angle to level) never changes
// (Bouguer), so the horizon at height h lies at cos(dip) = n0 R / (n (R + h)). A straight-line view of a slightly larger Earth, GE.r, shows exactly that dip.
const AIR = 2.77e-4, dens = z => z < 11 ? (1 - .022557 * z) ** 4.2559 : .2971 * Math.exp((11 - z) / 6.34);      // standard atmosphere
let GE = { r: RE_, k: 1, R: RE_ };
function earth(lat, z) {
  if (S.at) return GE = { r: RE_, k: 1, R: RE_ }; z = Math.max(z, .002); const q = 1 - .00669438 * Math.sin(lat * D2R) ** 2, R = 6378.137 * Math.sqrt(1 - .00669438) / q, n0 = 1 + AIR, n = 1 + AIR * dens(z);
  return GE = { r: z * n0 * R / (z * n + R * (n - n0)), k: LCC.k(lat), R };
}
const dip = z => { z = Math.max(z, .002); return 2 * Math.asin(Math.sqrt(z / (GE.r + z) / 2)); };      // how far the horizon sits below level
function horizon(z) {      // how far away the sea horizon is, following the bent ray, km
  let a = 0; const N = 48, n0 = 1 + AIR, R = GE.R; z = Math.max(z, .002); for (let i = 0; i < N; i++) { const u = (i + .5) / N, h = z * u * u, n = 1 + AIR * dens(h), r = R + h, c = (h * n + R * (n - n0)) / (n * r); a += (1 - c) / Math.sqrt(c * (2 - c)) / r * 2 * z * u / N; } return a * R;
}

// ---------- WebGL helpers
const cv = $('gl'), gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.__keep });
const prog = {}, R = {};
function mk(vs, fs, name) {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(name + ': ' + gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(name + ': ' + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); let unit = 0;
  for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(p, i), l = gl.getUniformLocation(p, q.name); const smp = q.type === gl.SAMPLER_2D || q.type === gl.SAMPLER_3D || q.type === gl.SAMPLER_2D_ARRAY; u[q.name] = { l, t: q.type, unit: smp ? unit++ : -1 }; }
  return { p, u };
}
function use(P, vals) {
  gl.useProgram(P.p);
  for (const k in vals) {
    const q = P.u[k]; if (!q) continue; const v = vals[k];
    switch (q.t) {
      case gl.SAMPLER_2D: case gl.SAMPLER_3D: case gl.SAMPLER_2D_ARRAY: gl.activeTexture(gl.TEXTURE0 + q.unit); gl.bindTexture(q.t === gl.SAMPLER_3D ? gl.TEXTURE_3D : q.t === gl.SAMPLER_2D ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY, v); gl.uniform1i(q.l, q.unit); break;
      case gl.INT: gl.uniform1i(q.l, v); break; case gl.FLOAT: gl.uniform1f(q.l, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(q.l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(q.l, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(q.l, v); break; case gl.FLOAT_MAT3: gl.uniformMatrix3fv(q.l, false, v); break;
    }
  }
}
function tex(w, h, ifmt, fmt, type, data, filt = gl.LINEAR, mips = false) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  if (data && data.width) gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, fmt, type, data); else gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data || null);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
}
const gray = im => tex(0, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, im, gl.LINEAR, true), colour = (im, m = true) => tex(0, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im, gl.LINEAR, m);
function layer(im) {      // a satellite cloud layer, ready for smooth lookups
  const w = im.width, h = im.height, src = tex(0, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, im, gl.NEAREST), t = gl.createTexture(), fb = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.R8, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, w, h); use(prog.spline, { uS: src }); gl.bindVertexArray(R.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.deleteFramebuffer(fb); gl.deleteTexture(src);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t;
}
function target(w, h, n = 1, depth = false) {
  const fb = gl.createFramebuffer(), t = []; gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  for (let i = 0; i < n; i++) { const q = tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null); t.push(q); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, q, 0); }
  let rb = null; if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
  gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return { fb, t, w, h, rb };
}
function drop(r) { if (!r) return; r.t.forEach(q => gl.deleteTexture(q)); if (r.rb) gl.deleteRenderbuffer(r.rb); gl.deleteFramebuffer(r.fb); }
function pass(P, to, vals, w, h) { gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(0, 0, w || to.w, h || to.h); use(P, vals); gl.bindVertexArray(R.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }

const phone = matchMedia('(pointer:coarse)').matches, Q = { dpr: 1.25, px: 2e5, steps: 110, k: .017, ds: .035, box: 9e4 }; let boxLim = 1;
function initGL() {
  if (!gl) throw Error('no-webgl2'); if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw Error('no-float');
  gl.getExtension('OES_texture_float_linear'); gl.disable(gl.DITHER); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  R.empty = gl.createVertexArray();
  for (const [k, v] of [['noise', 'quad'], ['spline', 'quad'], ['tlut', 'quad'], ['mlut', 'quad'], ['sky', 'quad'], ['shadow', 'quad'], ['cloud', 'quad'], ['resolve', 'quad'], ['land', 'landv'], ['back', 'quad'], ['geo', 'quad'], ['box', 'boxv'], ['boxsh', 'boxshv'], ['town', 'quad'], ['final', 'quad']]) prog[k] = mk(GLSL[v], GLSL[k], k);
  // noise volume, drawn slice by slice
  const N = 96; R.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, R.noise); gl.texStorage3D(gl.TEXTURE_3D, 6, gl.RGBA8, N, N, N);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, N, N); gl.bindVertexArray(R.empty);
  for (let z = 0; z < N; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, R.noise, 0, z); use(prog.noise, { uZ: (z + .5) / N, uSz: N }); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  gl.deleteFramebuffer(fb); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, R.noise); gl.generateMipmap(gl.TEXTURE_3D); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, q, gl.REPEAT);
  R.dry = tex(1, 1, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(2)); R.pal = tex(256, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, PAL, gl.NEAREST); R.tl = target(256, 48); R.ml = target(32, 24); R.sky = target(160, 256); R.shN = phone ? 1280 : 2048; R.sh = target(R.shN, R.shN);
  initGround(); try { initRoads(); } catch (e) { console.warn(e); RD.ok = false; }
  // land and sea mesh: rings around the eye, dense nearby
  const A = R.rings = phone ? 340 : 440, B = phone ? 300 : 400, v = new Float32Array((A + 1) * (B + 1) * 2), ix = new Uint32Array(A * B * 6); let o = 0;
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { v[o++] = i / A; v[o++] = j / B; } o = 0;
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j; ix[o++] = a; ix[o++] = a + 1; ix[o++] = a + B + 1; ix[o++] = a + 1; ix[o++] = a + B + 2; ix[o++] = a + B + 1; }
  R.mesh = gl.createVertexArray(); gl.bindVertexArray(R.mesh); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); R.nix = ix.length; gl.bindVertexArray(null);
}

// ---------- data
const DATA = 'data/', files = {}, scenes = {}; let got = 0;
async function grab(fn, note) {
  if (files[fn]) return files[fn];
  const r = await fetch(fn); if (!r.ok) throw Error('load ' + fn); let b;
  if (note && r.body && r.body.getReader) { const rd = r.body.getReader(), ch = []; for (; ;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); got += value.length; note(got); } b = new Blob(ch, { type: 'image/webp' }); } else { b = await r.blob(); }
  return files[fn] = b;
}
const bmp = b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).catch(() => createImageBitmap(b)), pic = async (fn, note) => bmp(await grab(fn, note));
function pixels(im, w, h, r) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); r ? x.drawImage(im, ...r, 0, 0, w, h) : x.drawImage(im, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) o[i] = d[i * 4]; return o; }
const half = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return v => { f[0] = v; const x = u[0], e = (x >> 23 & 255) - 112, m = x >> 13 & 1023; return e <= 0 ? 0 : (x >> 16 & 0x8000) | e << 10 | m; }; })();
function fieldTex(im, sc, x0, w, h) { const n = w * h, q = im ? pixels(im, w, h * 4, [x0, 0, w, h * 4]) : new Float32Array(n * 4).map((_, i) => [128, 128, 90, -15][i / n | 0]), fd = new Uint16Array(n * 4), F = new Float32Array(n * 4); for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) { const v = q[j * n + i] * sc[j]; F[i * 4 + j] = v; fd[i * 4 + j] = half(v); } return { F, w, h, fd }; }
function stack(...c) { const a = c[0]; const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA16F, a.w, a.h, c.length); c.forEach((q, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, a.w, a.h, 1, gl.RGBA, gl.HALF_FLOAT, q.fd)); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); return t; }
function packSnow(t, rgbImg, snImg, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(rgbImg, 0, 0, w, h); const im = x.getImageData(0, 0, w, h), d = im.data, s = pixels(snImg, w, h);
  for (let i = 0; i < s.length; i++) d[i * 4 + 3] = s[i] | 0;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D);
  return s;
}
async function loadSnow(dir = DATA) {
  if (!R.gndImg || !R.ogImg) return false;
  try {
    const [ks, ws, meta] = await Promise.all([
      pic(dir + 'snow.webp'), pic(dir + 'o_snow.webp'),
      fetch(dir + 'snow.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    CPU.snow = packSnow(R.gnd, R.gndImg, ks, 1280, 1152); packSnow(R.og, R.ogImg, ws, 1240, 1200);
    ks.close?.(); ws.close?.(); R.snowReady = 1; R.snowMeta = meta; still = 0; S.cut = 1;
    if (window.wake) wake(); if (window.ui) ui(); return true;
  } catch (e) { return false; }
}
const snowAt = (x, y) => CPU && CPU.snow ? samp(CPU.snow, 1280, 1152, x, y) / 255 : 0;
async function loadBase(note) {
  const [gi, ti, og, ot, li, lo] = await Promise.all(['ground', 'terrain', 'o_ground', 'o_terrain', 'lights', 'o_lights'].map(n => pic(DATA + n + '.webp', note)));
  R.gnd = colour(gi); R.dem = gray(ti); R.og = colour(og); R.od = gray(ot); R.nl = gray(li); R.onl = gray(lo); R.gndImg = gi; R.ogImg = og; R.snowReady = 0; CPU = { dem: pixels(ti, 1280, 1152), snow: null };
  loadSnow(DATA);
  fetch(TILE + 'tiles.json').then(r => r.json()).then(j => { IDX = { near: j.near, mid: new Set(j.mid), far: new Set(j.far) }; if (window.wake) wake(); }).catch(() => { });
}
// haze at the valley floor (ln of 1/km), height of that floor, and how far the two estimates may be off: visibility as a factor (ln), cloud base in km. Older images only have airports
function hazeTex(im, v, wide) {
  const w = wide ? 186 : 320, h = wide ? 180 : 288, t = fieldTex(im, [1 / 25, 1 / 100, 1 / 100, 1 / 200], wide ? 320 : 0, w, h); for (let i = 0; i < w * h; i++) {
    if (im) t.F[i * 4] -= 3; else { const x = wide ? -1710 + 20 * (i % w) : MAPX + 4 * (i % w) + 2, y = wide ? 1690 - 20 * (i / w | 0) : MAPY - 4 * (i / w | 0) - 2; let a = 1e-6 * Math.log(20), b = 1e-6; for (const r of v) { const q = Math.exp(-((r[0] - x) ** 2 + (r[1] - y) ** 2) / 12800) + 2e-4; a += q * Math.log(clamp(r[2], 4, 45)); b += q; } t.F[i * 4] = Math.log(3.912 / Math.exp(a / b) - .0136); t.F[i * 4 + 1] = 0; t.F[i * 4 + 2] = .7; t.F[i * 4 + 3] = .4; }
    t.fd[i * 4] = half(t.F[i * 4]); if (!im) t.fd[i * 4 + 1] = 0; } return t;
}
// two layers share one picture, one above the other
const part = async (b, w, h, k) => { try { return await createImageBitmap(b, 0, k * h, w, h, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); } catch (e) { const im = await bmp(b), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, k * h, w, h, 0, 0, w, h); return c; } };
async function loadTime(fr, note) {
  const k = fr.t; if (scenes[k]) return scenes[k];
  const d = JSON.parse(await (await grab(fr.j, note)).text()), wp = q => new Blob([b64(q)], { type: 'image/webp' }); delete files[fr.j]; fr.v = d.v.filter(r => Array.isArray(r) && r.length > 2 && r.every(Number.isFinite)); fr.day = d.day; const bc = wp(d.c), bo = wp(d.w), f = await bmp(wp(d.f)), sc = [1 / 50, 1 / 50, 1 / 15, 1 / 255], a = fieldTex(f, sc, 0, 320, 288), b = fieldTex(f, sc, 320, 186, 180), gx = d.g ? await bmp(wp(d.g)) : null, sx = [1 / 255, 1 / 255, 1 / 255, 1 / 15], xa = fieldTex(gx, sx, 0, 320, 288), xb = fieldTex(gx, sx, 320, 186, 180), hx = d.h ? await bmp(wp(d.h)) : null, ha = hazeTex(hx, fr.v, 0), hb = hazeTex(hx, fr.v, 1), s = { photo: await bmp(wp(d.m)), f: stack(a, xa, ha), F: a.F, fw: a.w, fh: a.h, of: stack(b, xb, hb), X: xa.F, Z: ha.F, sv: d.sv || [], sb: d.sb || [], top: 0 }; let im; if (gx && d.k && d.k[0]) s.ty = pixels(gx, 320, 288, [0, 1440, 320, 288]).map(v => Math.round(v / 20)); if (d.r) rainTex(s, await bmp(wp(d.r)), gx);
  im = await part(bc, 2560, 2304, 0); s.lo = layer(im); s.cl = pixels(im, 1280, 1152); im.close?.(); im = await part(bc, 2560, 2304, 1); s.hi = layer(im); s.ch = pixels(im, 640, 576); im.close?.();
  im = await part(bo, 1860, 1800, 0); s.ol = layer(im); im.close?.(); im = await part(bo, 1860, 1800, 1); s.oh = layer(im); im.close?.();
  for (const F of [a.F, b.F]) for (let i = 0; i < F.length; i += 4) s.top = Math.max(s.top, F[i + 1] * 1.1, F[i + 2]); s.top += .5;
  const ks = Object.keys(scenes).filter(q => scenes[q] !== G); if (ks.length >= 2) { const o = scenes[ks[0]];[o.lo, o.hi, o.f, o.ol, o.oh, o.of, o.rn, o.or, o.real].forEach(t => t && gl.deleteTexture(t)); o.photo.close?.(); delete scenes[ks[0]]; }
  return scenes[k] = s;
}
// radar: intensity code (255 = 160 mm/h) and share of snow; Korea at 1 km, East Asia at 4 km
const mmh = c => c < 5 ? 0 : (2 ** (c / 255 * 10.323) - 1) / 8, rBeta = (r, s) => r <= 0 ? 0 : lerp(.3113 * r ** .66, 3.827 * r ** .7776, s);
const RAIN = [[.05, 0, 200, 255], [.1, 0, 155, 245], [.5, 0, 74, 245], [1, 0, 255, 0], [2, 0, 190, 0], [3, 0, 140, 0], [4, 0, 90, 0], [5, 255, 255, 0], [6, 255, 220, 31], [7, 249, 205, 0], [8, 224, 185, 0], [9, 204, 170, 0], [10, 255, 102, 0], [15, 255, 50, 0], [20, 210, 0, 0], [25, 180, 0, 0], [30, 224, 169, 255], [40, 201, 105, 255], [50, 179, 41, 255], [60, 147, 0, 228], [70, 179, 180, 222], [90, 76, 78, 177], [110, 0, 3, 144], [150, 51, 51, 51]];      // KMA's own colours
const PAL = (() => { const p = new Uint8Array(1024); for (let i = 5; i < 256; i++) { const r = mmh(i); let k = 0; while (k < 23 && RAIN[k + 1][0] <= r) k++; p.set([...RAIN[k].slice(1), r < .1 ? 140 : 255], i * 4); } return p; })();
function rainTex(s, im, gx) {
  const one = (w, h, r, q) => { const a = pixels(im, w, h, r), b = pixels(gx, w, h, q), d = new Uint8Array(w * h * 2); for (let i = 0; i < a.length; i++) { d[2 * i] = a[i]; d[2 * i + 1] = b[i]; } return { a, b, t: tex(w, h, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, d, gl.LINEAR, true) }; };
  const A = one(1280, 1152, [0, 0, 1280, 1152], [0, 1152, 320, 288]), B = one(930, 900, [0, 1152, 930, 900], [320, 720, 186, 180]); s.rn = A.t; s.or = B.t; s.rc = A.a; s.rs = A.b; s.wet = []; for (let j = 0; j < 58; j++) for (let i = 0; i < 64; i++) { let m = 0; for (let y = 0; y < 20; y += 2) for (let x = 0; x < 20; x += 2) m = Math.max(m, A.a[Math.min(j * 20 + y, 1151) * 1280 + i * 20 + x]); if (m > 5) s.wet.push([MAPX + i * 20 + 10, MAPY - j * 20 - 10]); } s.far = B.a.some(v => v > 5);
}
const wetNear = (x, y, r) => !!G.rn && (r > 400 ? G.far : G.wet.some(q => Math.hypot(q[0] - x, q[1] - y) < r + 15)), rainAt = (x, y) => G.rn ? { r: mmh(samp(G.rc, 1280, 1152, x, y)), s: samp(G.rs, 1280, 1152, x, y) / 255 } : { r: 0, s: 0 };
function samp(a, w, h, x, y) { const u = clamp((x - MAPX) / MAPW * w - .5, 0, w - 1.001), v = clamp((MAPY - y) / MAPH * h - .5, 0, h - 1.001), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * w + i; return lerp(lerp(a[k], a[k + 1], p), lerp(a[k + w], a[k + w + 1], p), q); }
function field(x, y, F = G.F) { const w = G.fw, h = G.fh, u = clamp((x - MAPX) / MAPW * w - .5, 0, w - 1.01), v = clamp((MAPY - y) / MAPH * h - .5, 0, h - 1.01), i = u | 0, j = v | 0, p = u - i, q = v - j, k = (j * w + i) * 4, n = w * 4, o = []; for (let c = 0; c < 4; c++) o.push(lerp(lerp(F[k + c], F[k + 4 + c], p), lerp(F[k + n + c], F[k + n + 4 + c], p), q)); return o; }
const decV = v => (Math.exp(5.1985 * v / 255) - 1) / 2, demAt = (x, y) => { let g = fineAt(x, y); if (g == null) { const c = Math.max(0, (samp(CPU.dem, 1280, 1152, x, y) - 14) / 241); g = 2.75 * c * c; } return TW.k ? twLevel(x, y, g) : g; };
function around(x, y, r) { let a = 0, b = 0, t = 0, n = 0, th = 0, tl = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const v = samp(G.cl, 1280, 1152, x + i * r / 4, y + j * r / 4), w = samp(G.ch, 640, 576, x + i * r / 4, y + j * r / 4); a += v > 40; b += w > 28; t += 1 / (1 + .1125 * decV(v) + .08 * decV(w)); th += decV(w); tl += decV(v); n++; } return { lo: a / n, hi: b / n, T: t / n, th: th / n, tl: tl / n }; }

// ---------- light and haze for this place, time and height
let LT = null; const hzH = b => clamp(.5 / b, .1, 1), CLEAR = [3.912 / 65 - .0136, 1, 0];      // clear air: 65 km
// haze at this place: how thick at the valley floor (1/km), how deep, and the height of that floor
const hazeAt = (x, y) => { const q = field(x, y, G.Z), b = Math.exp(q[0]); return [b, hzH(b), q[1]]; };
function sunTrans(h, mu, hz) {      // colour of direct sunlight after the air above
  const BR = [5.802e-3, 13.558e-3, 33.1e-3], BO = [.65e-3, 1.881e-3, .085e-3], hk = sst(.06, .2, hz[0]), HZ = [lerp(.76, .87, hk), 1, lerp(1.34, 1.16, hk)]; if (h > 74) return [1, 1, 1]; const b = (RE_ + h) * mu, c = (h - 75) * (2 * RE_ + h + 75), L = -b + Math.sqrt(b * b - c), od = [0, 0, 0], N = 60;
  for (let i = 0; i < N; i++) { const t0 = L * (i / N) ** 2, t1 = L * ((i + 1) / N) ** 2, t = (t0 + t1) / 2, z = h + t * mu + t * t * (1 - mu * mu) / 2 / (RE_ + h); for (let k = 0; k < 3; k++) od[k] += (BR[k] * Math.exp(-z / 8) + HZ[k] * (hz[0] * Math.exp(-Math.max(z - hz[2], 0) / hz[1]) + .0035 * Math.exp(-z / 3)) + BO[k] * Math.max(0, 1 - Math.abs(z - 25) / 15)) * (t1 - t0); }
  return od.map(v => Math.exp(-v));
}
function visAt(x, y) { const [b, H, z] = hazeAt(x, y); return clamp(3.912 / (b * Math.exp(-Math.max(demAt(x, y) - z, 0) / H) + .0136), .04, 80); }      // at the ground of this place, without rain
// what the cloud in front of the sun or moon leaves of its beam: all. dry = 0 where it rains, T = share of all light that passes the upper cloud
function beam(x, y, z, f) {
  if (LT.kind === 2) return { all: 0, dry: 0, T: 1, b: 9 }; const v = LT.sun, m = Math.max(v[2], .05), kx = v[0] / m, ky = v[1] / m, ub = field(x, y, G.X)[3], b = ub < 0 ? f[2] - 1.3 : ub, hl = Math.max((f[0] + f[1]) / 2 - z, 0), hu = Math.max((b + f[2]) / 2 - z, 0), w = Math.max(m, .2), lo = z < f[1], hi = z < f[2] - .3; let a = 0, t = 0, r = 0, k = 0, g = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = x + i * .8, q = y + j * .8, tl = lo ? decV(samp(G.cl, 1280, 1152, p + kx * hl, q + ky * hl)) : 0, th = hi ? decV(samp(G.ch, 640, 576, p + kx * hu, q + ky * hu)) : 0; a += Math.exp(-.5 * (tl + th) / w) / 9; const s = (1.6 * tl + th) / m; k += Math.min(1, Math.exp((17 - s) / .9)) / 9; g += Math.min(1, Math.exp((14 - s) / 5)) / 9; t += 1 / (1 + .08 * th) / 9; }
  if (z < 3.3) r = sst(.1, 1, Math.max(rainAt(x, y).r, rainAt(x + kx * hl, y + ky * hl).r)); return { all: a * (1 - r) * (LT.n ? .4 : 1), dry: 1 - r, T: t, b, disc: LT.n ? 0 : 4 * k * (1 - r), glow: LT.n ? 0 : 2.6 * g * (1 - r) };      // the disc is 14,700 times as bright as its light spread evenly over the sky dome, so it can be seen through cloud that hides all else, up to a slant thickness of about 17 to 19, less through low water cloud (photo of 25 Dec 2026, sun 11.6 degrees high)
}
// light in the air under the low deck, by direction and distance, against the air around the eye. Under a low sun a broken deck shades most of the air below it (the dark band under the cloud bank to the north in photos of 27 Dec 2026, 15:47)
const AH = { v: new Float32Array(96), n: null, k: '' };
function underDeck(X, Y, zb, dz) {      // dz = depth of the deck: slanting light also meets the sides of its clouds
  const v = LT.sun, m = Math.max(v[2], .2), hl = zb * .7, ox = v[0] / m * hl, oy = v[1] / m * hl, T = (x, y) => { const a = decV(samp(G.cl, 1280, 1152, x + ox, y + oy)), b = decV(samp(G.ch, 640, 576, x + ox, y + oy)); return [1 / (1 + .1125 * a + .08 * b), Math.exp(-(.3 * a + .12 * b) / m)]; }, sl = 1 + clamp(dz / m * .5, 0, 1.5), key = [X / 2 | 0, Y / 2 | 0, S.fr.t, LT.el.toFixed(1)].join();
  if (key !== AH.k) { AH.k = key; const mean = (x, y, r) => { let s = 0, q = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const [a, b] = T(x + i * r, y + j * r); s += a; q += b; } return .5 * s / 25 + .5 * Math.pow(q / 25, sl); }, e = Math.max(mean(X, Y, 3), .06), o = new Float32Array(96), D = [3, 9, 20, 38], R = [.8, 1.6, 3, 5]; for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * Math.PI, s = Math.sin(a) * GE.k, c = Math.cos(a) * GE.k; for (let j = 0; j < 4; j++) o[i * 4 + j] = clamp(mean(X + s * D[j], Y + c * D[j], R[j]) / e, .35, 1.7); } AH.n = o; if (S.snap || S.cut) AH.v.set(o); }
  if (AH.n) for (let i = 0; i < 96; i++) AH.v[i] += (AH.n[i] - AH.v[i]) * (S.snap || S.cut ? 1 : .08); return AH.v;
}
const WIND = (() => { const a = 262 * D2R; return [Math.sin(a), Math.cos(a), Math.cos(a), -Math.sin(a)]; })();
function lightUp(force) {
  const X = S.at ? S.at[0] : S.x, Y = S.at ? S.at[1] : S.y, zz = S.at ? 20 : S.z, far = clamp(13 * zz, 330, 1350), s = lightAt(S.x, S.y, clock()), moved = LT ? Math.hypot(X - LT.bc[0], Y - LT.bc[1]) : 1e9;
  const first = force || !LT, hzT = S.haze === false ? CLEAR : hazeAt(X, Y), hz = first ? hzT : LT.hz.map((v, i) => i < 2 ? Math.exp(lerp(Math.log(v), Math.log(hzT[i]), .12)) : lerp(v, hzT[i], .12)); if (first) LT = { bc: [X, Y], far: 0, hzL: [0, 1, 0] };
  LT.sun = s.v; LT.el = s.el; LT.n = s.n; LT.kind = s.kind; const sh = lowSun(S.at ? lightAt(X, Y, clock()).v : s.v); LT.mu = sh[2]; LT.tint = s.n ? [.17 * s.n, .235 * s.n, .40 * s.n] : [1, 1, 1]; LT.hz = hz; const U = { uRE: [RE_, 1], uCam: [X, Y, S.z], uSun: LT.sun, uHaze: [hz[0], hz[1], 0, 1], uHg: [hz[2], 0], uAmbC: [.62, .84, 1.22] };
  if (first || Math.abs(hz[0] / LT.hzL[0] - 1) > .03 || Math.abs(hz[2] - LT.hzL[2]) > .01) { pass(prog.tlut, R.tl, U); pass(prog.mlut, R.ml, { ...U, uT: R.tl.t[0] }); LT.hzL = hz; R.skyZ = -1; }
  if (first || moved > LT.far * .13 || far > LT.far * 1.5 || far < LT.far / 1.6 || Math.abs(sh[0] - LT.sh[0]) + Math.abs(sh[1] - LT.sh[1]) + Math.abs(sh[2] - LT.sh[2]) > .008 && (!TM.play || performance.now() - (LT.at || 0) > 260)) { LT.at = performance.now(); LT.sh = sh; LT.bc = [X, Y]; LT.far = far; LT.bs = 1 / far; pass(prog.shadow, R.sh, { ...U, ...maps(), uSh: LT.sh, uBC: LT.bc, uBS: LT.bs, uBN: R.shN }); }
}
const lowSun = v => { const m = .055; if (v[2] >= m) return v; const c = Math.hypot(v[0], v[1]) || 1, k = Math.sqrt(1 - m * m) / c; return [v[0] * k, v[1] * k, m]; };      // shadows are drawn for a sun at least 3 degrees up
const maps = () => ({ uLo: G.lo, uHi: G.hi, uF: G.f, uOl: G.ol, uOh: G.oh, uOf: G.of, uRn: G.rn || R.dry, uOr: G.or || R.dry, uPal: R.pal, uN: R.noise, uWind: WIND, uTn: [TW.o[0], TW.o[1], TW.c, TW.s], uTz: [TW.z, TW.k] });

// ---------- camera and drawing
function basis() {
  const a = S.yaw, p = S.pitch, F = [Math.sin(a) * Math.cos(p), Math.cos(a) * Math.cos(p), Math.sin(p)], Rr = [Math.cos(a), -Math.sin(a), 0], U = [Rr[1] * F[2], -Rr[0] * F[2], Rr[0] * F[1] - Rr[1] * F[0]];
  const t = (S.at ? .8 : .7) * S.fov, as = W / H; return { F, R: Rr, U, tan: as > 1 ? [t, t / as] : [t * as, t], az: a };      // one lens at every height: 70 degrees on the long side, like a phone's main camera
}
function sizes() {
  const c = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, Q.dpr); W = Math.max(2, Math.round(c.width * dpr)); H = Math.max(2, Math.round(c.height * dpr)); cv.width = W; cv.height = H;
  [R.scene, R.cl, R.h0, R.h1, R.b0, R.b1].forEach(drop); const q = Math.min(.85, Math.sqrt(Q.px / (W * H))), w = Math.max(2, Math.round(W * q)), h = Math.max(2, Math.round(H * q)), hq = Math.min(1, q * 1.8), hw = Math.max(2, Math.round(W * hq)), hh = Math.max(2, Math.round(H * hq));
  R.scene = target(W, H, 1, true); R.b0 = target(W, H); R.b1 = target(W, H); R.cl = target(w, h, 2); R.h0 = target(hw, hh); R.h1 = target(hw, hh); S.cut = 1;
}
let prev = null;
const HAL = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
// share of windows that are lit, by the hour in Korea
// share of windows with a light, hour by hour. 17 and 18 h: from a photo of Cheongju, 26 Dec 2026 17:42
const LIT = [.30, .18, .11, .08, .08, .14, .28, .36, .32, .30, .30, .30, .30, .30, .30, .30, .30, .10, .20, .60, .62, .60, .52, .42];
function draw(split = 0) {
  if (!G || !W) return; earth(LCC.ll(S.x, S.y)[0], S.z); lightUp(false); const c = basis(), X = S.at ? S.at[0] : S.x, Y = S.at ? S.at[1] : S.y, f = field(X, Y), bare = bareNow(), nb = bare ? { lo: 0, hi: 0, T: 1, th: 0, tl: 0 } : around(X, Y, 14), cam = [S.x, S.y, S.z], agl = S.at ? 500 : Math.max(S.z - demAt(S.x, S.y), .01); frameNo++;
  if (!prev || S.cut) { prev = { ...c, cam: cam.slice() }; still = 0; }
  const mv = [cam[0] - prev.cam[0], cam[1] - prev.cam[1], cam[2] - prev.cam[2]], moved = Math.hypot(...mv) > 1e-5 || Math.abs(c.F[0] - prev.F[0]) + Math.abs(c.F[1] - prev.F[1]) + Math.abs(c.F[2] - prev.F[2]) > 1e-5 || Math.abs(c.tan[1] - prev.tan[1]) > 1e-5; still = moved ? 0 : still + 1;
  townStep(agl); ground(X, Y, S.at ? 30 : S.z); const rd = roadsStep(X, Y, agl); if (!S.at) wantBoxes(X, Y, S.z, agl);
  const Tc = lerp(1, clamp(nb.T, .1, 1), lerp(.25, 1, sst(-1, 12, LT.el))), shade = lerp(1, Tc, 1 - sst(f[0], f[1], S.z)), haze = [LT.hz[0], LT.hz[1], f[0], Tc], hz = -dip(S.z), aj = still > 1 ? [(HAL(still % 64 + 1, 2) - .5) * 2 / W, (HAL(still % 64 + 1, 3) - .5) * 2 / H] : [0, 0];
  const dusk = LT.n ? 1 : .8 * (1 - sst(-2, 3, LT.el)), el = LT.tint.map(v => dusk / v / (S.ex || 4)), em = el.map((v, i) => v * [1, .66, .34][i] * (LT.n ? 1 : 1 - sst(-8.6, -4, LT.el))), ms = clock(), hr = (ms / 36e5 + 9) % 24, lit = dusk * lerp(LIT[hr | 0], LIT[((hr | 0) + 1) % 24], hr % 1);      // town lights keep their own colour and brightness at night
  const bm = bare ? { all: 1, dry: 1, T: 1, b: 9 } : beam(X, Y, S.at ? 99 : S.z, f); bm.shut = S.at ? 0 : sst(.7, 1, Math.max(nb.lo * (1 - sst(f[0], f[1], S.z)), nb.hi * (1 - sst(bm.b, f[2], S.z)))); const sky = `${bm.all.toFixed(2)} ${bm.shut.toFixed(2)} ${bm.T.toFixed(2)} ${bm.b.toFixed(1)}`, mo = moonAt(S.x, S.y, ms), su = sunAt(S.x, S.y, ms); LT.bm = bm; LT.shade = shade; if (S.z > 25) haze[3] = lerp(haze[3], .85, sst(25, 60, S.z));
  const ak = LT.n || S.at || bare ? 0 : Math.max(f[0] - S.z, 0) * sst(0, .3, f[0] - S.z) * sst(-1, 3, LT.el), ah = underDeck(X, Y, f[0], f[1] - f[0]);
  const snOn = R.snowReady && S.snow !== false ? 1 : 0;
  const base = { 'uAh[0]': ah, uAk: [ak, LT.hz[0] + .0136], uCam: cam, uRE: [GE.r, GE.k], uSun: LT.sun, uHaze: haze, uHg: [LT.hz[2], S.haze === false ? 0 : 1], uDw: [LT.n || S.at ? 0 : (1 - sst(-1.8, 1.8, LT.el)) * (1 - sst(8, 30, S.z)), -LT.el], uBm: [bm.all, bm.shut, bm.b, bm.T], uDry: bm.dry, uAmbC: [.62, .84, 1.22], uT: R.tl.t[0], uSky: R.sky.t[0], uHz: hz, uGw: NS.on && NS.d && LT.n ? LT.tint.map(v => lerp(.22, 1, sst(.05, .35, S.fov)) / v / (S.ex || 4)) : [0, 0, 0], uFw: c.F, uRt: c.R, uUp: c.U, uTan: c.tan, uB: R.sh.t[0], uSh: LT.sh, uBC: LT.bc, uBS: LT.bs, uJ: aj, uNz: S.walk ? .00018 : clamp(agl * .12, .0008, 5), uPixS: 2 * c.tan[1] / H, uDem: R.dem, uOd: R.od, uG0: LVL[0].geo, uG1: LVL[1].geo, uW0: winU(LVL[0]), uW1: winU(LVL[1]), uW2: winU(LVL[2]), uEl: el, uLit: lit, uSnow: snOn, uRk: [!S.at && !bare && wetNear(X, Y, Math.min(170, GE.r * dip(S.z) * 1.1 + 30) * (S.z > 12 ? 4 : 1)) ? S.haze === false ? .15 : 1 : 0, !S.at && S.radar !== false && S.radar3 !== false && !NS.on ? 1 : 0, 3.3, 2 * c.tan[1] / H], ...maps() };
  if (Math.abs(R.skyZ - S.z) > Math.max(.004, S.z * .004) || Math.abs(R.skyS - haze[3]) > .01 || Math.abs(R.skyM - LT.sun[2]) > .002 || R.skyB !== sky) { R.skyB = sky; pass(prog.sky, R.sky, { ...base, uM: R.ml.t[0] }, 160, 192); R.skyZ = S.z; R.skyS = haze[3]; R.skyM = LT.sun[2]; }
  if (LT.n && !NS.d) loadSky().then(wake).catch(() => { }); const nt = LT.n && NS.d && !S.at ? skyNow() : null;      // the real stars are fetched when the first night comes
  const corner = Math.abs(S.pitch) + Math.atan(c.tan[1]), span = corner > 1.15 ? 2 * Math.PI : Math.min(2 * Math.PI, 2 * Math.atan(c.tan[0] / Math.max(.2, Math.cos(corner))) + .25), ra = Math.max(.12, S.z * .25), rm = (GE.r * dip(S.z) * 1.12 + 140) * GE.k;
  const towns = !S.at && agl < 28 && IDX, near = towns && agl < 5; if (near) boxShadows(S.x, S.y, base); base.uBh = R.shT; base.uSw = [SH.x, SH.y, 1 / SH.s, near ? 1 : 0];
  const tw = TW.k ? townDraw(c, aj, base.uNz, dusk > 0) : null;
  gl.bindFramebuffer(gl.FRAMEBUFFER, R.scene.fb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  // buildings first, then the land behind and between them
  S.nbox = 0; if (towns) {
    const reach = boxReach(agl, boxLim), half = Math.min(span / 2, Math.PI), l = cellsFor(S.x, S.y, reach, half < 1.5 ? [Math.sin(c.az), Math.cos(c.az), Math.cos(half)] : null); let n = 0; for (const q of l) n += q[5]; const want_ = clamp(boxLim * Math.sqrt(Q.box / Math.max(n, 1)), .22, 1); if (Math.abs(want_ - boxLim) > .03) { boxLim = lerp(boxLim, want_, want_ < boxLim ? .6 : .15); still = 0; }
    if (l.length) { gl.enable(gl.CULL_FACE); use(prog.box, { ...base, uGnd: R.gnd, uRd: rd ? RD.tex : R.none, 'uRw[0]': rd ? rd['uRw[0]'] : new Float32Array(16), uShop: rd ? 1 : 0 }); const P = prog.box; gl.bindVertexArray(R.box); for (const q of l) { gl.uniform4f(P.u.uCell.l, q[1], q[2], q[3], reach[q[0]]); gl.uniform2f(P.u.uRel.l, q[1] - S.x, q[2] - S.y); gl.bindBuffer(gl.ARRAY_BUFFER, q[6]); gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, q[4] * 8); gl.drawElementsInstanced(gl.TRIANGLES, 42, gl.UNSIGNED_BYTE, 0, q[5]); } gl.bindVertexArray(null); gl.disable(gl.CULL_FACE); S.nbox = n; }
  }
  if (tw) { use(prog.town, { ...base, uTa: tw.a, uTe: tw.e, uTs: tw.n, uTd: tw.z, uTm: tw.m, uWin: tw.winter, uSnow: snOn ? snowAt(TW.o[0], TW.o[1]) : 0, uRes: [W, H], uSeed: (frameNo * .61803398875) % 1 }); gl.bindVertexArray(R.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  if (rd) S.nprop = propsDraw(base, agl, lit);
  use(rd ? prog.land1 : prog.land, { ...base, ...(rd || {}), uHead: c.az, uSpan: span, uRing: [ra, Math.log(rm / ra + 1), R.rings], uC0: LVL[0].col, uC1: LVL[1].col, uC2: LVL[2].col, uGnd: R.gnd, uOg: R.og, uTc: S.z < f[0] ? nb.lo : nb.lo * .4 * (1 - sst(12, 30, S.z)), uNl: R.nl, uOnl: R.onl, uEm: em }); gl.bindVertexArray(R.mesh); gl.drawElements(gl.TRIANGLES, R.nix, gl.UNSIGNED_INT, 0); gl.disable(gl.DEPTH_TEST);
  // clouds. On another night they are not known, so the sky is drawn without them
  if (bare) { for (const t of [R.h0, R.h1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } } else {
  const n = frameNo % 32, jit = [HAL(n + 1, 2) - .5, HAL(n + 1, 3) - .5], res = [R.cl.w, R.cl.h];
  pass(prog.cloud, R.cl, { ...base, uScene: R.scene.t[0], uRes: res, uJit: jit, uPix: 2 * c.tan[1] / R.cl.h, uSeed: (frameNo * .61803398875) % 1, uK: Q.k, uDs: Q.ds, uTopZ: G.top, uSteps: Q.steps, uAg: .13, uNl: R.nl, uOnl: R.onl, uEm: em });
  const mix = S.cut ? 1 : still > 6 ? Math.max(.03, 1 / (still + 1)) : .16; [R.h0, R.h1] = [R.h1, R.h0];
  pass(prog.resolve, R.h1, { uC: R.cl.t[0], uD: R.cl.t[1], uHist: R.h0.t[0], uFw: c.F, uRt: c.R, uUp: c.U, uTan: c.tan, pFw: prev.F, pRt: prev.R, pUp: prev.U, pTan: prev.tan, uMove: mv, uRes: res, uOut: [R.h1.w, R.h1.h], uJit: jit, uMix: mix, uPad: .012 / (S.ex || 6) }); }
  prev = { ...c, cam: cam.slice() }; S.cut = 0;
  // exposure: the eye adapts only in part when it gets darker under cloud and in rain, and when it faces the sun
  const vl = LT.n || S.at ? 0 : nb.hi * Math.min(1, 2 * nb.th) * Math.exp(-nb.th / 6) * LT.bm.dry * (1 - sst(LT.bm.b, f[2], S.z)) * (1 - nb.lo), sd_ = S.at ? 0 : c.F[0] * LT.sun[0] + c.F[1] * LT.sun[1] + c.F[2] * LT.sun[2], cw = LT.n || S.at ? 0 : (1 - sst(.06, .2, LT.hz[0])) * (1 - sst(14, 28, LT.el)) * sst(2, 6, LT.el) * (1 - vl) * (1 - sst(3, 15, S.z)), wb = [(1 - .025 * vl) * Math.pow(.89, cw), Math.pow(.99, cw), (1 + .05 * vl) * Math.pow(1.15, cw)].map((v, i) => v * LT.tint[i]);      // cw: in very clear air under a low sun the eye takes part of its warm light for white, so the sky looks a deeper blue (photos of 27 Dec 2026, 15:47)
  //      // vl = under a veil of thin high cloud: only the sun-side sky is bright enough to stop down exposure (4-direction Cheongju photos, 30 Dec 2026)
  const mu = Math.max(LT.mu, .05), dk = base.uDw[0], ex0 = (1 - lerp(.02, .34, sst(-.15, .85, sd_)) * vl) * 2.62 / (mu * .62 + .055) * Math.pow(1 / shade, LT.n ? .08 : .27) * (1 - .4 * sst(.05, 6, rainAt(X, Y).r) * (1 - sst(f[0], f[1], S.z))) * (1 - Math.max(.60 * (1 - .12 * vl) * Math.sqrt(LT.bm.all), .58 * vl) * sst(.28, 1, sd_) * (S.at ? 0 : 1)) * (1 - .18 * sst(.78, .99, sd_) * Math.sqrt(LT.bm.all) * (S.at ? 0 : 1)) * Math.min(lerp(1, .82, sst(12, 60, S.z)), lerp(1, .86, Math.max(nb.lo * sst(f[1] - .5, f[1] + 1, S.z), nb.hi * sst(f[2] - 1, f[2] + .5, S.z)))) * (LT.sun[2] < .05 && !LT.n ? lerp(1.7, 1, sst(-.06, .05, LT.sun[2])) : 1), ex = lerp(ex0, 27.8 * Math.pow(clamp(ex0 / 27.8, .6, 1.6), .2), dk);      // after sunset the glow sets the exposure, as in the photo it was measured in
  const gz = LT.n || S.at ? 0 : LT.bm.all * (1 - Math.min(.88, 1.45 * vl)) * sst(-.02, .04, LT.sun[2]); S.gz = S.gz != null && !S.snap ? lerp(S.gz, gz, .08) : gz;      // how strongly a bare sun is held back (relaxed under cirrus veil so ice aureole glows)
  S.ex = S.ex && !S.snap ? lerp(S.ex, ex, .08) : ex; S.snap = 0;
  // sky behind the land, averaged over many slightly shifted pictures while the view stands still
  [R.b0, R.b1] = [R.b1, R.b0]; pass(prog.back, R.b1, { ...base, uScene: R.scene.t[0], uPrev: R.b0.t[0], uRes: [W, H], uSC: sunTrans(S.z, mu, LT.hz).map(v => v * (LT.n ? 1 : sst(-.9, -.2, LT.el + dip(S.z) / D2R))), uExp: S.ex, uTint: LT.tint, uNight: LT.n ? 1 : 0, uMoon: LT.kind, uMo: [...mo.v, mo.el > -1.5 && !S.at ? mo.r : 0], uSs: su.v, uSeed: (frameNo * .61803398875) % 1, uMix: still > 1 ? 1 / still : 1, uMk: NS.on && NS.zm && nt && nt.Z ? [1, lerp(1.35, 2.5, sst(.08, .3, S.fov)), lerp(NS.pick && NS.pick.t === 'moon' ? .07 : .7, 1, sst(.05, .35, S.fov))] : [0, 2.5, 1], uMf: R.face || R.dry, ...(nt && nt.Z ? { uM1: turn(nt.M, nt.Z.moon[0]), uM2: turn(nt.M, nt.Z.moon[1]), uM3: turn(nt.M, nt.Z.moon[2]) } : {}), ...(nt ? { uMw: R.mw, uMx: nt.M[0], uMy: nt.M[1], uMz: nt.M[2], uMg: [NS.on ? .027 : .05, Math.max(nt.N.k, 0)] } : { uMw: R.dry, uMg: [0, 0] }) }); if (nt) starDraw(R.b1, base, still > 1 ? 1 / still : 1);
  pass(prog.final, null, { ...base, uC: R.h1.t[0], uBack: R.b1.t[0], uReal: G.real || R.gnd, uRes: [W, H], uExp: S.ex, uGl: S.gz > .005 ? S.gz : 0, uSplit: split, uTint: wb, ...(() => { const c = bm.glow > .02 ? sunTrans(S.z, mu, LT.hz) : [0, 0, 0]; return { uDk: c.map(v => v * bm.disc), uDg: c.map(v => c[1] > 0 ? bm.glow * lerp(1, v / c[1], .25) : 0) }; })(), uMv: still > 2 ? 0 : 1 }, W, H); if (nt) { figDraw(base); discDraw(base); } S.nb = nb; S.f = f;
}

// ---------- free movement. sx, sy = push to the right / ahead (-1..1), sz = up / down
const speed = z => .10 + .11 * z;          // km per second: gentle near the ground, fast high up
function place(x, y, walk = false) { S.orb = S.fly = null; S.walk = walk; S.x = clamp(x, MAPX + MARGIN, MAPX + MAPW - MARGIN); S.y = clamp(y, MAPY - MAPH + MARGIN, MAPY - MARGIN); S.z = Math.max(S.z, floorAt(S.x, S.y)); if (S.tgt != null) S.tgt = Math.max(S.tgt, S.z); S.cut = 1; S.snap = 1; prev = null; lightUp(true); }
function step(dt, sx, sy, sz) {
  const k = 1 - Math.exp(-dt * 7), town = inTown(S.x, S.y), g = floorAt(S.x, S.y), up = Math.max(S.z - g, 0), v = S.walk ? .0052 : town ? Math.min(speed(S.z), .007 + 1.1 * up) : speed(S.z); S.vx = lerp(S.vx, sx, k); S.vy = lerp(S.vy, sy, k); if (Math.abs(S.vx) + Math.abs(S.vy) < .002) S.vx = S.vy = 0; if (sx || sy || sz || S.drag) S.orb = S.fly = null;
  if (S.fly) flyStep(dt); else if (S.orb) orbStep();
  if (S.vx || S.vy) { const s = Math.sin(S.yaw), c = Math.cos(S.yaw), dx = (s * S.vy + c * S.vx) * v * dt, dy = (c * S.vy - s * S.vx) * v * dt, X = clamp(S.x + dx, MAPX + MARGIN, MAPX + MAPW - MARGIN), Y = clamp(S.y + dy, MAPY - MAPH + MARGIN, MAPY - MARGIN); const wall = town ? walled : S.walk && !solid(S.x, S.y) ? solid : null; if (!wall || !wall(X, Y)) { S.x = X; S.y = Y; } else if (!wall(X, S.y)) S.x = X; else if (!wall(S.x, Y)) S.y = Y; }      // walls stop you, and you slide along them
  if (S.walk && (sz > 0 || S.tgt != null && S.tgt > S.z + .01)) S.walk = false; if (S.walk && !S.fly) { const h = floorAt(S.x, S.y); S.tgt = null; S.z = Math.abs(S.z - h) < .004 ? lerp(S.z, h, 1 - Math.exp(-dt * 9)) : h; }
  if (sz && !S.walk) { S.tgt = null; S.z += sz * (town ? Math.min(.06 + .5 * S.z, .004 + .9 * up) : .06 + .5 * S.z) * dt; }
  if (S.tgt != null) { const a = Math.log(S.z + .3), b = Math.log(S.tgt + .3), q = a + (b - a) * (1 - Math.exp(-dt * 5)); S.z = Math.exp(q) - .3; if (Math.abs(b - a) < (town ? .0002 : .0012)) { S.z = S.tgt; if (!S.drag) S.tgt = null; } }
  if (S.zt) { S.fov = Math.exp(lerp(Math.log(S.fov), Math.log(S.zt), 1 - Math.exp(-dt * 4))); if (Math.abs(S.fov / S.zt - 1) < .01) { S.fov = S.zt; S.zt = 0; } } if (NS.lock) follow_();
  if (!S.fly && !S.walk) S.z = clamp(S.z, floorAt(S.x, S.y), ZTOP); if (S.turn != null) { const d = Math.atan2(Math.sin(S.turn - S.yaw), Math.cos(S.turn - S.yaw)); S.yaw += d * (1 - Math.exp(-dt * 6)); if (Math.abs(d) < .003) { S.yaw = S.turn; S.turn = null; } } if (S.look != null) { const d = S.look - S.pitch; S.pitch += d * (1 - Math.exp(-dt * 5)); if (Math.abs(d) < .003) S.look = null; }
}
// around a point: orb = { x, y, z, r } in km
function orbStep() { const o = S.orb; for (let i = 0; i < 12; i++) { const c = Math.cos(S.pitch), z = o.z - Math.sin(S.pitch) * o.r, x = o.x - Math.sin(S.yaw) * c * o.r * GE.k, y = o.y - Math.cos(S.yaw) * c * o.r * GE.k; if (z >= floorAt(x, y) || i === 11) { S.x = x; S.y = y; S.z = Math.max(z, floorAt(x, y)); return; } S.pitch -= .02; } }
// a short flight between two views that are close together
function flyStep(dt) { const f = S.fly, a = f.a, b = f.b; f.t = Math.min(1, f.t + dt / f.d); const k = f.t * f.t * (3 - 2 * f.t), hop = Math.sin(Math.PI * f.t) * f.hop; S.x = lerp(a.x, b.x, k); S.y = lerp(a.y, b.y, k); S.z = Math.max(lerp(a.z, b.z, k) + hop, f.t < 1 ? 0 : floorAt(S.x, S.y)); S.pitch = lerp(a.pitch, b.pitch, k); S.yaw = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * k; S.fov = lerp(a.fov, b.fov, k); if (f.t >= 1) { S.fly = null; S.orb = b.orb || null; } }
function flyTo(q) {      // q: x, y, z, yaw, pitch, fov, orb
  S.look = S.turn = S.tgt = null; const d = Math.hypot(q.x - S.x, q.y - S.y); S.vx = S.vy = 0; if (d > 14 || d > .002 && S.z > 6 || still_()) { S.z = q.z; place(q.x, q.y, !!q.walk); S.z = Math.max(q.z, floorAt(q.x, q.y)); S.yaw = q.yaw; S.pitch = q.pitch; S.fov = q.fov || 1; S.orb = q.orb || null; } else { S.walk = !!q.walk; S.orb = null; S.fly = { a: { x: S.x, y: S.y, z: S.z, yaw: S.yaw, pitch: S.pitch, fov: S.fov }, b: { fov: 1, ...q }, t: 0, d: clamp(.9 + d * .35, .9, 3), hop: Math.min(d * .12, .35) }; } wake();
}
