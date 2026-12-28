// Unjeong new town in detail, for the cloud viewer. The model stands in its own frame (x = east, y = up, z = south, metres) and is drawn with
// three.js into a small stack of pictures: colour and direct light, light it gives off, direction of the surface, and depth. The viewer then
// lights that stack with the same sun, clouds, rain, haze and town light as everything else, so nothing here decides how bright the scene is.
import * as THREE from '../lib/three.module.min.js';
import { uni, unflat } from './geo.js';
import { buildTowers } from './towers.js';
import { buildGround, buildCity, hillAt } from './city.js';
import { buildStation, buildStreet, buildTrees, buildLamps } from './street.js';
import { buildStream, buildDeck } from './places.js';

const HERE = new URL('./', import.meta.url).href, FILES = ['towers', 'buildings', 'roads', 'rails', 'points', 'trees', 'areas', 'hills', 'camera'];
// share of lit windows by Korean clock hour (an assumption, for looks): homes, shops
const LIT = [[0, .24, .4], [1, .13, .26], [2, .07, .16], [5, .06, .1], [6.5, .3, .15], [8, .28, .35], [17, .34, .72], [19, .56, .85], [21.5, .6, .74], [23, .4, .55], [24, .24, .4]];
const lit = (h, k) => { let i = 0; while (i < LIT.length - 2 && h > LIT[i + 1][0]) i++; const p = LIT[i], q = LIT[i + 1]; return p[k] + (q[k] - p[k]) * Math.max(0, Math.min(1, (h - p[0]) / (q[0] - p[0]))); };

// ---- every material writes the picture stack instead of a finished colour
const OUT = '\nlayout(location=1) out highp vec4 g1_; layout(location=2) out highp vec4 g2_; float gGl=0.;\n', END = '#include <opaque_fragment>';
const SOLID = g => `vec3 a_=diffuseColor.rgb; float v_=dot(reflectedLight.directDiffuse,vec3(1.))/max(dot(a_,vec3(1.)),1e-4); ${g} gl_FragColor=vec4(sqrt(clamp(a_,0.,1.)),v_); g1_=vec4(totalEmissiveRadiance,1.); g2_=vec4(inverseTransformDirection(normalize(normal),viewMatrix)*.5+.5,gGl);`;
function stack(m, scale) {
  if (m.userData.done) return; m.userData.done = 1; const was = m.onBeforeCompile, glow = m.isMeshBasicMaterial || m.isPointsMaterial, add = m.blending === THREE.AdditiveBlending;
  if (m.transparent && !add) { m.transparent = false; m.alphaTest = .45; }
  const end = glow ? `gl_FragColor=vec4(0.); g1_=vec4(diffuseColor.rgb,diffuseColor.a); g2_=${add ? 'vec4(0.)' : 'vec4(.5,1.,.5,0.)'};` : SOLID(m.isMeshStandardMaterial ? (m.map ? 'gGl=.75*(1.-smoothstep(.10,.34,a_.g));' : 'gGl=1.;') : '');
  m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + OUT).replace(END, end); if (m.isPointsMaterial) { s.uniforms.uPH = scale; s.vertexShader = 'uniform float uPH;\n' + s.vertexShader.replace('scale / - mvPosition.z', 'uPH / - mvPosition.z'); } };
  const key = m.type + (m.map ? 'm' : '') + (add ? 'a' : '') + was.toString().length + was.toString().slice(0, 400); m.customProgramCacheKey = () => key;
}

