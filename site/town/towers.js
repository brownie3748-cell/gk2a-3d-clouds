// Detailed apartment towers: Hanbit Village complexes 9 and 4 (Lotte Castle) and 5, and Haesol Village complex 7.
// Footprints are mapped. Façade rhythm, colours, stepped roofs, roof boxes and gable numbers follow the photos; sides no photo shows repeat the same rhythm.
import * as THREE from '../lib/three.module.min.js';
import { Mesher, hex, mul, hash, canvas, tex, uni, confGLSL } from './geo.js';

const C = {
  white: hex('#dddadd'), pale: hex('#d5d1d3'), mauve: hex('#c9bfbe'), shade: hex('#b7aeae'), rust: hex('#a46c5b'), salmon: hex('#c0988e'), cap: hex('#6f4438'),
  tan: hex('#c79a7d'), core: hex('#aeadb2'), rail: hex('#8d8f94'), stone: hex('#d9d1c7'), cream: hex('#e8e3da'), stoneD: hex('#b9aea2'), brick: hex('#83483a'), dark: hex('#4b4643'), roof: hex('#9a9c9a'), base: hex('#8f8781'),
  gable: hex('#d9d8d8'), gstrip: hex('#b4b0b2'), cream7: hex('#dedad2'), lilac: hex('#bcb7ba'), teal: hex('#86aab6'), tealD: hex('#6f97a5'), corn: hex('#6d6866'), cap7: hex('#45464c')
};
// window types: [width, height, sill height above floor]
export const WIN = { W: [1.7, 1.35, 1.0], BB: [2.0, 1.95, .45], B: [3.3, 1.75, .75], s: [.62, .62, 1.6], s2: [.85, .85, 1.45], T: [1.15, 2.2, .3], N: [.8, 1.7, .7], v: [1.0, .34, 1.7] };
const TYPES = Object.keys(WIN);

function windowAtlas() {
  const c = canvas(1024, 1024), g = c.getContext('2d'), w = 256, h = 128;
  TYPES.forEach((t, r) => {
    for (let k = 0; k < 4; k++) {
      const x = k * w, y = r * h, R = (a, b, cc, d, f) => { g.fillStyle = f; g.fillRect(x + a * w, y + b * h, cc * w, d * h); };
      const gl = g.createLinearGradient(0, y, 0, y + h), tint = [['#3f5c62', '#1b2a30'], ['#30464e', '#141f25'], ['#4d6c6f', '#22343a'], ['#27373d', '#10181d']][k];
      if (t === 'v') { R(0, 0, 1, 1, '#8f8783'); for (let j = 0; j < 4; j++) R(.04, .1 + j * .22, .92, .1, '#4f4845'); continue; }
      gl.addColorStop(0, tint[0]); gl.addColorStop(1, tint[1]); g.fillStyle = gl; g.fillRect(x, y, w, h);
      if (k === 0) { R(.05, .06, .3, .6, 'rgba(226,220,206,.22)'); }                      // curtain
      if (k === 2) { R(.55, .06, .4, .85, 'rgba(232,229,220,.25)'); }                     // blind
      g.fillStyle = 'rgba(190,215,232,.08)'; g.beginPath(); g.moveTo(x + w * .1, y + h); g.lineTo(x + w * .45, y); g.lineTo(x + w * .7, y); g.lineTo(x + w * .35, y + h); g.fill();
      const fx = .05 * Math.min(1.4, 1.7 / WIN[t][0]), fy = .06 * Math.min(1.5, 1.6 / WIN[t][1]), F = t === 'T' || t === 'N' ? '#4b484a' : '#cfced0';
      R(0, 0, 1, fy, F); R(0, 1 - fy, 1, fy, F); R(0, 0, fx, 1, F); R(1 - fx, 0, fx, 1, F);
      if (t === 'B') { R(.33, 0, .02, 1, F); R(.65, 0, .02, 1, F); R(0, .3, 1, .03, F); } else if (t !== 's' ) R(.5 - fx / 2, 0, fx, 1, F);
      if (t === 'T') for (let j = 1; j < 4; j++) R(0, j / 4, 1, .025, F);
      if (t === 'BB' || t === 'B') { const y0 = t === 'B' ? .62 : .6; R(0, y0, 1, .03, '#777b7c'); for (let j = 0; j < 26; j++) R(j / 26, y0, .009, 1 - y0 - fy, 'rgba(120,125,126,.85)'); }
    }
  });
  return tex(c, { generateMipmaps: true });
}

