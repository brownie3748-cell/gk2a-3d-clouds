// Close-ups for the star view: the Moon's face, the planets with their true size, tilt, phase and rings, and Jupiter's four big moons.
// Places, sizes and axes come from Astronomy Engine (MIT licence, in lib). The seas of the Moon and the belts of the planets are
// simple drawings at their real latitudes and longitudes; they are not photographs.
import { Observer, MakeTime, Equator, Illumination, RotationAxis, JupiterMoons, Body } from '../lib/astronomy.min.js';
const R = Math.PI / 180, AU = 149597870.7, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a); return a.map(v => v / l); };
// name, equatorial radius (km), flattening
const PL = [['Mercury', 2440.5, .0009], ['Venus', 6051.8, 0], ['Mars', 3396.2, .00589], ['Jupiter', 71492, .06487], ['Saturn', 60268, .09796], ['Uranus', 25559, .0229], ['Neptune', 24764, .0171]];
const JM = [['Io', '이오', 'io', 1821.6], ['Europa', '유로파', 'europa', 1560.8], ['Ganymede', '가니메데', 'ganymede', 2631.2], ['Callisto', '칼리스토', 'callisto', 2410.3]];
// axes of a body in J2000 (IAU): x through longitude 0, z the north pole
const axes = (b, t) => { const a = RotationAxis(b, t), z = [a.north.x, a.north.y, a.north.z], n = unit([-z[1], z[0], 0]), q = cross(z, n), w = a.spin * R, x = n.map((v, i) => v * Math.cos(w) + q[i] * Math.sin(w)); return [x, cross(z, x), z]; };
export function look(ms, lat, lon) {      // everything in J2000 axes, seen from this place
  const t = MakeTime(new Date(ms)), o = new Observer(lat, lon, 0), at = b => { const e = Equator(Body[b], t, o, false, true).vec; return [e.x, e.y, e.z]; }, sun = at('Sun');
  return { moon: axes(Body.Moon, t), pl: PL.map(([n, km, flat]) => { const v = at(n), d = Math.hypot(...v), back = t.AddDays(-d / 173.1446327), p = { n, flat, v: v.map(c => c / d), rad: Math.asin(km / AU / d), lit: Illumination(Body[n], t).phase_fraction, axes: axes(Body[n], back), sun: unit(sun.map((s, i) => s - v[i])) };
    if (n === 'Jupiter') { const j = JupiterMoons(back); p.moons = JM.map(([m, k, key, r]) => { const q = [v[0] + j[key].x, v[1] + j[key].y, v[2] + j[key].z], l = Math.hypot(...q), w = q.map(c => c / l); return { n: m, k, v: w, rad: Math.asin(r / AU / l), hidden: l > d && Math.hypot(...cross(w, p.v)) < p.rad * .97 }; }); } return p; }) };
}
// lat, east longitude, north-south and east-west half size in degrees, darkness
const SEA = [[34.7, -14.9, 18, 20, 1], [27.3, 18.4, 10.5, 11, 1], [8.4, 30.8, 12, 14, 1], [16.2, 59.1, 7.5, 9.5, 1.05], [-6, 52, 13, 8, .9], [-15.2, 34.6, 5.5, 5.5, .9], [-20.6, -16, 9, 11, .8], [-24.5, -38.6, 6.6, 6.6, 1.05], [22, -56, 17, 10, .95], [5, -46, 14, 13, .8], [42, -57, 10, 11, .85], [-8, -47, 8, 9, .7], [57.5, -5, 3.4, 34, .75], [13.2, 4.1, 4, 4, .7], [8, -30, 8, 9, .55], [-10.5, -22.3, 6, 6, .85], [1.6, 1, 2.5, 5, .6], [56.9, 81.5, 4, 7, .8], [-1.7, 87.1, 6, 6, .7], [12.7, 86.5, 5, 5, .7], [51.6, -9.4, 1.6, 1.7, 1], [-5.4, -68.4, 3, 2.2, 1.1], [38, 30, 4, 7, .6], [2, 20, 6, 8, .7]];
const RAY = [[-43.3, -11.2, 1.4, 34], [9.6, -20.1, 1.6, 11], [8.1, -38, .7, 8], [23.7, -47.5, .8, 5], [-8.9, 61.1, 1.4, 12], [16.1, 46.8, .6, 5], [32.8, 22, .5, 3], [-20.5, -5, .4, 2]];
export function moonMap() {
  const W = 1024, H = 512, f = new Float32Array(W * H).fill(1), R = Math.PI / 180, n = (x, y) => Math.sin(x * 1.7 + Math.sin(y * 1.3) * 2) * .5 + Math.sin(y * 2.9 + x * .9) * .3 + Math.sin(x * 5.1 - y * 4.3) * .2;
  const near = (la, lo, dla, dlo, fn) => { const c = Math.max(.15, Math.cos((Math.abs(la) + dla) * R)); for (let y = Math.max(0, Math.floor((la - dla + 90) / 180 * H)); y <= Math.min(H - 1, (la + dla + 90) / 180 * H); y++) for (let x = Math.floor((lo - dlo / c + 180) / 360 * W); x <= (lo + dlo / c + 180) / 360 * W; x++) { const a = (y + .5) / H * 180 - 90, o = (x + .5) / W * 360 - 180; fn(y * W + (x % W + W) % W, a - la, (o - lo) * Math.cos(a * R), a, o); } };
  for (const [la, lo, sy, sx, k] of SEA) near(la, lo, sy * 1.35, sx * 1.35, (i, dy, dx, a, o) => { const d = Math.hypot(dy / sy, dx / sx) + .1 * n(o * .35, a * .35), t = Math.max(0, Math.min(1, (1.08 - d) / .22)); f[i] = Math.min(f[i], 1 - .46 * k * t * t * (3 - 2 * t)); });
  for (const [la, lo, r, ray] of RAY) near(la, lo, ray, ray, (i, dy, dx) => { const d = Math.hypot(dy, dx), an = Math.atan2(dy, dx), s = Math.max(0, Math.sin(an * 5 + la) * .5 + Math.sin(an * 11 + lo) * .5); f[i] += d < r ? .28 : .24 * s * Math.max(0, 1 - d / ray) ** 1.3 + .1 * Math.max(0, 1 - d / r / 3); });
  const d = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) { const x = i % W * .35, y = Math.floor(i / W) * .35, v = Math.max(0, Math.min(1, .84 * f[i] + .02 * n(x * .23, y * .31) + .012 * n(x * .9 + y, y * 1.1 - x * .6))); d[i] = v * 255; }
  return { W, H, d };
}
const F = { // colour by body-fixed latitude (degrees) and longitude
  Mercury: 'c=vec3(.62,.58,.54)*(.9+.12*sin(lon*7.+lat*.2)*sin(lat*.17));', Venus: 'c=vec3(1.,.96,.84);',
  Mars: 'c=vec3(.86,.45,.24); float d=smoothstep(1.,.5,length(vec2((lat-9.)/13.,wrap(lon-1.21)*57.3/9.)))+smoothstep(1.,.5,length(vec2((lat+22.)/12.,wrap(lon-1.3)*57.3/45.)))*.7+smoothstep(1.,.5,length(vec2((lat+5.)/6.,wrap(lon+.05)*57.3/16.)))+smoothstep(1.,.5,length(vec2((lat-47.)/12.,wrap(lon+.52)*57.3/18.)))+smoothstep(1.,.5,length(vec2((lat+28.)/10.,wrap(lon+2.6)*57.3/50.)))*.7; c*=1.-.45*min(1.,d); c=mix(c,vec3(.95),smoothstep(77.,82.,lat)+smoothstep(-80.,-84.,lat));',
  Jupiter: 'c=vec3(.95,.89,.78); c*=1.-.34*belt(12.,6.)-.34*belt(-14.,7.)-.16*belt(28.,3.)-.16*belt(-30.,3.)-.2*smoothstep(42.,70.,abs(lat)); c=mix(c,c*vec3(1.,.84,.7),belt(12.,6.)+belt(-14.,7.)); c*=1.+.03*sin(lat*.9);',
  Saturn: 'c=vec3(.94,.84,.62); c*=1.-.14*belt(16.,6.)-.12*belt(-18.,7.)-.2*smoothstep(50.,85.,abs(lat))+.05*belt(0.,7.);', Uranus: 'c=vec3(.7,.9,.92);', Neptune: 'c=vec3(.5,.66,.95);' };

