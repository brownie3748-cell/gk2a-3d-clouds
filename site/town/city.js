// Everything around the detailed towers: ground, roads, water, 13,000 mapped buildings, hills and trees.
import * as THREE from '../lib/three.module.min.js';
import { Mesher, hex, mul, hash, unflat, canvas, tex, uni, confGLSL } from './geo.js';

const flat = (color, order, o = {}) => new THREE.MeshLambertMaterial({ color, depthTest: false, depthWrite: false, ...o, userData: { order } });
// ground layers are painted back to front, so they never flicker against each other
function layer(geo, mat, order) { const m = new THREE.Mesh(geo, mat); m.renderOrder = order; m.receiveShadow = true; m.matrixAutoUpdate = false; return m; }

// ribbon along a polyline with mitred joints; u = metres across, v = metres along
export function ribbon(M, pts, w, col, exf, y = () => 0, off = 0) {
  const n = pts.length; if (n < 2) return; let v = 0, s = M.count, tot = 0; for (let i = 1; i < n; i++) tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(n - 1, i + 1)];
    let d1 = [b[0] - a[0], b[1] - a[1]], d2 = [c[0] - b[0], c[1] - b[1]]; const l1 = Math.hypot(...d1), l2 = Math.hypot(...d2); v += l1;
    d1 = l1 ? d1.map(q => q / l1) : d2.map(q => q / (l2 || 1)); d2 = l2 ? d2.map(q => q / l2) : d1;
    let nx = -(d1[1] + d2[1]), ny = d1[0] + d2[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; const k = 1 / Math.max(.5, nx * -d1[1] + ny * d1[0]);
    for (const e of [1, -1]) { const o = (off + e * w / 2) * k; M.vert(b[0] + nx * o, y(v, tot), -(b[1] + ny * o), 0, 1, 0, col, exf && exf(e * w / 2, v, tot)); }
    if (i) { const q = s + i * 2; M.i.push(q - 2, q - 1, q, q, q - 1, q + 1); }
  }
}
const disc = (M, x, y, r, col, exf) => { const s = M.count; M.vert(x, 0, -y, 0, 1, 0, col, exf); for (let j = 0; j <= 10; j++) { const a = j / 10 * Math.PI * 2; M.vert(x + Math.cos(a) * r, 0, -(y + Math.sin(a) * r), 0, 1, 0, col, exf); if (j) M.i.push(s, s + j, s + j + 1); } };