// Façade programmes, written left to right as seen from outside: [width, out, colour, windows, options]
// windows: list of [type, offset 0..1]; a = accent strip (rust on the top 3 floors, salmon on the next 2)
const P9 = {
  living: [
    [3.1, .55, 'mauve', [['s', .3], ['s', .72]], { a: 1 }], [1.5, -.2, 'shade', [['N', .5]]], [1.5, 0, 'white', [['s2', .5]]], [1.3, 0, 'white', [['N', .5]]],
    [3.7, .3, 'white', [['B', .5]], { t: 1 }], [2.1, 0, 'white', [['W', .5]]], [2.5, 0, 'white', [['W', .5]]], [1.0, 0, 'white', []]],
  livingEnd: [[1.3, 0, 'white', []], [2.2, 0, 'white', [['W', .5]]], [3.8, .3, 'white', [['B', .5]], { t: 1 }], [2.3, 0, 'white', [['W', .5]]], [2.2, .5, 'mauve', [], { a: 1 }]],
  endA: [[1.1, .3, 'mauve', [], { a: 1 }], [1.7, -.1, 'white', [['T', .5]]], [1.2, 0, 'white', [['s', .5]]], [2.9, .5, 'mauve', [['v', .5]], { a: 1 }], [1.9, .15, 'white', [['W', .5]]], [1.9, -.05, 'white', [['W', .5]]], [.5, -.3, 'shade', []]],
  endB: [[1.0, .3, 'mauve', [], { a: 1 }], [1.9, 0, 'white', [['s', .72]]], [3.0, .5, 'mauve', [['v', .5]], { a: 1 }], [1.9, 0, 'white', [['W', .5]]], [1.9, 0, 'white', [['W', .5]]], [.6, -.1, 'mauve', []]],
  inner: [[3.6, -.1, 'mauve', []], [1.5, 0, 'shade', [['N', .5]]], [4.4, .5, 'mauve', [['v', .42], ['s', .82]], { a: 1 }]],
  innerEnd: [[1.8, 0, 'pale', [['T', .5]]], [2.0, 0, 'pale', [['s', .35]]], [.9, .1, 'pale', [], { m: 1 }]],
  rear: [[2.1, 0, 'white', [['W', .5]]], [2.1, 0, 'white', [['W', .5]]], [2.9, .45, 'mauve', [['v', .5]], { a: 1 }], [1.6, 0, 'pale', [['T', .5]]], [2.0, 0, 'white', [['s', .5]]]],
  // blank gable with the tower number, grey side strips and one rust band (second photo)
  gable: [[1.9, .04, 'gable', [], { w: 1 }], [6.2, 0, 'gable', []], [1.8, .04, 'gable', [], { w: 1 }]],
  // courtyard side seen in the second photo: windows, louvre strip, lift core, accent strip, louvre strip
  court: [[1.0, 0, 'white', []], [2.4, 0, 'white', [['W', .45]]], [1.3, -.05, 'shade', [['T', .5]]], [2.6, 0, 'white', [['W', .5]]], [6.9, 0, 'mauve', []], [1.2, 0, 'white', [['W', .5]]], [5.0, .45, 'mauve', [['v', .4], ['s', .8]], { a: 1 }], [1.6, 0, 'white', [['T', .5]]], [2.1, 0, 'white', [['s2', .5]]], [3.1, 0, 'mauve', []]]
};
// Haesol Village complex 7: cream walls, lilac core, teal strip, dark cornice lines and roof caps (fourth photo)
const P7 = {
  living: [[1.0, 0, 'cream7', []], [3.6, .3, 'cream7', [['B', .5]]], [2.4, 0, 'cream7', [['W', .5]]], [3.6, .3, 'cream7', [['B', .5]]], [1.1, -.15, 'lilac', [['N', .5]]], [2.4, 0, 'cream7', [['W', .5]]]],
  gable: [[1, 0, 'cream7', [], { co: 1 }]],
  court: [[2.4, 0, 'cream7', [['s2', .3], ['s2', .7]], { co: 1 }], [2.4, 0, 'cream7', [['W', .5]], { co: 1 }], [2.4, .1, 'cream7', [['s2', .3], ['s2', .7]], { co: 1 }], [1.9, -.1, 'lilac', [['s2', .5]], { te: 1 }], [2.6, .5, 'lilac', [], { te: 1 }], [2.2, 0, 'cream7', [['s2', .5]], { co: 1 }]]
};
// part of a programme between two distances, so one rhythm can run across a step in the roof
const cut = (prog, L, a, b) => { const k = L / prog.reduce((s, q) => s + q[0], 0), r = []; let u = 0; for (const q of prog) { const w = q[0] * k, lo = Math.max(u, a), hi = Math.min(u + w, b); if (hi - lo > .15) { const n = q.slice(); n[0] = hi - lo; if (hi - lo < w * .6) n[3] = []; r.push(n); } u += w; } return r; };
const P5 = {
  end: [[1.7, .25, 'stoneD', []], [2.3, 0, 'stone', [['BB', .5]]], [1.7, .1, 'stone', [['s2', .7]]], [1.9, .1, 'stone', [['s2', .5]]], [2.2, 0, 'stone', [['BB', .55]]], [2.4, 0, 'stone', [['BB', .5]]], [.8, .1, 'stone', []]],
  living: [
    [3.6, .5, 'cream', [['s2', .3], ['s2', .7]]], [1.3, -.3, 'stoneD', [['N', .5]]], [.9, 0, 'cream', [['s', .5]]], [3.7, .35, 'cream', [['B', .5]]], [1.4, -.2, 'stoneD', []],
    [4.4, .1, 'stone', [['BB', .27], ['BB', .75]], { k: 1 }], [1.2, .45, 'stone', [], { r: 1 }], [1.0, 0, 'cream', [['N', .5]]], [3.7, .35, 'cream', [['B', .5]]]],
  rear: [[2.2, 0, 'stone', [['W', .5]]], [1.7, 0, 'stone', [['s2', .5]]], [2.3, .3, 'stoneD', [], { r: 1 }], [2.2, 0, 'stone', [['W', .5]]], [1.6, 0, 'stoneD', [['N', .5]]]]
};