export const VS = `#version 300 es
precision highp float; uniform vec4 uAt; uniform vec4 uAx; uniform float uBig; out vec2 p; void main(){ p=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*uBig; gl_Position=vec4(uAt.xy+uAx.xy*p.x+uAx.zw*p.y,0.,1.); }`;
export const FS = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uScene,uC; uniform vec2 uRes; uniform vec3 ub,vb,db,sb; uniform int uKind; uniform float uFl,uShow; in vec2 p; out vec4 o_; float lat;
float wrap(float a){ return mod(a+3.14159265,6.2831853)-3.14159265; } float belt(float a,float w){ return 1.-smoothstep(w*.75,w*1.25,abs(lat-a)); }
float ringA(float r){ return r<1.239?0.:r<1.527?.18*smoothstep(1.239,1.3,r):r<1.951?.92-.12*sin(r*60.)*sin(r*23.):r<2.027?.06:r<2.27?(abs(r-2.214)<.006?.15:.62):0.; }
bool hits(vec3 o,vec3 e,float Q,out float t){ vec3 a=vec3(o.xy,o.z*Q),b=vec3(e.xy,e.z*Q); float A=dot(b,b),B=dot(a,b),D=B*B-A*(dot(a,a)-1.); t=(-B-sqrt(max(D,0.)))/A; return D>0.; }
void main(){ if(texelFetch(uScene,ivec2(gl_FragCoord.xy),0).a>0.) discard; float Q=1./(1.-uFl); vec4 g; if(uKind>6){ float r=length(p); g=vec4(vec3(1.,.96,.88),1.)*(1.-smoothstep(.7,1.,r)); } else {
  vec3 o=p.x*ub+p.y*vb; vec3 a=vec3(o.xy,o.z*Q),b=vec3(db.xy,db.z*Q); float A=dot(b,b),B=dot(a,b),D=B*B-A*(dot(a,a)-1.),w=fwidth(D)+1e-5,cov=smoothstep(-w*.5,w*.5,D),t=(-B-sqrt(max(D,0.)))/A; vec3 P=o+t*db,n=normalize(vec3(P.xy,P.z*Q*Q)); float l=max(0.,dot(n,sb)); lat=degrees(asin(clamp(n.z,-1.,1.))); float lon=atan(P.y,P.x); vec3 c;
  ${Object.values(F).map((s, i) => `if(uKind==${i}){ ${s} }`).join('\n  ')}
  c*=pow(l,.75)*1.05; g=vec4(c,1.)*cov;
  if(uKind==4){ float s=-P.z/sb.z; if(s>0.){ float r=length((P+s*sb).xy); g.rgb*=1.-.75*ringA(r); } if(abs(db.z)>.002){ float k=-o.z/db.z; vec3 q=o+k*db; float r=length(q.xy),f=ringA(r),x; bool dark=hits(q,sb,Q,x)&&dot(q,sb)<0.; float lit=sign(sb.z)==sign(-db.z)?1.:.25; vec4 h=vec4(vec3(.93,.85,.68)*(dark?.04:.95*lit),1.)*f; if(k<t||D<=0.) g=h+g*(1.-h.a); } } }
  vec3 c=pow(max(g.rgb,0.)*.86,vec3(1./2.2))*uShow*clamp(textureLod(uC,gl_FragCoord.xy/uRes,0.).a,0.,1.); o_=vec4(c,max(c.r,max(c.g,c.b))); }`;