export function buildGround(D, groundTex) {
  const G = new THREE.Group();
  groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = 8;
  const base = new THREE.PlaneGeometry(10000, 7500).rotateX(-Math.PI / 2).translate(-1000, 0, -750); G.add(layer(base, flat('#ffffff', -100, { map: groundTex }), -100));
  const col = { res: '#93a077', park: '#86a05c', grass: '#93a866', buffer: '#8b9a5a', school: '#c9b99a', pitch: '#a9764f', play: '#c98f5c', plaza: '#bdb6ab', rail: '#8b8479', water: '#4d6f7c' };
  const M = new Mesher(), W = new Mesher();
  for (const k of ['res', 'school', 'rail', 'park', 'grass', 'buffer', 'plaza', 'pitch', 'play']) for (const a of D.areas) if (a[0] === k) M.cap(unflat(a[2]), 0, hex(col[k]), null, a.slice(3).map(h => unflat(h)));
  for (const a of D.areas) if (a[0] === 'water') W.cap(unflat(a[2]), 0, hex(col.water), null, a.slice(3).map(h => unflat(h)));
  G.add(layer(M.build(), flat('#ffffff', -90, { vertexColors: true }), -90));
  G.add(layer(W.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .12, metalness: .1, envMapIntensity: 1, depthTest: false, depthWrite: false }), -89));

  // ---- roads
  const walk = new Mesher(), minor = new Mesher(), road = new Mesher({ aR: 4 }), up = new Mesher(), big = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];
  const cW = hex('#b5aca2'), cA = hex('#85868a'), cM = hex('#8b8a8b'), cP = hex('#a99a88'), cT = hex('#9c8b6c'), foot = ['footway', 'path', 'pedestrian', 'steps', 'cycleway'];
  const elevated = r => r[3] >= 2 && !foot.includes(r[0]);
  for (const r of D.roads) {
    const [cls, w, ow, lv, , f] = r, p = unflat(f); if (lv < 0) continue; let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (elevated(r) && L > 120) { // flyover: rises from the ground to about 7 m (height estimated)
      const q = []; for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), n = Math.ceil(d / 8); for (let j = 0; j < n; j++) q.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * j / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * j / n]); } q.push(p[p.length - 1]);
      const H = (v, t) => { const k = Math.min(1, Math.min(v, t - v) / (t * .36)); return 7.4 * k * k * (3 - 2 * k); };
      ribbon(up, q, w + 1.5, hex('#66696c'), null, H); let v = 0;
      for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / d * (w / 2 + .75), (b[0] - a[0]) / d * (w / 2 + .75)], h0 = H(v, L), h1 = H(v + d, L), c = hex('#7fa7a8'); v += d;
        for (const e of [1, -1]) { const A = [a[0] + n[0] * e, a[1] + n[1] * e], B = [b[0] + n[0] * e, b[1] + n[1] * e], lo = h => h > 5 ? h - 1.5 : 0, Q = [[A[0], lo(h0), -A[1]], [B[0], lo(h1), -B[1]], [B[0], h1 + .9, -B[1]], [A[0], h0 + .9, -A[1]]], nn = [n[0] * e / (w / 2 + .75), 0, -n[1] * e / (w / 2 + .75)]; up.quad(...Q, nn, c); up.quad(Q[1], Q[0], Q[3], Q[2], nn.map(z => -z), c); }
        if (h0 > 5 && i % 3 === 0) up.box(a[0], a[1], 0, h0 - 1.4, .8, w / 2 - .5, Math.atan2(b[1] - a[1], b[0] - a[0]), hex('#a8a49c')); }
      continue;
    }
    if (foot.includes(cls)) { ribbon(minor, p, w, cls === 'steps' ? cW : cP); continue; }
    if (cls === 'track') { ribbon(minor, p, w, cT); continue; }
    if (big.includes(cls)) {
      ribbon(walk, p, w + (cls === 'motorway' ? 2 : 6), cW); const ex = (u, v, t) => [u, v, t, ow ? w : -w];
      ribbon(road, p, w, cA, ex); for (const e of [p[0], p[p.length - 1]]) { disc(road, e[0], e[1], w / 2, cA, [0, 0, 0, w]); disc(walk, e[0], e[1], w / 2 + 2, cW); }
    } else { if (cls === 'residential') ribbon(walk, p, w + 3, cW); ribbon(road, p, w, cls === 'service' ? cM : hex('#7d7e81'), (u, v, t) => [u, v, t, cls === 'residential' ? -w : 0]); for (const e of [p[0], p[p.length - 1]]) disc(road, e[0], e[1], w / 2, cls === 'service' ? cM : hex('#7d7e81'), [0, 0, 0, 0]); }
  }
  G.add(layer(walk.build(), flat('#fff', -70, { vertexColors: true, side: 2 }), -70)); G.add(layer(minor.build(), flat('#fff', -69, { vertexColors: true, side: 2 }), -69));
  const rm = flat('#fff', -60, { vertexColors: true, side: 2 });
  rm.onBeforeCompile = s => { // lane paint is drawn in the shader so it stays crisp close up
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aR;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vR; float ln(float d,float w){float a=fwidth(d)*.8+.01;return 1.-smoothstep(w-a*.2,w+a,abs(d));}').replace('#include <color_fragment>', `#include <color_fragment>
      float W=abs(vR.w); float g=fract(sin(dot(floor(vR.xy*3.),vec2(12.9,78.2)))*43758.5); diffuseColor.rgb*=.97+.05*g*(1.-smoothstep(.1,.5,fwidth(vR.x)));
      if(W>6.5){ float fr=1.-smoothstep(.25,1.6,fwidth(vR.x)); float e=min(vR.y,vR.z-vR.y); float on=smoothstep(7.,8.,e)*fr;
        float lanes=max(1.,floor((vR.w>0.?W:W*.5)/3.05)); float x=vR.w>0.?vR.x+W*.5:abs(vR.x); float lw=(vR.w>0.?W:W*.5)/lanes; float k=floor(x/lw+.5);
        float m=(k>.5&&k<lanes-.5)?ln(x-k*lw,.075)*step(fract(vR.y/8.),.42):0.;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82),m*on*.9);
        float y=vR.w<0.?ln(abs(vR.x)-.14,.06):ln(vR.x-W*.5+.3,.07)*step(9.,W); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.42,.05),y*on*.9);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8),ln(abs(vR.x)-W*.5+.3,.07)*on*.75); }`);
  };
  G.add(layer(road.build(), rm, -60));
  const Z = new Mesher(), cZ = hex('#d9d9d4'); // zebra crossings
  for (const [k, x, y, a, w] of D.points) if (k === 'c' && w >= 6.5) { const n = Math.floor(w / .95), c = Math.cos(a), s = Math.sin(a); for (let j = 0; j < n; j++) { const o = -w / 2 + .5 + j * (w - 1) / Math.max(1, n - 1), P = (u, v) => [x + u * c - v * s, 0, -(y + u * s + v * c)]; Z.quad(P(-1.8, o - .23), P(1.8, o - .23), P(1.8, o + .23), P(-1.8, o + .23), [0, 1, 0], cZ); } }
  G.add(layer(Z.build(), flat('#fff', -50, { vertexColors: true, side: 2 }), -50));
  const um = new THREE.Mesh(up.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: 2 })); um.castShadow = um.receiveShadow = true; G.add(um);

  // ---- hills: elevation model, used only under forest because it predates the new town
  const H = D.hills, hp = [], hu = [], hi = [], at = (i, j) => H.h[j * H.nx + i] / 10, map = new Map();
  const id = (i, j) => { const k = j * H.nx + i; if (!map.has(k)) { const x = H.x0 + i * H.step, y = H.y0 + j * H.step; map.set(k, hp.length / 3); hp.push(x, at(i, j) - .4, -y); hu.push((x + 6000) / 10000, (y + 3000) / 7500); } return map.get(k); };
  for (let j = 0; j < H.ny - 1; j++) for (let i = 0; i < H.nx - 1; i++) if (Math.max(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)) > .4) { const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1); hi.push(a, b, c, a, c, d); }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); hg.setAttribute('uv', new THREE.Float32BufferAttribute(hu, 2)); hg.setIndex(hi); hg.computeVertexNormals();
  G.add(new THREE.Mesh(hg, new THREE.MeshLambertMaterial({ map: groundTex, color: '#dfe8d2' })));
  return G;
}
export const hillAt = (H, x, y) => { const u = (x - H.x0) / H.step, v = (y - H.y0) / H.step, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= H.nx - 1 || j >= H.ny - 1) return 0; const a = u - i, b = v - j, h = (p, q) => H.h[q * H.nx + p] / 10; return Math.max(0, (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b - .4); };

// ---- mapped buildings with generated façades
export function buildCity(D) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aF; attribute vec2 aG; varying vec4 vF; varying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=aF; vG=aG;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vF; varying vec2 vG; uniform float uConf,uNight,uLitR,uLitC; ${confGLSL}
      float hs(vec2 p){p=floor(p*200.+.5)/200.; vec3 q=fract(vec3(p.xyx)*.1031+.17); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z);}
      float bx(vec2 f,vec2 lo,vec2 hi,vec2 a){vec2 q=smoothstep(lo-a,lo+a,f)*(1.-smoothstep(hi-a,hi+a,f));return q.x*q.y;}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 nEm=vec3(0.); float kd=floor(vF.z+.5), sd=floor(vF.w*200.+.5)/200.; // rounded, so interpolation error cannot speckle the hashes
      if(kd>=0.){ vec2 cell=kd<.5?vec2(3.1,3.):kd<1.5?vec2(3.35,2.93):kd<2.5?vec2(3.0,4.2):kd<3.5?vec2(3.8,3.6):vec2(6.,4.);
        vec2 q=vec2(vF.x,vF.y-(kd<2.5&&kd>1.5?.6:.3))/cell, a=fwidth(q)*.7+.004, f=fract(q), id=floor(q); float fd=1.-smoothstep(.45,1.1,max(a.x,a.y)/.7); float r=hs(id+sd*91.);
        float top=step(vF.y+1.1,vG.x); vec3 glass=mix(vec3(.045,.075,.095),vec3(.12,.18,.21),r); glass=mix(glass,vec3(.42,.42,.38),step(.82,r)*.5);
        float m=0.; vec3 wall=diffuseColor.rgb;
        if(kd<.5) m=bx(f,vec2(.24,.32),vec2(.72,.74),a)*step(.25,hs(id+sd*17.));
        else if(kd<1.5){ float t=mod(id.x+floor(sd*7.),6.); vec2 lo=t<1.5?vec2(.08,.24):vec2(.24,.34), hi=t<1.5?vec2(.92,.86):vec2(.76,.8); if(t>4.5){lo=vec2(.36,.5);hi=vec2(.6,.72);}
          m=bx(f,lo,hi,a); float st=step(4.5,t); wall*=mix(1.,.84,st*.7); if(vF.y>vG.x-15.) wall=mix(wall,mix(vec3(.45,.14,.08),vec3(.16,.22,.3),step(.5,sd)),st*.75); }
        else if(kd<2.5){ m=bx(f,vec2(.05,.30),vec2(.95,.92),a); float b=bx(f,vec2(-1.,.02),vec2(2.,.24),a)*step(id.y,6.)*step(.5,id.y); float hsh=hs(vec2(floor(vF.x/7.5),id.y)+sd*31.);
          vec3 sg=hsh<.2?vec3(.62,.07,.05):hsh<.36?vec3(.03,.13,.45):hsh<.5?vec3(.75,.5,.03):hsh<.62?vec3(.03,.33,.16):hsh<.8?vec3(.75):vec3(.06); wall=mix(wall,sg,b*.8*step(.18,hsh)*fd); nEm+=sg*b*step(.18,hsh)*uNight*uLitC*(id.y<4.5?1.1:.45)*mix(.35,1.,fd); glass*=1.25; if(id.y<.5) glass=mix(glass,vec3(.5,.45,.35),.35); }
        else if(kd<3.5) m=bx(f,vec2(.1,.3),vec2(.9,.8),a);
        else { wall*=.94+.06*step(.5,fract(vF.x*1.4))*fd; m=bx(f,vec2(.3,.6),vec2(.7,.8),a)*step(.6,r); }
        float cov=kd<.5?.15:kd<1.5?.3:kd<2.5?.5:kd<3.5?.38:.03; m=mix(cov,m,fd)*top; diffuseColor.rgb=mix(wall,glass,m); gGl=m;
        { float sh=kd<1.5?uLitR*(kd<.5?.8:1.):kd<2.5?uLitC*.75:kd<3.5?uLitC*.18:.05; float q0=hs(id*1.7+sd*53.+3.); vec3 wc=mix(vec3(1.,.66,.34),vec3(.9,.93,.9),kd<1.5?step(.6,fract(q0*17.)):.75); nEm+=wc*m*mix(sh*.28,step(q0,sh),fd)*uNight*.72; }
        diffuseColor.rgb*=.86+.14*smoothstep(0.,9.,vF.y);
      }
      if(uConf>.5) diffuseColor.rgb=mix(confCol(vG.y),diffuseColor.rgb,.12);`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=nEm*(1.-.8*uConf);');
  };
  const pal = [['#d8d0c4', '#c9beb0', '#b9a996', '#a5654c', '#d9d9d5', '#b7b3ad', '#8f6a57', '#cfc3ad'], ['#dcd9d3', '#d6cfc3', '#d2d3d6', '#dbd2c6', '#cfc8bd'], ['#b9b7b4', '#a7a39d', '#c9c5bd', '#8e9093', '#b8a996', '#d3d0ca'], ['#c98f6e', '#d6cdbd', '#c7bba8', '#b77c5f'], ['#c3c8cb', '#aebac4', '#d3d3cf', '#8fa3b5']].map(l => l.map(hex));
  const roofs = [['#5f8a6b', '#6d9277', '#9a958c', '#8b8780', '#a5a19a'], ['#9b9b97', '#8f9390'], ['#8c8c89', '#77907f', '#9c9a95'], ['#a39c92', '#6f8f7b'], ['#7f95b0', '#a9adb0', '#5f7fae', '#b4b6b4']].map(l => l.map(hex));
  const cells = new Map(), G = new THREE.Group(), named = [];
  for (const [kind, h10, src, fl, name, f, paint] of D.buildings) {
    const p = unflat(f), h = h10 / 10; let cx = 0, cy = 0; for (const q of p) { cx += q[0] / p.length; cy += q[1] / p.length; }
    const key = Math.floor(cx / 900) + ',' + Math.floor(cy / 900); if (!cells.has(key)) cells.set(key, new Mesher({ aF: 4, aG: 2 })); const M = cells.get(key);
    const sd = hash(cx, cy), nb = hash(Math.round(cx / 280), Math.round(cy / 280)), col = paint ? hex(paint) : pal[kind][Math.floor((kind === 1 ? nb : sd) * pal[kind].length)], cf = src === 3 ? 0 : src ? 1 : 2, rc = roofs[kind][Math.floor(hash(cy, cx) * roofs[kind].length)], s2 = kind === 1 ? nb : sd;
    const G2 = [h, cf], roofEx = () => ({ aF: [0, 0, -1, 0], aG: G2 });
    let u = 0, area = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], u0 = u; u += Math.hypot(b[0] - a[0], b[1] - a[1]); area += (a[0] * b[1] - b[0] * a[1]) / 2;
      M.wall(a[0], a[1], b[0], b[1], 0, h, col, (t, z) => ({ aF: [u0 + t, z, kind, s2], aG: G2 }));
    }
    M.cap(p, kind === 0 || kind === 4 ? h : h - .8, rc, roofEx);
    if (Math.abs(area) > 150 && (kind === 1 && h > 26 || kind === 2 && h > 22)) M.box(cx, cy, h - .8, h + 4, kind === 1 ? 3 : 4.5, 2.8, Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]), mul(col, .85), roofEx);
    if (name) named.push({ name, h, p, cx, cy, kind });
  }
  for (const M of cells.values()) { const m = new THREE.Mesh(M.build(), mat); m.castShadow = m.receiveShadow = true; G.add(m); }
  return { group: G, named };
}