export function buildTowers(list) {
  const atlas = windowAtlas(), group = new THREE.Group(), towers = [];
  const wallMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  wallMat.onBeforeCompile = s => {
    s.uniforms.uConf = uni.uConf;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aW; varying vec4 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=aW;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vW; uniform float uConf;' + confGLSL).replace('#include <color_fragment>', `#include <color_fragment>
      if(vW.y>0.){ // floor joints, panel joints and rain streaks
        float f=vW.x/vW.y, w=fwidth(f), d=abs(fract(f+.5)-.5)*vW.y, a=1.-smoothstep(.02,.02+max(w*vW.y,.02),d);
        diffuseColor.rgb*=1.-.085*a*(1.-smoothstep(.04,.2,w));
        diffuseColor.rgb*=.93+.07*smoothstep(0.,26.,vW.x);
      }
      if(uConf>.5) diffuseColor.rgb=mix(confCol(vW.z),diffuseColor.rgb,.12);`);
  };
  const winMat = new THREE.MeshStandardMaterial({ map: atlas, roughness: .38, metalness: .0, envMapIntensity: .22, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  winMat.onBeforeCompile = s => { // after dusk a share of the rooms is lit
    s.uniforms.uNight = uni.uNight; s.uniforms.uLitR = uni.uLitR;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aL; varying float vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=aL;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vL; uniform float uNight,uLitR;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if(vL>=0.) totalEmissiveRadiance+=mix(vec3(1.,.66,.34),vec3(.92,.93,.86),fract(vL*37.))*uNight*step(vL,uLitR)*(.35+1.1*diffuseColor.g)*.95;`);
  };

  for (const t of list) {
    const M = new Mesher({ aW: 4 }), wins = [], signs = [], is5 = t.cx === '5', is7 = t.cx === '7', PX = is7 ? P7 : P9;
    const seen = ['901', '902', '903', '904', '905', '906', '907', '509', '510', '701', '710', '711', '719', '720'].includes(t.id);
    // floor height: 2.75 m for the Lotte Castle towers and 3.0 m for 509 come from fitting the window rows in the photo
    const hf = is5 ? (t.id === '509' ? 3.0 : 2.93) : 2.75, conf = seen ? 0 : 1;
    let lift = 1.2;

    const run = (A, B, prog, top, o = {}) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < .4) return;
      const d = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], n = [d[1], -d[0]], z0 = o.z0 || 0, cf = o.conf ?? conf;
      let secs = [], sum = 0;
      if (o.repeat) { let k = 0; while (sum < L - 1.2) { const s = prog[k++ % prog.length]; secs.push(s); sum += s[0]; } } else { secs = prog; sum = prog.reduce((a, s) => a + s[0], 0); }
      const k = L / sum; let u = 0, prev = 0;
      const ex = z => [z, hf, cf, 0], P = (s, q) => [A[0] + d[0] * s + n[0] * q, A[1] + d[1] * s + n[1] * q];
      const band = (a, b, q, y0, y1, col) => { if (y1 - y0 < .05) return; const p = P(a, q), r = P(b, q); M.wall(p[0], p[1], r[0], r[1], y0, y1, col, (_, z) => ex(z)); };
      for (const [w0, out, cn, wl, op0 = {}] of secs) {
        const op = op0.r && o.repeat && u < L * .45 ? {} : op0; // one brick strip per long side, as on 509
        const w = w0 * k, col = C[cn], nf = Math.floor((top - lift - .4) / hf), zf = j => lift + j * hf, zt = op.a ? top + .7 : top;
        const face = (a, b, q) => {
          if (op.a) { const y1 = zf(nf - 3), y2 = zf(nf - 5); band(a, b, q, z0, y2, col); band(a, b, q, y2, y1, C.salmon); band(a, b, q, y1, zt, C.rust); }
          else if (op.r) { const y = zf(nf - 7); band(a, b, q, z0, y, col); band(a, b, q, y, zt, C.brick); }
          else if (op.k) { const y = zf(nf - 5); band(a, b, q, z0, y, col); band(a, b, q, y, zt, mul(C.tan, 1.05)); }
          else if (op.m) { const y = zf(nf - 3), y2 = zf(nf - 4); band(a, b, q, z0, y2, col); band(a, b, q, y2, y, C.rust); band(a, b, q, y, zt, col); }
          else if (op.w) { const y0 = zf(nf - 6), y1 = zf(nf - 3), y2 = zf(nf - 2); band(a, b, q, z0, y0, col); band(a, b, q, y0, y1, C.gstrip); band(a, b, q, y1, y2, C.rust); band(a, b, q, y2, zt, C.gstrip); }
          else if (op.te) { const n0 = Math.round(nf * .52), n1 = Math.round(nf * .86); band(a, b, q, z0, zf(n0), col); for (let j = n0; j < n1; j += 2) band(a, b, q, zf(j), zf(Math.min(n1, j + 2)), (j >> 1) % 2 ? C.teal : C.tealD); band(a, b, q, zf(n1), zt, C.cream7); }
          else band(a, b, q, z0, zt, col);
          if (op.co) for (const j of [1, 2, 3]) band(a, b, q + .1, zf(nf - j) - .3, zf(nf - j), C.corn);
        };
        face(u, u + w, out);
        // returns on both sides so projections read as solid
        const side = (s, sgn) => { const a = P(s, Math.min(out, -.4)), b = P(s, out); const f = (y0, y1, c) => { if (y1 - y0 < .05) return; sgn > 0 ? M.wall(b[0], b[1], a[0], a[1], y0, y1, c, (_, z) => ex(z)) : M.wall(a[0], a[1], b[0], b[1], y0, y1, c, (_, z) => ex(z)); };
          if (op.a) { const y1 = zf(nf - 3), y2 = zf(nf - 5); f(z0, y2, col); f(y2, y1, C.salmon); f(y1, zt, C.rust); } else f(z0, zt, col); };
        side(u, -1); side(u + w, 1);
        const c = P(u + w / 2, out / 2 - .2); if (op.a || op.r) M.box(c[0], c[1], zt, zt + .35, w / 2 + .15, Math.abs(out / 2) + .5, Math.atan2(d[1], d[0]), C.cap, (_, z) => ex(0).map((v, i) => i === 1 ? 0 : v));
        for (const [ty, f] of wl) {
          const [ww, wh, sill] = WIN[ty], s = u + w * f, ws = Math.min(ww, w * .92 * (wl.length > 1 ? .5 : 1));
          for (let j = 0; j < nf; j++) {
            if (zf(j) < z0 - .5) continue;
            if (op.t && j >= nf - 5 && j < nf) { const p = P(s, 0); band(s - w * .5, s + w * .5, out + .012, zf(j) - .02, zf(j) + sill, C.tan); }
            const p = P(s, out + .03); wins.push(p[0], zf(j) + sill, p[1], n[0], n[1], TYPES.indexOf(ty), ws, wh);
          }
        }
        u += w; prev = out;
      }
    };
    const plainEx = (_, z) => [z, 0, conf, 0];
    const roof = (poly, top) => {
      M.cap(poly, top - .9, C.roof, () => [0, 0, conf, 0]);
      const n = poly.length; for (let j = 0; j < n; j++) { // parapet inner face and rail
        const a = poly[j], b = poly[(j + 1) % n]; M.wall(b[0], b[1], a[0], a[1], top - .9, top, C.pale, plainEx);
        M.beam([a[0], top + .55, a[1]], [b[0], top + .55, b[1]], .035, C.rail, plainEx);
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s < L; s += 2.4) { const x = a[0] + (b[0] - a[0]) * s / L, y = a[1] + (b[1] - a[1]) * s / L; M.beam([x, top, y], [x, top + .55, y], .03, C.rail, plainEx); }
      }
    };
    // roof crown: slab on short posts, so sky shows through the slots as in the photo
    const crown = (cx, cy, z, hx, hy, ang, col) => {
      const c = Math.cos(ang), s = Math.sin(ang), Q = (u, v) => [cx + u * c - v * s, cy + u * s + v * c];
      M.box(cx, cy, z + .95, z + 1.5, hx + .3, hy + .3, ang, mul(col, .82), plainEx);
      const nx = Math.max(2, Math.round(hx / .8)), ny = Math.max(2, Math.round(hy / .8));
      for (let a = 0; a <= nx; a++) for (const v of [-hy + .2, hy - .2]) { const p = Q(-hx + .2 + (2 * hx - .4) * a / nx, v); M.box(p[0], p[1], z, z + .95, .2, .2, ang, col, plainEx); }
      for (let a = 1; a < ny; a++) for (const u of [-hx + .2, hx - .2]) { const p = Q(u, -hy + .2 + (2 * hy - .4) * a / ny); M.box(p[0], p[1], z, z + .95, .2, .2, ang, col, plainEx); }
    };
    const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const p = t.p, n = p.length; let coreTop;
    const gableNo = (a, b, z, s = .42, txt = t.id) => signs.push({ a, b, z, text: txt, scale: s });

    if (n === 6) { // L plan: p[r] is the inner elbow
      let r = 0; for (let j = 0; j < 6; j++) { const a = p[(j + 5) % 6], b = p[j], c = p[(j + 1) % 6]; if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 0) r = j; }
      const [E, P0, P1, P2, P3, P4] = [0, 1, 2, 3, 4, 5].map(j => p[(r + j) % 6]);
      // roof steps measured on the photo (metres): north-east end, main, west end, top of the roof core
      const R = { 901: [66.6, 72.6, 69.5, 78], 902: [74.1, 80.5, 80.5, 87], 903: [80.9, 81, 80.7, 88.2], 904: [81.0, 81.2, 80.9, 88.6], 905: [68.9, 80.2, 80.4, 89], 906: [65.8, 80.4, 79.6, 86], 907: [79.6, 80.2, 79.8, 87] }[t.id]
        || (is7 ? [t.f * 2.75 + 1.2, t.f * 2.75 + 1.4, t.f * 2.75 - 7, t.f * 2.75 + 8] : [t.h - (t.f % 2 ? .6 : 3.3), t.h - .6, t.h - .9, t.h + 6.5]);
      const [hN, hM, hW, hC] = R; coreTop = hC;
      const l23 = len(P2, P3), l12 = len(P1, P2), cn = Math.min(12, l23 * .38), cw = Math.min(5, l12 * .2);
      const b3 = lerp(P3, P2, cn / l23), b4 = lerp(P4, E, Math.min(.8, cn / len(E, P4))), a1 = lerp(P1, P2, cw / l12), a0 = lerp(P0, E, Math.min(.8, cw / len(E, P0)));
      const eastConf = seen ? 0 : 1, hid = 1, inner = ['902', '903', '904'].includes(t.id) || (is7 && seen) ? 0 : 1, lE = len(E, P4), typeA = ['901', '902', '905', '906', '908', '910', '405', '407', '409', '411'].includes(t.id);
      run(P2, b3, PX.living, hM, { repeat: l23 - cn > 24, conf: eastConf }); run(b3, P3, is7 ? P7.living.slice(1, 5) : P9.livingEnd, hN, { conf: eastConf });
      run(P3, P4, is7 ? P7.gable : typeA ? P9.endA : P9.endB, hN, { conf: eastConf });
      { const s = len(P4, b4); run(P4, b4, cut(PX.court, lE, 0, s), hN, { conf: inner }); run(b4, E, cut(PX.court, lE, s, lE), hM, { conf: inner }); }
      run(E, a0, is7 ? P7.court.slice(1, 5) : P9.inner, hM, { conf: eastConf }); run(a0, P0, is7 ? P7.court.slice(0, 2) : P9.innerEnd, hW, { conf: eastConf });
      run(P0, P1, PX.gable, hW, { conf: inner }); run(P1, a1, is7 ? P7.living.slice(1, 4) : P9.livingEnd, hW, { conf: hid }); run(a1, P2, PX.living, hM, { repeat: l12 - cw > 24, conf: hid });
      const step = (a, b, lo, hi) => { if (hi > lo + .3) M.wall(a[0], a[1], b[0], b[1], lo - .9, hi, C.white, (_, z) => [z, hf, eastConf, 0]); };
      step(b3, b4, hN, hM); step(a0, a1, hW, hM);
      roof([b3, P3, P4, b4], hN); roof([P0, P1, a1, a0], hW); roof([a0, a1, P2, b3, b4, E], hM);
      // two lift and tank cores: one on the courtyard wall, one in the inner elbow (positions triangulated from two photos)
      const w = [P0[0] - E[0], P0[1] - E[1]], wl = Math.hypot(...w), wu = w.map(v => v / wl), mu = [(P4[0] - E[0]) / lE, (P4[1] - E[1]) / lE], ang = Math.atan2(mu[1], mu[0]);
      const Q = (m, o) => [E[0] + mu[0] * m + wu[0] * o, E[1] + mu[1] * m + wu[1] * o], cc7 = is7 ? C.lilac : C.core;
      const core = (m, o, hx, hy, top, face) => { const c = Q(m, o), z1 = top - 1.5; M.box(c[0], c[1], 0, z1, hx, hy, ang, cc7, (_, z) => [z, hf, inner, 0]);
        if (is7) { M.box(c[0], c[1], z1, z1 + .5, hx + .35, hy + .35, ang, C.corn, plainEx); M.box(c[0], c[1], z1 + .5, z1 + 1.5, hx * .8, hy * .75, ang, C.cap7, plainEx); } else crown(c[0], c[1], z1, hx, hy, ang, cc7);
        for (const [q, n, off] of face) for (let z = lift + .3; z < z1 - 3; z += hf) wins.push(q[0] + n[0] * .03, z + 1.4, q[1] + n[1] * .03, n[0], n[1], TYPES.indexOf('s2'), .95, .95); };
      const ma = lE * .635; core(ma, is7 ? 1.6 : 2.3, 3.2, 2.3, hC, [[Q(ma + .6, is7 ? 3.9 : 4.6), wu]]);
      core(.6, 2.2, 2.6, 3.0, hC, [[Q(3.2, 3.4), mu]]);
      const cc = lerp(lerp(P2, E, .5), lerp(b3, b4, .5), .62), ra = Math.atan2(P3[1] - P2[1], P3[0] - P2[0]);
      if (is7) { for (const [q, x, y, z] of [[lerp(lerp(b3, P3, .5), lerp(b4, P4, .5), .5), cn / 2 - .4, 3.6, hN], [lerp(lerp(P0, a0, .5), lerp(P1, a1, .5), .5), 3.6, cw / 2 - .3, hW], [cc, 5.5, 3.6, hM]]) { M.box(q[0], q[1], z - .9, z + .9, x, y, ra, C.corn, plainEx); M.box(q[0], q[1], z + .9, z + 1.7, x * .8, y * .75, ra, C.cap7, plainEx); }
        if (t.id === '710') signs.push({ a: P3, b: P4, z: hN - 7, text: 'LOTTE CASTLE', scale: .62, bg: '#55504e' }); gableNo(P3, P4, hN - (t.id === '710' ? 11.5 : 12.5), .46); if (t.id === '719') gableNo(P3, P4, hN - 9.2, .72, '해솔마을'); }
      else { crown(cc[0], cc[1], hM - .1, 3.4, 2.6, ra, C.pale); gableNo(P0, P1, 64.6, .66);
        if (t.id === '905' || t.id === '906') signs.push({ a: b3, b: b4, z: t.id === '905' ? 72.2 : 71.3, text: t.id === '905' ? 'LOTTE CASTLE' : '한빛마을' });
        if (t.id === '902') signs.push({ a: Q(-2.0, 5.25), b: Q(3.2, 5.25), z: hC - 6.5, text: '한빛마을', scale: .9, flip: 1 }); }
    } else { // complex 5 and compact towers
      const top = t.id === '509' ? 80.4 : t.h; lift = 1.5; const pr = is5 ? P5 : { end: P9.endA, living: P9.living, rear: P9.rear };
      for (let j = 0; j < n; j++) {
        const a = p[j], b = p[(j + 1) % n], L = len(a, b), ny = -(b[0] - a[0]) / L, nx = (b[1] - a[1]) / L, vis = seen && nx > .3;
        if (L < 6) run(a, b, [[L, 0, is5 ? 'stoneD' : 'pale', []]], top, { conf: vis ? 0 : 1 });
        else if (L < 15.5 && ny > 0) run(a, b, pr.end, top, { conf: vis ? 0 : 1 });
        else if (ny < 0) run(a, b, pr.living, top, { repeat: L > 29 || L < 20, conf: vis ? 0 : 1 });
        else run(a, b, pr.rear, top, { repeat: true, conf: vis ? 0 : 1 });
      }
      roof(p, top); let cx = 0, cy = 0; p.forEach(q => { cx += q[0] / n; cy += q[1] / n; }); const a = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]);
      M.box(cx, cy, top - .9, top + 4.4, 4.2, 3.4, a, C.stoneD, plainEx); crown(cx, cy, top + 4.4, 4.6, 3.8, a, C.dark); coreTop = top + 6;
      const o = lerp([cx, cy], p[Math.max(0, p.findIndex(q => q[1] === Math.min(...p.map(v => v[1]))))], .0); // dark pergola slabs over the ends
      for (const q of [lerp(p[0], [cx, cy], .35), lerp(p[Math.floor(n / 2)], [cx, cy], .35)]) crown(q[0], q[1], top + .5, 3, 2.4, a, C.dark);
    }

    const g = M.build(), mesh = new THREE.Mesh(g, wallMat); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    // all windows of one tower as a single mesh of textured quads
    const N = wins.length / 8, pos = new Float32Array(N * 12), nor = new Int8Array(N * 12), uv = new Float32Array(N * 8), lit = new Float32Array(N * 4), idx = new Uint32Array(N * 6);
    for (let k = 0; k < N; k++) {
      const [x, y, no, nx, ny, ty, w, h] = wins.slice(k * 8, k * 8 + 8), tx = -ny, tn = nx, hw = w / 2, v = Math.floor(hash(k * 1.7 + t.p[0][0], y) * 4);
      const q = [[-hw, 0], [hw, 0], [hw, h], [-hw, h]], u0 = v / 4 + .002, u1 = (v + 1) / 4 - .002, v1 = 1 - ty / 8 - .003, v0 = 1 - (ty + 1) / 8 + .003, U = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
      { const f = TYPES[ty], home = Math.floor(k * .37), r = f === 'v' || f === 'T' ? -1 : f === 's' || f === 's2' ? .35 + .65 * hash(k, 3) : hash(home, y * 3.1 + t.p[0][0]); lit.fill(r, k * 4, k * 4 + 4); }
      for (let c = 0; c < 4; c++) { pos.set([x + tx * q[c][0], y + q[c][1], -(no + tn * q[c][0])], k * 12 + c * 3); nor.set([nx * 127, 0, -ny * 127], k * 12 + c * 3); uv.set(U[c], k * 8 + c * 2); }
      idx.set([0, 1, 2, 0, 2, 3].map(i => i + k * 4), k * 6);
    }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); wg.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true)); wg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); wg.setAttribute('aL', new THREE.BufferAttribute(lit, 1)); wg.setIndex(new THREE.BufferAttribute(idx, 1)); wg.computeBoundingSphere();
    const wm = new THREE.Mesh(wg, winMat); wm.receiveShadow = true; group.add(wm);
    for (const s of signs) group.add(signMesh(s));
    const cx = p.reduce((a, q) => a + q[0] / n, 0), cy = p.reduce((a, q) => a + q[1] / n, 0);
    towers.push({ id: t.id, cx: t.cx, x: cx, y: cy, top: coreTop, wins: new Float32Array(wins), near: null, f: t.f });
  }
  return { group, towers, winMat, detail: nearDetail(group) };
}