export async function build(gl, canvas, { phone = false, step = async () => { } } = {}) {
  await step(0); const got = await Promise.all([...FILES.map(f => fetch(`${HERE}${f}.json`).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); })), new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('ground')); i.src = HERE + 'ground.jpg'; })]);
  const D = {}; FILES.forEach((f, i) => { D[f] = got[i]; }); const ground = new THREE.Texture(got[FILES.length]); ground.needsUpdate = true; await document.fonts?.ready;
  await step(1); const scene = new THREE.Scene(), G = buildGround(D, ground), stream = buildStream(); await step(2);
  const city = buildCity(D); await step(3); const tw = buildTowers(D.towers); await step(4);
  const street = buildStreet(D, city.named), deck = buildDeck(), station = buildStation(D), lamps = buildLamps([...street.heads, ...deck.heads]); await step(5);
  const trees = buildTrees(D, phone ? .35 : .8), sun = new THREE.DirectionalLight(0xffffff, Math.PI); sun.castShadow = true; const N = phone ? 2048 : 4096; sun.shadow.mapSize.set(N, N); Object.assign(sun.shadow.camera, { near: 10, far: 2600 }); sun.shadow.bias = -.0004;
  scene.add(G, stream, city.group, tw.group, street.group, deck.group, station, lamps.group, trees.group, sun, sun.target); const ph = { value: 300 }; scene.traverse(o => { if (o.material) stack(o.material, ph); }); stack(tw.detail.mat, ph);

  const R = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false }); R.autoClear = false; R.setClearColor(0, 0); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
  const rt = new THREE.WebGLRenderTarget(4, 4, { count: 3, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }); rt.textures[1].type = THREE.HalfFloatType;
  const cam = new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = false; const cast = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(0, 1, 0), F = { x: null, n: 0, s: 0 };
  const aim = () => { cast.copy(dir); sun.target.position.set(F.x, 0, -F.n); sun.position.copy(sun.target.position).addScaledVector(cast, 1300); const c = sun.shadow.camera; c.left = c.bottom = -F.s; c.right = c.top = F.s; c.updateProjectionMatrix(); sun.shadow.normalBias = .35 * Math.max(.1, Math.min(1, F.s / 420)); sun.target.updateMatrixWorld(); R.shadowMap.needsUpdate = true; };

  // walls stop a walker: footprints sorted into 40 m squares
  const solids = new Map(), put = (p, h) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const q = { p, h }; for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++) for (let j = Math.floor(y0 / 40); j <= Math.floor(y1 / 40); j++) { const k = i + ',' + j; if (!solids.has(k)) solids.set(k, []); solids.get(k).push(q); } };
  D.towers.forEach(t => put(t.p, t.h)); D.buildings.forEach(b => put(unflat(b[5]), b[1] / 10)); const hills = D.hills, cams = D.camera, tex = t => R.properties.get(t).__webglTexture;
  const T = {
    towers: tw.towers.map(t => ({ id: t.id, cx: t.cx, x: t.x, n: t.y, top: t.top })), cams,
    hill: (x, n) => hillAt(hills, x, n),
    inside: (x, n, h) => { for (const { p, h: H } of solids.get(Math.floor(x / 40) + ',' + Math.floor(n / 40)) || []) { if (H < h) continue; let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > n) !== (p[j][1] > n) && x < (p[j][0] - p[i][0]) * (n - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; if (c) return H; } return 0; },
    // light from this direction (model frame: east, north, up). The shadows are redrawn once it has turned by a third of a degree
    light(e, n, u) { dir.set(e, u, -n).normalize(); if (F.x !== null && cast.angleTo(dir) > .006) aim(); },
    hour(h, md, night) { uni.uNight.value = night; uni.uLitR.value = lit(h, 1); uni.uLitC.value = lit(h, 2); lamps.set(night > .02 ? 1 : 0); station.userData.night(night > .02 ? 1 : 0); trees.season(md >= 401 && md <= 415); },
    // sharp shadows where the viewer looks, close-up window frames where the viewer is
    focus(x, n, size) { if (F.x !== null && Math.hypot(x - F.x, n - F.n) < size * .3 && size === F.s) return; F.x = x; F.n = n; F.s = size; aim(); },
    near: (x, n, h) => tw.detail(tw.towers, x, n, h, phone ? 2 : 4),
    sure(on) { uni.uConf.value = on ? 1 : 0; },
    render(w, h, q) {      // q: P = eye, Rt Up Fw = its axes, all in the model frame [east, north, up]; tan = lens, j = shift by part of a pixel, near in metres
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h); const { P, Rt, Up, Fw, tan, j, near } = q; cam.matrix.set(Rt[0], Up[0], -Fw[0], P[0], Rt[2], Up[2], -Fw[2], P[2], -Rt[1], -Up[1], Fw[1], -P[1], 0, 0, 0, 1); cam.matrixWorldNeedsUpdate = true; ph.value = h * .35 / tan[1];
      cam.projectionMatrix.set(1 / tan[0], 0, -j[0], 0, 0, 1 / tan[1], -j[1], 0, 0, 0, -1, -2 * near, 0, 0, -1, 0); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      R.resetState(); R.setRenderTarget(rt); R.clear(); R.render(scene, cam); R.setRenderTarget(null); return { a: tex(rt.textures[0]), e: tex(rt.textures[1]), n: tex(rt.textures[2]), z: tex(rt.depthTexture) };
    }, info: () => R.info.render
  };
  await step(6); return T;
}