function signMesh(s) { // plain lettering, not the brand's logo
  if (s.flip) [s.a, s.b] = [s.b, s.a];
  const two = s.text.includes(' '), c = canvas(512, two ? 256 : 160), g = c.getContext('2d'); if (s.bg) { g.fillStyle = s.bg; g.fillRect(0, 0, c.width, c.height); } g.fillStyle = s.bg ? '#e8e2da' : '#4a4543'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (two) { g.font = '700 104px Georgia, "Times New Roman", serif'; const [a, b] = s.text.split(' '); g.fillText(a, 256, 72, 480); g.fillText(b, 256, 186, 480); }
  else { const num = /^\d/.test(s.text); g.font = num ? '700 150px Arial, sans-serif' : '800 118px "Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif'; g.fillText(s.text, 256, 84, 490); }
  const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), w = L * (s.scale || .74), h = w * c.height / 512, d = [(s.b[0] - s.a[0]) / L, (s.b[1] - s.a[1]) / L], n = [d[1], -d[0]];
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex(c), transparent: !s.bg, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.position.set((s.a[0] + s.b[0]) / 2 + n[0] * .08, s.z + h / 2, -((s.a[1] + s.b[1]) / 2 + n[1] * .08)); m.rotation.y = Math.atan2(n[0], -n[1]); return m;
}

// Close-up level of detail: real frames, mullions, sills and railings, built only for towers near the viewer
function nearDetail(group) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), geos = TYPES.map(t => {
    const [w, h] = WIN[t], M = new Mesher(), F = t === 'T' || t === 'N' ? hex('#6a6766') : hex('#e6e5e2'), R = hex('#7d8182');
    const bar = (x0, x1, y0, y1, z0, z1, c) => { const a = [x0, y0], b = [x1, y1]; // box in local x (along), y (up), z (out)
      M.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c); M.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], c); M.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], c);
      M.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], c); M.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], c); };
    const e = .06, a = w / 2;
    if (t === 'v') { for (let j = 0; j < 4; j++) bar(-a, a, h * j / 4 + .02, h * j / 4 + .06, 0, .07, hex('#8f8783')); return M.build(); }
    bar(-a - .03, a + .03, -.07, .02, 0, .16, F); bar(-a, a, h - e, h, 0, .1, F); bar(-a, -a + e, 0, h, 0, .1, F); bar(a - e, a, 0, h, 0, .1, F);
    if (t === 'B') { bar(-a * .34 - .03, -a * .34 + .03, 0, h, 0, .08, F); bar(a * .32 - .03, a * .32 + .03, 0, h, 0, .08, F); bar(-a, a, h * .68, h * .68 + .05, 0, .08, F); } else if (t !== 's') bar(-.03, .03, 0, h, 0, .08, F);
    if (t === 'B' || t === 'BB') { bar(-a, a, h * .4, h * .4 + .05, .2, .25, R); bar(-a, a, .04, .08, .2, .25, R); const k = Math.round(w / .16); for (let j = 0; j <= k; j++) { const x = -a + w * j / k; M.quad([x - .012, .06, .23], [x + .012, .06, .23], [x + .012, h * .4, .23], [x - .012, h * .4, .23], [0, 0, 1], R); } bar(-a - .02, -a + .03, .04, h * .42, 0, .25, R); bar(a - .03, a + .02, .04, h * .42, 0, .25, R); }
    return M.build();
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
  const make = t => {
    const g = new THREE.Group(), by = TYPES.map(() => []); for (let k = 0; k < t.wins.length; k += 8) by[t.wins[k + 5]].push(k);
    by.forEach((l, ty) => { if (!l.length) return; const im = new THREE.InstancedMesh(geos[ty], mat, l.length);
      l.forEach((k, j) => { const w = t.wins; q.setFromAxisAngle(up, Math.atan2(w[k + 3], -w[k + 4])); m4.compose(P.set(w[k], w[k + 1], -w[k + 2]), q, S.set(w[k + 6] / WIN[TYPES[ty]][0], 1, 1)); im.setMatrixAt(j, m4); });
      im.computeBoundingSphere(); im.receiveShadow = true; g.add(im); });
    return g;
  };
  const live = [];
  const detail = (towers, x, y, h, max = 3) => { // returns true when something changed
    const want = towers.map(t => [Math.hypot(t.x - x, t.y - y, Math.max(0, h - t.top)), t]).filter(d => d[0] < 150).sort((a, b) => a[0] - b[0]).slice(0, max).map(d => d[1]); let ch = false;
    for (let j = live.length - 1; j >= 0; j--) if (!want.includes(live[j])) { const t = live[j]; group.remove(t.near); t.near.children.forEach(c => c.dispose()); t.near = null; live.splice(j, 1); ch = true; }
    for (const t of want) if (!t.near) { t.near = make(t); group.add(t.near); live.push(t); ch = true; }
    return ch;
  }; detail.mat = mat; return detail;
}
