// GLSL for GK2A 3D Clouds. Lengths are km, colours are linear light, altitude is above sea level.
// Map frame: x = east, y = north on KMA's Korea LCC grid. Rays run in the eye's own frame (z = straight up at the eye)
// and every point is turned into altitude, map position and local "up" on a round Earth.
const GLSL = {};

GLSL.head = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray;
const float PI=3.14159265; uniform vec2 uRE;      // radius of the Earth as light sees it from this height, and map km per real km here
#define RE uRE.x
#define KM uRE.y
uniform vec3 uCam;            // map x, map y, altitude of the eye
uniform vec3 uSun;            // unit vector to the sun, in the eye's frame
uniform vec4 uHaze;           // haze at the valley floor under the eye (1/km), its scale height, deck base, light left under the deck
uniform vec2 uHg;             // height of that floor; 1 = the haze changes from place to place
vec2 uvOf(vec2 p){ return vec2((p.x+500.0)/1280.0,(472.0-p.y)/1152.0); }      // detailed Korea maps
vec2 uvO(vec2 p){ return vec2((p.x+1720.0)/3720.0,(1700.0-p.y)/3600.0); }     // wide East Asia maps
float inW(vec2 u){ vec2 e=min(u,1.-u); return smoothstep(.002,.03,min(e.x,e.y)); }
float altAt(vec3 d,float t){ float q=uCam.z*(2.*RE+uCam.z)+2.*(RE+uCam.z)*t*d.z+t*t; return q/(RE+sqrt(RE*RE+q)); }
vec2 mapAt(vec3 d,float t){ float c=length(d.xy), x=t*c/(RE+uCam.z+t*d.z); return uCam.xy+(c>1e-6?d.xy/c:vec2(0.))*KM*RE*x*(1.-x*x*(.333333-.2*x*x)); }
`;

// ---- haze from place to place. Layer 2 of the height maps holds ln of the haze at the valley floor (1/km) and the height of that floor (km).
// Thin haze fills the lowest kilometre; the thicker it is the flatter it lies, down to 100 m for fog, so hills stand out of it
GLSL.mist = `
vec2 hzAt(vec2 p){ vec2 u=uvOf(p); float w=inW(u); vec2 a=vec2(0.), b=vec2(0.); if(w>0.) a=textureLod(uF,vec3(u,2.),0.).xy; if(w<1.) b=textureLod(uOf,vec3(uvO(p),2.),0.).xy; return mix(b,a,w); }
float hzH(float b){ return clamp(.5/b,.1,1.); }
float hzUp(float u,float H){ return u<0.?u:H*(1.-exp(-u/H)); }
float hzB(vec2 p,float z){ if(uHg.y<.5) return uHaze.x*exp(-max(z-uHg.x,0.)/uHaze.y); vec2 q=hzAt(p); float b=exp(q.x); return b*exp(-max(z-q.y,0.)/hzH(b)); }
float mist(vec3 rd,float d,int N){ float h0=uCam.z, h1=max(altAt(rd,d),0.), k=smoothstep(.5,4.,abs(h1-h0)), p=0., od=0.; bool dn=h1<h0;
  for(int i=1;i<=N;i++){ float x=float(i)/float(N), y=dn?1.-(1.-x)*(1.-x)*(1.-x):x*x*x, t=d*mix(x*x,y,k), h=max(altAt(rd,t),0.), b=uHaze.x, H=uHaze.y, z=uHg.x;
    if(uHg.y>.5){ vec2 q=hzAt(mapAt(rd,(p+t)*.5)); b=exp(q.x); H=hzH(b); z=q.y; }
    float a=h0-z, e=h-z, g=e-a; od+=b*(t-p)*(abs(g)<.02*H?exp(-max(.5*(a+e),0.)/H):(hzUp(e,H)-hzUp(a,H))/g); p=t; h0=h; }
  return od; }
`;
GLSL.mistS = `uniform highp sampler2DArray uF,uOf;` + GLSL.mist;

GLSL.quad = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;

// ---- tileable 3D noise: R billows, G small billows, B tiny billows, A smooth streak noise
GLSL.noise = `#version 300 es
precision highp float; precision highp int; uniform float uZ; uniform float uSz; out vec4 o;
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(ivec3 c,int P){ c=((c%P)+P)%P; return vec3(pcg(uvec3(c)+uvec3(P*31)))/4294967295.0; }
float wor(vec3 p,int P){ p*=float(P); ivec3 i=ivec3(floor(p)); vec3 f=fract(p); float d=1.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ ivec3 g=ivec3(x,y,z); vec3 r=vec3(g)+h3(i+g,P)-f; d=min(d,dot(r,r)); } return 1.-sqrt(d); }
float gr(ivec3 c,vec3 f,int P){ vec3 g=h3(c,P)*2.-1.; return dot(g,f); }
float per(vec3 p,int P){ p*=float(P); ivec3 i=ivec3(floor(p)); vec3 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
  #define Q(a,b,c) gr(i+ivec3(a,b,c),f-vec3(a,b,c),P)
  return mix(mix(mix(Q(0,0,0),Q(1,0,0),u.x),mix(Q(0,1,0),Q(1,1,0),u.x),u.y),mix(mix(Q(0,0,1),Q(1,0,1),u.x),mix(Q(0,1,1),Q(1,1,1),u.x),u.y),u.z); }
void main(){ vec3 p=vec3(gl_FragCoord.xy/uSz,uZ);
  float w1=wor(p,4),w2=wor(p,8),w3=wor(p,16);
  float pf=(per(p,3)*.5+per(p,6)*.28+per(p,12)*.15)*1.1+.5;
  float wf=w1*.62+w2*.27+w3*.11;
  float s=(per(p,4)*.55+per(p,8)*.3+per(p,16)*.17)*1.15+.5;
  o=vec4(clamp(mix(wf,pf,.35),0.,1.), clamp(w1*.3+w2*.45+w3*.25,0.,1.), clamp(w2*.45+w3*.55,0.,1.), clamp(s,0.,1.)); }`;

// ---- turns a satellite layer into cubic-spline weights once, when it is loaded
GLSL.spline = `#version 300 es
precision highp float; uniform sampler2D uS; out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(uS,0)-1; float k[3]=float[3](1.645,-.441,.1185), v=0.;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++) v+=k[abs(x)]*k[abs(y)]*texelFetch(uS,clamp(p+ivec2(x,y),ivec2(0),m),0).r; o=vec4(clamp(v,0.,1.)); }`;

// ---- atmosphere (Rayleigh + station-visibility haze + ozone), after Hillaire 2020
GLSL.atm = `
const vec3 BR=vec3(5.802,13.558,33.1)*1e-3, BO=vec3(.650,1.881,.085)*1e-3, HZ=vec3(.87,1.,1.16);
const float HR=8., TOA=75.;
vec3 hzC(){ return mix(mix(vec3(.76,1.,1.34),HZ,smoothstep(.06,.2,uHaze.x)),vec3(1.),smoothstep(.4,2.5,uHaze.x)); }      // haze is a little blue, more so in very clear air, and fog is white
vec3 ext(float h,out vec3 sR,out vec3 sM){ h=max(h,0.); sR=BR*exp(-h/HR); vec3 m=hzC()*(uHaze.x*exp(-max(h-uHg.x,0.)/uHaze.y)+.0035*exp(-h/3.)); sM=m*mix(.94,.995,smoothstep(.6,3.,uHaze.x)); return sR+m+BO*max(0.,1.-abs(h-25.)/15.); }
float hAt(float h0,float t,float dz){ float q=h0*(2.*RE+h0)+2.*(RE+h0)*t*dz+t*t; return q/(RE+sqrt(RE*RE+q)); }
float toTop(float h0,float dz){ float b=(RE+h0)*dz, c=(h0-TOA)*(2.*RE+h0+TOA); return -b+sqrt(max(b*b-c,0.)); }
float toGround(float h0,float dz){ float b=(RE+h0)*dz, c=h0*(2.*RE+h0), D=b*b-c; if(D<0.||b>0.) return -1.; return c/(-b+sqrt(D)); }
`;
GLSL.tlut = GLSL.head + GLSL.atm + `out vec4 o;
void main(){ vec2 uv=gl_FragCoord.xy/vec2(256.,48.); float mu=mix(-.2,1.,uv.x), h=uv.y*uv.y*75.;
  if(toGround(h+.001,mu)>0.){ o=vec4(0.,0.,0.,1.); return; } float L=toTop(h,mu); vec3 od=vec3(0.),a,b; const int N=40; float tm=max(-(RE+h)*mu,0.), f=tm/L;
  for(int i=0;i<N;i++){ float x0=float(i)/float(N),x1=float(i+1)/float(N); float t0,t1; if(tm<=0.){ t0=L*x0*x0; t1=L*x1*x1; } else { t0=x0<.5?tm*(1.-pow(1.-2.*x0,2.)):tm+(L-tm)*pow(2.*x0-1.,2.); t1=x1<.5?tm*(1.-pow(1.-2.*x1,2.)):tm+(L-tm)*pow(2.*x1-1.,2.); } od+=ext(hAt(h,(t0+t1)*.5,mu),a,b)*(t1-t0); } o=vec4(exp(-od),1.); }`;
GLSL.tfun = `uniform sampler2D uT;
vec3 sunT(float h,float mu){ return textureLod(uT,vec2((mu+.2)/1.2,sqrt(clamp(h/75.,0.,1.))),0.).rgb; }
uniform vec3 uAmbC; vec3 ambient(float mu){ return uAmbC*(.045*max(smoothstep(-.14,.06,mu),.07)+.11*max(mu,0.)); }      // light from the whole sky
`;
GLSL.mlut = GLSL.head + GLSL.atm + GLSL.tfun + `out vec4 o;
void main(){ vec2 uv=gl_FragCoord.xy/vec2(32.,24.); float ms=mix(-.2,1.,uv.x), h=uv.y*uv.y*40.+.01; vec3 s=vec3(sqrt(1.-ms*ms),0.,ms),L2=vec3(0.),F=vec3(0.);
  for(int i=0;i<48;i++){ float cz=1.-(float(i)+.5)/24.; float ph=float(i)*2.399963; vec3 d=vec3(sqrt(1.-cz*cz)*vec2(cos(ph),sin(ph)),cz);
    float g=toGround(h,d.z); float L=g>0.?g:toTop(h,d.z); vec3 T=vec3(1.),a,b;
    for(int k=0;k<16;k++){ float x0=float(k)/16.,x1=float(k+1)/16.; float t0=L*x0*x0,t1=L*x1*x1,t=(t0+t1)*.5; float hh=hAt(h,t,d.z); vec3 e=ext(hh,a,b); vec3 st=exp(-e*(t1-t0)); vec3 sc=(a+b); vec3 I=(1.-st)/max(e,1e-6)*T; L2+=I*sc*sunT(hh,ms)/(4.*PI); F+=I*sc; T*=st; }
    if(g>0.) L2+=T*sunT(0.,ms)*max(ms,0.)*.12/PI; }
  L2/=48.; F/=48.; o=vec4(L2/(1.-F),1.); }`;
// uBm = share of the sun's own beam that reaches the eye, how closed the cloud above is, base of the upper cloud, light it lets through: under cloud the light comes from everywhere, so haze has no glow around a hidden sun
// sky seen from the eye; x = angle from the sun, y = elevation (dense near the horizon); a = how clear the whole path is
// the sky after sunset, from two photos taken in Cheongju on 26 Dec 2026 at 17:42 with the sun 4.7 degrees below the horizon: colour by height above the horizon, on the sun's side; it dims away from the sun, by colour, as in the same photos.
// Lower and higher suns are worked out from it: the glow sinks and fades as the sun goes down, and turns into the night sky at 9 degrees below. uDw = how much of it is used, degrees of the sun below the horizon
GLSL.dusk = `uniform vec2 uDw;
const float DE[10]=float[10](0.,2.,5.,8.,12.,17.,23.,30.,45.,90.);
const vec3 DC[10]=vec3[10](vec3(1.62,.235,.050),vec3(1.70,.375,.090),vec3(1.42,.535,.215),vec3(.90,.465,.290),vec3(.535,.375,.335),vec3(.350,.262,.340),vec3(.215,.205,.310),vec3(.142,.152,.240),vec3(.085,.105,.185),vec3(.050,.075,.145));
vec3 duskL(float e,float cz){ float s=uDw.y, x=clamp(e*(1.+.16*clamp(s-4.7,-3.,6.)),0.,90.); vec3 c=DC[9]; for(int i=0;i<9;i++) if(x<DE[i+1]){ float f=(x-DE[i])/(DE[i+1]-DE[i]); c=exp(mix(log(DC[i]),log(DC[i+1]),f)); break; }
  float u=1.-cz; c*=exp(-vec3(3.35,2.,1.13)*u/(1.+.9*u)); vec3 back=mix(mix(vec3(.125,.130,.185),vec3(.165,.140,.190),smoothstep(0.,7.,e)),mix(vec3(.080,.105,.185),vec3(.050,.075,.145),smoothstep(30.,80.,e)),smoothstep(7.,26.,e)); c=exp(mix(log(c),log(back),smoothstep(.45,1.6,u)));      // the side away from the sun lies outside the photos: the grey-blue shadow of the Earth with a faint pink band above it
  c*=1.*exp(-.42*max(s-4.7,0.))*(1.+.10*clamp(4.7-s,0.,4.)); vec3 n=mix(vec3(.030,.042,.066),vec3(.018,.026,.062),smoothstep(0.,40.,e)); return mix(c,n+vec3(.8,1.15,1.)*c*.45,smoothstep(5.,8.8,s))*.036; }
`;
GLSL.sky = GLSL.head + GLSL.atm + GLSL.tfun + GLSL.dusk + `uniform sampler2D uM; uniform vec4 uBm; out vec4 o; float t0_,t1_,tm_,f_;
float along(float x){ if(f_<=0.) return t0_+(t1_-t0_)*x*x; if(f_>=1.) return t1_-(t1_-t0_)*(1.-x)*(1.-x); float u=2.*x-1.; return u<0.?tm_-(tm_-t0_)*u*u:tm_+(t1_-tm_)*u*u; }
void main(){ vec2 uv=gl_FragCoord.xy/vec2(160.,192.); float h0=max(uCam.z,.002), r0=RE+h0, hz=-acos(RE/r0); float q=2.*uv.y-1.;
  float el=q<0.? hz-q*q*(PI/2.+hz) : hz+q*q*(PI/2.-hz); float az=uv.x*PI; vec3 d=vec3(cos(el)*cos(az),cos(el)*sin(az),sin(el)), s=vec3(sqrt(1.-uSun.z*uSun.z),0.,uSun.z);
  float c=dot(d,s), pR=3./(16.*PI)*(1.+c*c), g=.74, pM=3./(8.*PI)*(1.-g*g)*(1.+c*c)/((2.+g*g)*pow(1.+g*g-2.*g*c,1.5));
  float G=toGround(h0,d.z), b0=r0*d.z; if(q<0.&&G<0.) G=-b0; float cT=(h0-TOA)*(2.*RE+h0+TOA), D=b0*b0-cT; t0_=0.;
  if(h0>TOA){ if(D<=0.||b0>=0.){ o=vec4(0.,0.,0.,1.); return; } t0_=cT/(-b0+sqrt(D)); } t1_=G>0.?G:-b0+sqrt(max(D,0.));
  // samples crowd where the air is thickest: at the eye, at the lowest point of a grazing ray, or at the ground
  tm_=clamp(-b0,t0_,t1_); f_=G>0.?(h0>4.?1.:0.):(tm_-t0_)/(t1_-t0_); f_=f_<.02?0.:f_>.98?1.:.5;
  vec3 T=vec3(1.),S=vec3(0.),a,b; const int N=44; float p=t0_;
  for(int i=0;i<N;i++){ float n=along(float(i+1)/float(N)), dt=n-p, t=(p+n)*.5; p=n; float h=hAt(h0,t,d.z); vec3 e=ext(h,a,b); vec3 st=exp(-e*dt); float ms=clamp((t*c+r0*s.z)/(RE+h),-.2,1.);
    vec3 ts=sunT(h,ms), ps=textureLod(uM,vec2((ms+.2)/1.2,sqrt(clamp(h/40.,0.,1.))),0.).rgb; float w1=smoothstep(uHaze.z-.3,uHaze.z+.5,h), w2=smoothstep(uBm.z-.5,uBm.z+.5,h), up=mix(uBm.w,1.,w2), dr=uBm.x, sh=mix(mix(min(uHaze.w,up),up,w1),uHaze.w,uBm.y); const float ev=.0795775; vec3 J=(ts*(a*mix(ev,pR,dr)+b*mix(ev,pM,dr))+ps*(a+b))*sh; S+=T*J*(1.-st)/max(e,1e-6); T*=st; }
  float k=smoothstep(.6,4.,uHaze.x*exp(-max(h0-uHg.x,0.)/uHaze.y)); S=mix(S,dot(S,vec3(.3,.6,.1))*vec3(1.03,1.,.97),.65*k);      // light scattered many times inside fog loses its colour
  if(uDw.x>0.){ float up=el-hz; vec3 K=duskL(max(up,0.)*57.2958,cos(az)); if(up>=0.) S=exp(mix(log(max(S,1e-7)),log(K),uDw.x)); else S=mix(S,mix(vec3(.050,.056,.088)*.036*exp(-.42*max(uDw.y-4.7,0.)),K*.35,exp(up*28.))*(1.-T),uDw.x); }
  o=vec4(S,T.g); }`;
// The sky picture has two parts: scattered sun or moon light below, and above row 192 the night glow of towns, air and twilight for every direction (a = how many times brighter than a natural night sky)
GLSL.glowfun = `uniform sampler2D uSky; uniform float uHz;   // uHz = horizon dip angle
vec4 glowT(vec3 d){ float e=clamp((asin(clamp(d.z,-1.,1.))-uHz)/(PI/2.-uHz),0.,1.); return textureLod(uSky,vec2(((atan(d.x,d.y)/(2.*PI)+.5)*79.+.5)/160.,(192.5+sqrt(e)*47.)/256.),0.); }
`;
GLSL.skyfun = GLSL.glowfun + `uniform vec2 uDw; uniform vec3 uGw;   // uGw = strength of the night glow
// the air under a low deck lies in its shadow: uAh = light in it against the air around the eye, in 24 directions at 3, 9, 20 and 38 km; uAk = height of the deck above the eye (0: above it), light lost per km
uniform vec4 uAh[24]; uniform vec2 uAk;
vec3 underD(vec3 d){ float hi=smoothstep(.40,.96,d.z); if(uAk.x<=0.||hi>=1.) return vec3(1.); float a=(atan(d.x,d.y)/(2.*PI)+1.)*24.; int i=int(a); vec4 v=mix(uAh[i%24],uAh[(i+1)%24],a-float(i)); float L=min(uAk.x/max(d.z+.008,.02),50.), w=0., s=0.; const vec4 r0=vec4(0.,6.,13.,27.), r1=vec4(6.,13.,27.,50.); for(int j=0;j<4;j++){ float x=exp(-uAk.y*min(r0[j],L))-exp(-uAk.y*min(r1[j],L)); w+=x; s+=x*v[j]; }
  float u=exp(-uAk.y*L)*(1.-exp(-.1/max(d.z+.03,.03))), q=(s+u)/max(w+u,1e-4); return mix(pow(vec3(q),vec3(1.05,1.,.86)),vec3(1.),hi); }      // overhead there is no direction to shade: fades out gradually, or an arc shows in the sky
vec4 skyL(vec3 d){ float el=asin(clamp(d.z,-1.,1.)); float q=el<uHz? -sqrt((uHz-el)/(PI/2.+uHz)) : sqrt((el-uHz)/(PI/2.-uHz));
  vec2 a=normalize(d.xy+1e-6), b=normalize(uSun.xy); float az=acos(clamp(dot(a,b),-1.,1.)); vec4 s=textureLod(uSky,vec2(clamp(az/PI,.004,.996),clamp(q*.5+.5,.003,.997)*.75),0.); s.rgb*=underD(d); if(uGw.x>0.) s.rgb+=glowT(d).rgb*uGw; return s; }
// air and haze between the eye and a point (hz = haze on the way, from mist): T = light kept, returns the light added
vec3 air(vec3 rd,float d,float hz,out vec3 T){ vec3 od=vec3(0.); float h1=altAt(rd,d), k=smoothstep(1.,8.,abs(h1-uCam.z)), p=0.; bool dn=h1<uCam.z;
  for(int i=1;i<=9;i++){ float x=float(i)/9., y=dn?1.-(1.-x)*(1.-x)*(1.-x):x*x*x, t=d*mix(x,y,k), h=max(altAt(rd,(p+t)*.5),0.); od+=(BR*exp(-h/HR)+HZ*.0035*exp(-h/3.))*(t-p); p=t; }
  od+=hzC()*hz; T=exp(-od); vec4 s=skyL(rd); float oi=max(-log(max(s.a,1e-5)),od.g); vec3 all=1.-exp(-od*oi/max(od.g,1e-6)); return s.rgb*(1.-T)/max(all,1e-4)*mix(1.,mix(.07,.8,smoothstep(10.,110.,d)),uDw.x); }      // after sunset the near air lies in shadow: only far air glows
`;

// ---- cloud field shared by the view pass and the sun-shadow pass
GLSL.field = `
uniform sampler2D uLo,uHi,uOl,uOh; uniform sampler2DArray uF,uOf; uniform sampler3D uN; uniform vec4 uWind;      // uF, uOf: layer 0 heights, layer 1 looks
float dec(float v){ return (exp(5.1985*v)-1.)*.5; }                         // stored value -> optical thickness
float rdS(sampler2D T,vec2 u,vec2 r){ vec2 x=u*r-.5, i=floor(x), f=x-i, g=1.-f, w0=g*g*g/6., w1=(4.-6.*f*f+3.*f*f*f)/6., w3=f*f*f/6., w2=1.-w0-w1-w3, a=w0+w1, b=w2+w3, h=i+w1/a-.5, k=i+w3/b+1.5;      // cubic lookup: smooth between the satellite's pixels, and through their values
  return (textureLod(T,h/r,0.).r*a.x+textureLod(T,vec2(k.x,h.y)/r,0.).r*b.x)*a.y+(textureLod(T,vec2(h.x,k.y)/r,0.).r*a.x+textureLod(T,k/r,0.).r*b.x)*b.y; }
float rdM(sampler2D T,vec2 u,vec2 r,float l){ if(l<1.4&&textureLod(T,u,3.).r<.0045) return 0.; return l<.6?rdS(T,u,r):l<1.4?mix(rdS(T,u,r),textureLod(T,u,l).r,(l-.6)/.8):textureLod(T,u,l).r; }
float rdW(sampler2D T,vec2 u,float l){ vec2 e=min(u,1.-u); return rdM(T,u,vec2(1860.,1800.),max(l-2.,0.))*smoothstep(0.,.02,min(e.x,e.y)); }
float loV(vec2 p,float l){ vec2 u=uvOf(p); float w=inW(u), a=0., b=0.; if(w>0.) a=rdM(uLo,u,vec2(2560.,2304.),l); if(w<1.) b=rdW(uOl,uvO(p),l); return mix(b,a,w); }
float hiV(vec2 p,float l){ vec2 u=uvOf(p); float w=inW(u), a=0., b=0.; if(w>0.) a=rdM(uHi,u,vec2(2560.,2304.),l); if(w<1.) b=rdW(uOh,uvO(p),l); return mix(b,a,w); }
vec4 fl_(vec2 p,float k){ vec2 u=uvOf(p); float w=inW(u); vec4 a=vec4(0.), b=vec4(0.); if(w>0.) a=textureLod(uF,vec3(u,k),0.); if(w<1.) b=textureLod(uOf,vec3(uvO(p),k),0.); return mix(b,a,w); }
vec4 fld(vec2 p){ return fl_(p,0.); }      // base, top, upper-cloud top (km), typical cell value
vec4 lks(vec2 p){ return fl_(p,1.); }      // how the clouds look: lumps of the low deck; cells, fibres and base height of the upper deck (base below 0: not known)
// low deck: extinction (1/km). f = base, top, upper-cloud top, typical cell value
vec2 bend(vec2 p){ p+=vec2(sin(p.y*.23+1.7*sin(p.x*.071)),sin(p.x*.19+1.9*sin(p.y*.083)))*1.1; return vec2(p.x*.843-p.y*.538,p.x*.538+p.y*.843); }      // bent and turned, so the texture never lines up in rows
float dome(float r){ float q=1.-min(r/.62,1.); return r<.62?.673*(1.-q*q*sqrt(q)):.053+r; }      // cloud height for a given thickness: steep sides, rounded top
float topOf(float r,float L){ return mix((.62+.27*min(r,1.))*smoothstep(0.,.3,r),dome(r),smoothstep(.1,.55,L)); }      // a stratus sheet keeps one height, heaped cloud is higher where it is thicker
float lowD(vec3 p,vec4 f,float L,float lod,float amp,float nl,out float tc,out float up){ float v=loV(p.xy,lod); tc=0.; up=0.; if(v<.035) return 0.; amp*=mix(.95+.45*L,.3+.9*L,smoothstep(.45,.65,f.w));
  float r=min((v-.03)/f.w,1.2), th=f.y-f.x, h=(p.z-f.x)/th; if(h<-.12||h>topOf(r+.2*amp,L)+.42*amp+.05) return 0.;
  float k=0.; if(amp>.01){ vec2 w=bend(p.xy);
    float n=textureLod(uN,vec3(w,p.z)*vec3(.37,.37,.43),nl).r; float m=textureLod(uN,vec3(w,p.z)*vec3(1.31,1.31,1.45)+.37,nl+1.8).g; k=(n*.55+m*.45-.54)*amp; if(nl<0.) k+=(textureLod(uN,vec3(w,p.z)*4.3+.11,nl+1.6).b-.56)*.2*amp*min(-nl*.4,1.); }      // puffs smaller than the satellite can see
  float rr=clamp(r+k*1.2,0.,1.25), ht=topOf(rr,L), hb=.2*max(1.-rr/.8,0.); k*=mix(2.2,1.3,smoothstep(.72,1.02,r));
  float d=smoothstep(0.,.15,ht-h+k)*smoothstep(-.03,.09,h-hb+k*.3)*smoothstep(.03,.2,rr)*smoothstep(.03,.17,r+k*.12);
  tc=dec(v); up=clamp((ht-h)/max(ht-hb,.06),0.,1.); return d*tc*1.4/(th*max(ht-hb,.13)); }
float highD(vec3 p,vec4 f,vec4 x,float vm,float lod,float amp,float nl,out float tc,out float h){ float v=hiV(p.xy,lod); tc=0.; h=0.; if(v<.012) return 0.;
  tc=max(dec(v)-.022,0.); bool kn=x.w>=0.; float D=kn?max((f.z-x.w)*(.4+.6*tc/(tc+1.)),.35):clamp(.35+.16*tc,.35,1.9), bl=kn?clamp(x.y/(x.y+x.z+.04),0.,1.):smoothstep(.22,.42,v), tp=f.z-.75*(1.-smoothstep(.03,.5,v))-(kn?clamp((vm*1.05-v)*mix(2.2,4.5,bl),-.2,1.2):0.), kd=min(1.,(kn?1.9:1.15)/D);      // thinner parts of a deck lie lower than its bright bands and heads
  h=(p.z-(tp-D))/D; if(h<-.05-.3*kd||h>1.08+.3*kd) return 0.; float k=0., g=1., er=1.; if(kn) amp*=1.-.45*smoothstep(.08,.18,vm)*(1.-smoothstep(.3,.5,v));      // a closed veil is smooth: its pattern comes from the satellite, not from noise
  if(amp>.01){ vec2 pc=p.xy+vec2(sin(p.y*.08+1.3*sin(p.x*.035)),sin(p.x*.07+1.4*sin(p.y*.038)))*1.9; vec3 w=vec3(dot(pc,uWind.xy)*.042,dot(pc,uWind.zw)*.20,p.z*.3); vec2 w1=mat2(.97,.24,-.24,.97)*w.xy, w2=mat2(.96,-.28,.28,.96)*w.xy; float nl0=max(nl-1.,0.), nl1=max(nl+.8,0.), nl2=max(nl+2.4,0.); float n=textureLod(uN,w,nl0).a, m=textureLod(uN,vec3(w1*vec2(2.7,3.9),w.z*2.4)+.2,nl1).a, q=textureLod(uN,vec3(w2*vec2(7.,11.5),w.z*6.)+.6,nl2).a; n=n*.50+m*.34+q*.16; float sg=kn?clamp(max(x.y,x.z)*.7+.5+.3*(1.-smoothstep(.15,.45,v)),.5,1.15):1.; if(bl>0.){ vec3 b=vec3(bend(p.xy*.7),p.z); float big=textureLod(uN,b*vec3(.11,.11,.2),max(nl-2.,0.)).a; n=mix(n,textureLod(uN,b*vec3(.71,.71,.6),nl0).r*.6+textureLod(uN,b*vec3(2.3,2.3,1.9)+.31,nl1).g*.4-.04+(big-.5)*.5,bl*.8); } k=(n-.5)*amp*mix(1.4,1.1,bl)*sg*kd; g=mix(1.,clamp((n-.31)*2.9,.10,2.15),amp*(1.-.55*bl)*(kn?.35+.65*x.z*(1.-bl)+.4*bl*x.y:1.)); if(kn) er=1.06*smoothstep(-.02,.085,v+(n-.48)*.36*amp*(1.-smoothstep(.18,.48,v))); }      // organic woven cirrus wisps without erasing thin veils
  float e=h+k, bw=min(.35,.45/D), tw=min(.46,(kn?mix(.5,.2,min(bl*(.35+x.y),1.)):.5)/D); float d=smoothstep(-.05,-.05+bw,e)*smoothstep(1.08,1.08-tw,e)*1.124/(1.13-.5*(bw+tw))*g*er; h=clamp(h,0.,1.); return d*tc*.62/D; }
`;
// ---- light reaching the low deck: for each sun ray, where it first meets cloud and how thick the cloud is
GLSL.shadow = GLSL.head + GLSL.field + `uniform vec2 uBC; uniform vec3 uSh; uniform float uBS; uniform float uBN; out vec4 o;
void main(){ vec2 q=uBC+(gl_FragCoord.xy/uBN-.5)/uBS, k=uSh.xy/uSh.z; vec4 f=fld(q+k*1.8); float L=lks(q+k*1.8).x, z1=f.x+(f.y-f.x)*1.25,z0=f.x-.05, l=max(0.,log2(2./(uBN*uBS))); const int N=30; float dz=(z1-z0)/float(N), tau=0., zf=-1., zl=z0, tc,up;
  for(int i=0;i<N;i++){ float z=z1-dz*(float(i)+.5); vec3 p=vec3(q+k*z,z); float s=lowD(p,f,L,l,0.,0.,tc,up); if(s>0.){ tau+=s*dz/uSh.z; if(zf<0.&&tau>.12) zf=z; zl=z; } }
  float e=0.; if(zf<0.){ zf=f.x; } else e=tau/max((zf-zl)/uSh.z,dz/uSh.z);
  float h=dec(hiV(q+k*(fld(q+k*f.z).z-.4),1.)); o=vec4(zf,e,tau,max(h-.03,0.)/max(uSh.z,.2)); }`;
GLSL.nlfun = `uniform sampler2D uNl,uOnl; uniform vec3 uEm;      // town lights seen by the VIIRS satellite (0..1), and the strength of emitted light at night
float town(vec2 p,float l){ vec2 u=uvOf(p), w=uvO(p); float wi=inW(u), a=0., b=0.; if(wi<1.&&w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.) b=textureLod(uOnl,w,max(l-2.,0.)).r; if(wi>0.) a=textureLod(uNl,u,l).r; return pow(mix(b,a,wi),1.43); }
`;
// ---- rain and snow from the weather radar: a veil below the clouds that takes light away. uRk = on, paint strength, top of the rain layer, how fine to look
GLSL.rain = `uniform sampler2D uRn,uOr,uPal; uniform vec4 uRk;
vec2 radar(vec2 p,float l){ vec2 u=uvOf(p); float w=inW(u); vec2 a=vec2(0.), b=vec2(0.); if(w>0.) a=textureLod(uRn,u,max(l,0.)).rg; if(w<1.){ vec2 o=uvO(p); if(o.x>0.&&o.x<1.&&o.y>0.&&o.y<1.) b=textureLod(uOr,o,max(l-2.,0.)).rg; } return mix(b,a,w); }      // r = intensity code, g = share of snow
float mmh(float c){ return c<.02?0.:(exp2(c*10.323)-1.)*.125; }
float rBeta(vec2 c){ float R=mmh(c.x); return R<=0.?0.:mix(.3113*pow(R,.66),3.827*pow(R,.7776),c.y); }      // light lost per km in rain and snow of R mm/h (Marshall and Palmer 1948, Stoelinga and Warner 1999)
vec4 paint(vec2 p,float l){ vec4 c=textureLod(uPal,vec2(radar(p,l).x*.99609+.00195,.5),0.); return vec4(pow(c.rgb,vec3(2.2)),c.a); }      // radar colour
vec3 rainy(vec3 rd,float d,float j,out float T){ T=1.; if(uRk.x<=0.) return vec3(0.); float zt=uRk.z, r0=RE+uCam.z, b=r0*rd.z, c=(uCam.z-zt)*(2.*RE+uCam.z+zt), D=b*b-c, t0=0., t1=min(d,170.); bool up=uCam.z>zt; if(up){ if(D<=0.||b>=0.) return vec3(0.); t0=c/(-b+sqrt(D)); if(t0>=d) return vec3(0.); t1=min(d,t0+170.); } else t1=min(t1,-b+sqrt(D));
  float od=0., hz=0., se=0., L=t1-t0, p=t0, h=length(rd.xy); vec3 tint=vec3(0.); const int N=12;      // se = how much of the view the rain takes; haze in front of far rain hides it
  for(int i=0;i<N;i++){ float x=float(i+1)/float(N), n=t0+L*(up?x:x*x), dt=n-p, t=p+dt*j, z=altAt(rd,t); vec2 q=mapAt(rd,t); float hq=hzB(q,z)*dt; p=n; hz+=hq; vec2 v=radar(q,log2(max(dt*h*.8,.01))); if(v.x<.02) continue; vec4 f=fld(q); float lc=loV(q,2.5), tp=min(mix(max(lks(q).w,f.x+.35),f.x+.35,smoothstep(.04,.16,lc)),zt-.1), k=1.-smoothstep(tp-.3,tp+.12,z); if(k<=0.) continue;
    vec2 w=bend(q); float ft=log2(max(dt*h,t*uRk.w)*58.+1e-3), s=textureLod(uN,vec3(w*.6+vec2(z*.16,0.),z*.05),ft).a; k*=mix(1.,clamp((s-.5)*3.2+1.,.25,2.2),.75); float o=rBeta(v)*k*dt*uRk.x, s1=exp(-od-hz+.5*hq)*(1.-exp(-o)); if(uRk.y>0.){ vec4 a=paint(q,1.); tint+=mix(vec3(.45),a.rgb,a.a*smoothstep(4.,14.,t))*s1; } se+=s1; od+=o; }
  if(se<=0.) return vec3(0.); T=1.-se; vec3 E=(sunT(6.,uSun.z)*max(uSun.z,0.)+ambient(uSun.z))*vec3(.95,1.,1.05)*uHaze.w/PI*mix(.58,.72,radar(uCam.xy,2.).y)*.85*underD(rd); return mix(E,E*(.15+1.9*tint/se),.6*uRk.y)*se; }
`;
GLSL.shfun = `uniform sampler2D uB; uniform vec2 uBC; uniform vec3 uSh; uniform float uBS;      // uSh = sun direction at the centre of the shadow map
float sunTau(vec3 p,float fb,float mz,out float tH){ vec2 uv=(p.xy-uSh.xy/uSh.z*p.z-uBC)*uBS+.5; tH=0.; float e=max(abs(uv.x-.5),abs(uv.y-.5)); if(e>.5) return fb; vec4 b=textureLod(uB,uv,0.); float sc=clamp(uSh.z/max(mz,.02),.3,5.); tH=b.w*sc; float v=min(max(b.x-p.z,0.)/uSh.z*b.y,b.z)*sc; return mix(v,fb,smoothstep(.42,.5,e)); }
`;

// ---- the view through the clouds
GLSL.cloud = GLSL.head + GLSL.atm + GLSL.tfun + GLSL.skyfun + GLSL.field + GLSL.mist + GLSL.shfun + GLSL.rain + `uniform sampler2D uOnl; uniform vec3 uEm; float town(vec2 p,float l){ vec2 w=uvO(p); return w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.?pow(textureLod(uOnl,w,max(l-2.,0.)).r,1.43):0.; }
layout(location=0) out vec4 oC; layout(location=1) out vec4 oD;
uniform sampler2D uScene; uniform vec3 uFw,uRt,uUp; uniform vec2 uTan,uRes,uJit; uniform float uPix,uSeed,uK,uDs,uTopZ,uAg,uDry; uniform int uSteps;
float HG(float c,float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5)); }
// thin ice cloud: light scattered by rough ice crystals (after Yang et al. 2013), circumsolar aureole and side-scattering calibrated to Cheongju photos (24 & 30 Dec 2026)
vec3 iceP(float c){ float a=acos(clamp(c,-1.,1.))*57.2958; vec3 q=(a-vec3(22.9,23.3,23.8))/1.7; return (.09*HG(c,.96)+.10*HG(c,.86)+.22*HG(c,.56)+.21/(4.*PI))*(1.+.17*exp(-q*q)*smoothstep(vec3(20.2,20.6,21.1),vec3(22.4,22.8,23.3),vec3(a))-.06*exp(-pow((a-19.6)/1.6,2.))); }
void main(){ vec2 fc=gl_FragCoord.xy+uJit, nd=fc/uRes*2.-1.; vec3 rd=normalize(uFw+nd.x*uTan.x*uRt+nd.y*uTan.y*uUp); oC=vec4(0.,0.,0.,1.); oD=vec4(0.,0.,0.,1.);
  float ts=texelFetch(uScene,ivec2(clamp(fc/uRes,vec2(0.),vec2(.9999))*vec2(textureSize(uScene,0))),0).a, tmax=ts>0.?ts:4000.;
  if(uHg.y>.5&&uHaze.x>2.&&uCam.z-uHg.x<.6){ if(mist(rd,1.,4)>9.) tmax=min(tmax,1.); else if(mist(rd,6.,6)>9.) tmax=min(tmax,6.); }      // inside fog nothing beyond it can be seen
  float r0=RE+uCam.z, q0=uCam.z*(2.*RE+uCam.z), c=length(rd.xy), mu=dot(rd,uSun); vec2 hd=c>1e-6?rd.xy/c:vec2(0.);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uSeed);
  float p1=HG(mu,.82)*.75+HG(mu,-.2)*.25, p2=HG(mu,.4), p3=HG(mu,.7)*.5+HG(mu,.1)*.2; p1=mix(.06,p1,uDry); p2=mix(.08,p2,uDry); p3=mix(.05,p3,uDry); vec3 pI=mix(vec3(.05),iceP(mu),uDry);      // rain clouds are too deep to glow around the sun
  float T=1.,ws=0.,wd=0.,t=.004+j*uDs; vec3 L=vec3(0.); float g1=.15;
  if(uCam.z>uTopZ){ float b=r0*rd.z, cc=(uCam.z-uTopZ)*(2.*RE+uCam.z+uTopZ), D=b*b-cc; if(D<=0.||b>=0.) return; t=cc/(-b+sqrt(D)); t+=j*min(t*uK,.08/max(-rd.z,.02)); }
  for(int i=0;i<uSteps;i++){ if(t>=tmax||T<.012) break; float q=q0+2.*r0*t*rd.z+t*t, r=sqrt(RE*RE+q), z=q/(r+RE), yz=r0+t*rd.z, sl=(r0*rd.z+t)/r; if(z>uTopZ&&sl>=0.) break; if(z<-.3) break;
    float x=t*c/yz; vec3 p=vec3(uCam.xy+hd*KM*RE*x*(1.-x*x*(.333333-.2*x*x)),z); vec4 f=fld(p.xy), x4=lks(p.xy); float foot=t*uPix, lod=max(0.,log2(foot*2.+1e-5)), nl=log2(foot*34.+1e-4), bu=float(i)/float(uSteps), ds=max(t*uK*(1.+10.*bu*bu*bu),uDs*(1.+2.*bu*bu)), sg=0.,tc,up; vec3 S=vec3(0.);
    float lo0=f.x-.1, lo1=f.x+(f.y-f.x)*1.42, hi0=x4.w<0.?f.z-2.7:x4.w-.35, hi1=f.z+.45;
    if(z>lo0&&z<lo1){ float th=f.y-f.x; ds=clamp(th*.11/max(abs(sl),.02),uDs,ds); float amp=.72*(1.-smoothstep(.07,.4,foot));
      sg=lowD(p,f,x4.x,lod,amp,nl,tc,up);
      if(sg>0.){ float mg=(hd.x*uSun.x+hd.y*uSun.y)*t*c/r+uSun.z*yz/r, mz=max(mg,.03); vec3 SL=sunT(2.,mg), am=ambient(mg); float tH,tU=tc*up, s=sunTau(p,tU/mz*.8,mz,tH);
        if(foot<.2&&s<14.){ float a,b,k=.07+foot*.6, fk=1.-smoothstep(.09,.2,foot); vec3 pp=p+uSun*k; s+=lowD(pp,f,x4.x,max(lod,1.4),amp,nl,a,b)*k*1.1*fk; k*=2.6; pp=p+uSun*k; s+=lowD(pp,f,x4.x,max(lod,1.6),amp,nl+1.,a,b)*k*.7*fk; }
        float hs=exp(-.3*tH), sc=tc*g1, dd=sc+2., kb=smoothstep(f.x,f.y+.4,uCam.z), kq=mix(sc/(sc+.6),1.,kb);      /* from below, thin cloud is darker than its thickness alone would say: photos of 27 Dec 2026 */  float m=clamp((tU+.35)/(s+.35),mz*.35,1.); m=mix(m,max(m,mz),smoothstep(3.,14.,tU)*.9); float te=min(tU,s);
        float J=m*mix(mix(mix(.2,.62,kq),mix(.5,1.,kq),smoothstep(.24,.42,mz)),1.,kb)*clamp((sc-g1*min(te*1.6,tc)+.5*kq)/dd,0.,1.)/PI; vec3 sun=SL*hs*mix(.58,.75,smoothstep(.13,.24,mz))*(exp(-s)*p1+exp(-.28*s)*p2*.42+J);
        float Td=1./(1.+.08*tH*mz); vec3 dif=(am*Td+sunT(6.,mg)*mz*max(Td-hs,0.))*mix(vec3(.95,1.,1.05),vec3(1.),Td), sky=dif/PI*clamp((sc-g1*tU+.8*mix(mix(.5,.85,smoothstep(.24,.42,mz)),1.,kq))/dd,0.,1.);      // under an upper deck the light is weaker, white and comes from everywhere
        vec3 gr=(SL*mz+am)*uAg/PI*uHaze.w*clamp((g1*tU+.8*mix(mix(.6,.9,smoothstep(.24,.42,mz)),1.,kq))/dd,0.,1.);
        S=sun+sky+gr; if(uEm.x>0.) S+=uEm*town(p.xy,3.2)*.30*exp(-max(p.z-f.x,0.)*1.3)*clamp((g1*tU+.8)/dd,0.,1.); }
      else if(tc==0.) ds*=1.7; }
    else if(z>hi0&&z<hi1){ ds=clamp((x4.w<0.?.075:clamp(.05*(f.z-x4.w),.07,.2))/max(abs(sl),.02),uDs*1.5,ds*1.5); float amp=.85*(1.-smoothstep(.4,1.6,foot)), vm=x4.w<0.?0.:hiV(p.xy,5.5); sg=highD(p,f,x4,vm,lod,amp,nl,tc,up);
      if(sg>0.){ float mg=(hd.x*uSun.x+hd.y*uSun.y)*t*c/r+uSun.z*yz/r, mz=max(mg,.03); vec3 SH=sunT(6.,mg), am=ambient(mg); float a,b, tU=(1.-up)*tc*.62, s=tU/mz*.5, mm=mz; if(foot<.6){ float dn=(1.-up)*max(f.z-x4.w,0.), s0=s; s=(foot<.08&&x4.w>=0.?highD(p+uSun*.07,f,x4,vm,max(lod,1.4),amp,nl,a,b)*.14+highD(p+uSun*.24,f,x4,vm,max(lod,1.4),amp,nl,a,b)*.26:highD(p+uSun*.22,f,x4,vm,max(lod,1.4),amp,nl,a,b)*.4)+highD(p+uSun*.75,f,x4,vm,max(lod,1.6),amp,nl+1.,a,b)*.75+(x4.w<0.?0.:s0*max(dn-1.1,0.)/max(dn,.1)); s=mix(s,s0,smoothstep(.25,.6,foot)); if(x4.w>=0.) mm=mix(mz,clamp((tU+.35)/(s+.35),mz*.35,1.),(.75+.25*x4.y)*(1.-smoothstep(.3,.6,foot))*(1.-.8*smoothstep(3.,14.,tU))); } float sc=tc*g1;
        vec3 sun=SH*(exp(-s)*p3+(.75+.25*exp(-.5*s))*mm*clamp((sc-g1*(1.-up)*tc+.3)/(sc+2.2),0.,1.)/PI*1.05); float tl=dec(loV(p.xy,lod+1.)), tn=1.-smoothstep(1.5,6.,tc); float lw=smoothstep(.13,.25,mz), td=1./(1.+.1125*tc); S=sun*mix(.45,1.3,lw)+mix(am,(am+SH*mz)*.5,smoothstep(3.,16.,tc)*(1.-up))/PI*(.45+.35*up)*mix(1.,1./(1.+.1125*tc*(1.-up)),.85)*mix(.8,1.,lw)+(SH*mz+am)*(uAg+.8*tl/(tl+8.9))/PI*td*mix(td,1.,.4)*mix(.45,1.,lw);
        if(tn>0.){ vec3 th=SH*2.*(exp(-1.3*s)*pI+.5*(1.-exp(-1.3*s))*mix(.06,.75*HG(mu,.58)+.042,uDry))+.82*(am+(SH*mz+am)*(uAg+.8*tl/(tl+8.9)))/PI; S=mix(S,th,tn); sg*=mix(1.,.81,tn); } }      // half of what ice crystals scatter goes almost straight on: it does not hide what is behind
      else if(tc==0.) ds*=2.; }
    else { float zt; if(sl>=0.) zt=z<=lo0?lo0:(z<=hi0?hi0:99.); else zt=z>=hi1?hi1:(z>=lo1?lo1:-99.);      // clear air: go straight to the next cloud level, then start at a random part of a step
      if(zt>90.){ if(sl>.001) break; ds=6.; } else if(zt<-90.){ if(ts>0.||z<0.) break; ds=6.; }
      else { float b=r0*rd.z, D=b*b-(uCam.z-zt)*(2.*RE+uCam.z+zt), st=clamp((f.y-f.x)*.11/max(abs(sl),.02),uDs,ds), far=max(3.,t*.14), g=D<0.?far:(sl>=0.?-b+sqrt(D):-b-sqrt(D))-t; ds=g>=far?far:max(g,0.)+st*(.05+.95*fract(j+float(i)*.618034)); } }
    ds=min(ds,max(tmax-t,.002));
    if(sg>0.&&uRk.y>0.){ vec4 a=paint(p.xy,max(lod-1.,0.)); S*=mix(vec3(1.),.25+1.7*a.rgb,a.a*.55*smoothstep(uHaze.z+.2,uHaze.z+2.2,uCam.z)*uRk.y); }
    if(sg>0.){ float a=1.-exp(-sg*ds), w=T*a; L+=w*S; ws+=w*t; wd+=w; T*=1.-a; }
    t+=ds; }
  float dm=wd>1e-4?ws/wd:0.; T=T<.02?0.:T;
  if(wd>1e-4){ vec3 Ta; vec3 A=air(rd,dm,mist(rd,dm,10),Ta); L=L*Ta+A*(1.-T); if(uAk.x>0.){ float hu=(1.-exp(-.013*max(dm-12.,0.)))*smoothstep(0.,.4,uAk.x); L=mix(L,skyL(rd).rgb*(1.-T),hu); }      /* damp air just under the clouds: from the ground their pattern fades to 2 % at about 40 km (photos of 27 Dec 2026, hills still clear at 20 km) */ float Tr; vec3 W=rainy(rd,dm,j,Tr); L=L*Tr+W*(1.-T); } else L=vec3(0.);
  oC=vec4(L,T); oD=vec4(dm,0.,0.,1.); }`;

// ---- temporal clean-up: reuse earlier frames by re-projecting them
GLSL.resolve = `#version 300 es
precision highp float; uniform sampler2D uC,uD,uHist; uniform vec3 uFw,uRt,uUp,pFw,pRt,pUp,uMove; uniform vec2 uTan,pTan,uRes,uOut,uJit; uniform float uMix,uPad; out vec4 o;
void main(){ vec2 uv=gl_FragCoord.xy/uOut, nd=uv*2.-1.; vec3 rd=normalize(uFw+nd.x*uTan.x*uRt+nd.y*uTan.y*uUp); vec2 cu=uv-uJit/uRes, px=1./uRes;
  vec4 c=textureLod(uC,cu,0.), m1=vec4(0.), m2=vec4(0.); float d=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 q=textureLod(uC,cu+vec2(x,y)*px,0.); m1+=q; m2+=q*q; d=max(d,textureLod(uD,cu+vec2(x,y)*px,0.).r); }
  m1/=9.; m2=sqrt(max(m2/9.-m1*m1,0.)); if(d<=0.) d=400.;
  vec3 P=rd*d+uMove; float w=dot(P,pFw); vec2 pn=vec2(dot(P,pRt)/pTan.x,dot(P,pUp)/pTan.y)/w; vec2 pu=pn*.5+.5;
  vec2 fp=fract(cu*uRes)-.5; float near=exp(-2.2*dot(fp,fp)); float a=clamp(uMix*mix(.45,1.25,near),0.,1.);
  if(w<=0.||pu.x<0.||pu.y<0.||pu.x>1.||pu.y>1.) a=1.; vec4 h=textureLod(uHist,pu,0.); vec4 pd=vec4(vec3(uPad),.002), lo=m1-m2*1.6-pd, hi=m1+m2*1.6+pd; h=clamp(h,lo,hi); o=mix(h,c,a); if(!(o.a>=0.)) o=c; }`;

// ---- heights and pictures of the ground: three windows of detail around the eye on top of coarse maps
GLSL.geo = `#version 300 es
precision highp float; precision highp int; uniform sampler2D uR,uB; uniform vec3 uO; out vec4 o;      // fine heights = 256 m heights + a detail picture
vec2 B(ivec2 i){ return texelFetch(uB,clamp(i,ivec2(0),ivec2(129)),0).rg; }
vec2 H(ivec2 g){ vec2 b=(uO.xy+vec2(g)+.5)/8.+.5; ivec2 i=ivec2(floor(b)); vec2 f=b-vec2(i); vec2 h=mix(mix(B(i),B(i+ivec2(1,0)),f.x),mix(B(i+ivec2(0,1)),B(i+ivec2(1,1)),f.x),f.y); if(uO.z>0.) h.x+=(texelFetch(uR,g+1,0).g*255.-128.)*uO.z; h.x=max(h.x,0.); return h; }
void main(){ ivec2 g=ivec2(gl_FragCoord.xy-uO.xy); vec2 h=H(g); float a=texelFetch(uR,g+1,0).a*255., w=uO.z>0.?(a>253.?0.:a>245.?1.:-(240.-a)/200.):h.y;      // w: 1 = water, below 0 = street light
  o=vec4(h.x/1000.,(H(g+ivec2(1,0)).x-H(g-ivec2(1,0)).x)/64.,(H(g-ivec2(0,1)).x-H(g+ivec2(0,1)).x)/64.,w); }`;
// the detailed town has its own ground, so the land is levelled there and the plain boxes are left out
GLSL.twn = `uniform vec4 uTn; uniform vec2 uTz;      // origin of its grid (map km) and its turn; height of its ground (km), and how far it is in use
float inTown(vec2 p){ vec2 d=(p-uTn.xy)/KM, e=abs(vec2(d.x*uTn.z+d.y*uTn.w,d.y*uTn.z-d.x*uTn.w)-vec2(-1.,.75))-vec2(5.,3.75); return max(e.x,e.y); }      // km to its edge, below 0 inside
`;
GLSL.hfun = GLSL.twn + `
uniform sampler2D uG0,uG1,uDem,uOd; uniform vec4 uW0,uW1,uW2;      // windows: centre x, y, reach, how far faded in
vec2 tw(vec2 p,float s){ return vec2(p.x+500.,472.-p.y)/s; }
float wn(vec2 p,vec4 w){ if(w.w<=0.) return 0.; vec2 d=abs(p-w.xy); return w.w*(1.-smoothstep(w.z*.78,w.z,max(d.x,d.y))); }
float h8(float c){ float v=max((c*255.-14.)/241.,0.); return 2.75*v*v; }
float farH(vec2 p,float l){ vec2 u=uvOf(p); float wi=inW(u), a=0.; if(wi<1.){ vec2 w=uvO(p); a=(w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.)?h8(textureLod(uOd,w,max(l-2.6,0.)).r):0.; } if(wi>0.) a=mix(a,h8(textureLod(uDem,u,max(l,0.)).r),wi); return a; }
float hgt(vec2 p,float s){ float k=inW(uvOf(p)), w0=wn(p,uW0)*k, w1=wn(p,uW1)*k, h=0.; if(w0<1.){ if(w1<1.) h=farH(p,log2(s*2.)); if(w1>0.) h=mix(h,textureLod(uG1,tw(p,131.072),max(0.,log2(s/.256))).x,w1); } if(w0>0.) h=mix(h,textureLod(uG0,tw(p,32.768),max(0.,log2(s/.032))).x,w0); if(uTz.y>0.){ float e=inTown(p); if(e<.8) h=mix(h,uTz.x-.008*(1.-smoothstep(-.06,0.,e)),uTz.y*(1.-smoothstep(0.,.8,e))); } return h; }
`;
// shadow of the buildings, and a short way to add the air over a few kilometres
GLSL.bsh = `uniform sampler2D uBh; uniform vec4 uSw;
float bShade(vec2 p,float z){ if(uSw.w<=0.) return 1.; vec2 u=(p-uSw.xy)*uSw.z; float e=max(abs(u.x),abs(u.y)); if(e>.5) return 1.; float v=textureLod(uBh,u+.5,0.).r, h=v*v*560.; return mix(1.-smoothstep(z+.3,z+2.4,h),1.,smoothstep(.42,.5,e)); }
`;
GLSL.eyepos = `uniform vec3 uFw,uRt,uUp; uniform vec2 uTan,uJ; uniform float uNz;
vec3 seen(vec2 Q,float h){ float r=length(Q)/KM, ph=r/RE, sh=sin(ph*.5); vec2 d=r>1e-7?Q/(r*KM):vec2(0.); return vec3(d*(RE+h)*sin(ph),h*cos(ph)-2.*RE*sh*sh-uCam.z); }
vec4 onScreen(vec3 R){ float w=dot(R,uFw); return vec4(dot(R,uRt)/uTan.x+uJ.x*w,dot(R,uUp)/uTan.y+uJ.y*w,w-2.*uNz,w); }
`;

// ---- land and sea on a round Earth
GLSL.landv = GLSL.head + GLSL.hfun + GLSL.mistS + GLSL.eyepos + `layout(location=0) in vec2 aP; uniform vec3 uRing; uniform float uHead,uSpan; out vec3 vR; out vec2 vQ; out float vH;
void main(){ float s=aP.x, r=uRing.x*(exp(uRing.y*s)-1.), a=uHead+(aP.y-.5)*uSpan; vQ=vec2(sin(a),cos(a))*r; float h=hgt(uCam.xy+vQ,max((r+uRing.x)*uRing.y/uRing.z*.8,.004)); vR=seen(vQ,h); float d=max(length(vR),1e-4); vH=mist(vR/d,d,10); gl_Position=onScreen(vR); }`;
GLSL.land = GLSL.head + GLSL.atm + GLSL.tfun + GLSL.skyfun + GLSL.shfun + GLSL.nlfun + GLSL.hfun + GLSL.bsh + `in vec3 vR; in vec2 vQ; in float vH; out vec4 o; uniform sampler2D uC0,uC1,uC2,uGnd,uOg;
ROADS_ uniform sampler3D uN; uniform float uPixS,uTc,uSnow;
vec4 tap(sampler2D T,vec2 p,float s,vec2 ax,float l){ vec2 u=tw(p,s), a=vec2(ax.x,-ax.y)/s; return textureLod(T,u,l)*.5+(textureLod(T,u+a,l)+textureLod(T,u-a,l))*.25; }
void main(){ float d=length(vR); vec3 rd=vR/d; vec2 p=uCam.xy+vQ, u=uvOf(p), uo=uvO(p); vec3 n=normalize(vec3(vR.xy,vR.z+RE+uCam.z)); float ci=-dot(rd,n), wi=inW(u), fa=d*uPixS/max(ci,.03), foot=d*uPixS/sqrt(max(ci,.03));
  bool off=uo.x<0.||uo.x>1.||uo.y<0.||uo.y>1.; vec2 ax=normalize(rd.xy+1e-6)*fa*.3; float A=0., Ag=0., wat=0., st=0., s0, w; vec3 g=vec3(0.), e=vec3(0.); vec4 q;      // g = colour, e = height and slope, A and Ag = how much of them is settled
  w=wn(p,uW0)*wi*(1.-smoothstep(.08,.16,foot)); if(w>0.){ q=tap(uC0,p,32.768,ax,max(0.,log2(foot/.016+1e-5)-.6)); g=q.rgb*w; A=q.a*w; q=textureLod(uG0,tw(p,32.768),max(0.,log2(foot/.032+1e-5)-.4)); e=q.xyz*w; wat=max(q.w,0.)*w; st=max(-q.w,0.)*w; Ag=w; } float lamp=0., Rk=0.; vec3 ra=vec3(0.); s0=Ag;
  if(A<.995||Ag<.995){ w=wn(p,uW1)*wi; if(w>0.){ if(A<.995){ q=tap(uC1,p,131.072,ax,max(0.,log2(foot/.064+1e-5)-.6)); float k=(1.-A)*w; g+=q.rgb*k; A+=q.a*k; } if(Ag<.995){ q=textureLod(uG1,tw(p,131.072),max(0.,log2(foot/.256+1e-5)-.4)); float k=(1.-Ag)*w; e+=q.xyz*k; wat+=q.w*k; Ag+=k; } } }
  if(A<.995){ w=wn(p,uW2)*wi; if(w>0.){ q=tap(uC2,p,524.288,ax,max(0.,log2(foot/.256+1e-5)-.6)); float k=(1.-A)*w; g+=q.rgb*k; A+=q.a*k; } }
  if(A<.995){ vec3 b=vec3(0.); if(wi<1.) b=textureLod(uOg,uo,max(0.,log2(foot/3.+1e-5))).rgb; if(wi>0.) b=mix(b,textureLod(uGnd,u,max(0.,log2(foot+1e-5)-.5)).rgb,wi); g+=b*(1.-A); }
  if(Ag<.995){ float l=log2(foot*2.+1e-5)-.5, s=max(mix(3.,.5,wi),foot*1.2), c=wi>.5?textureLod(uDem,u,max(0.,l)).r:textureLod(uOd,uo,max(0.,l-2.6)).r; vec3 b=vec3(h8(c),(farH(p+vec2(s,0.),l)-farH(p-vec2(s,0.),l))/(2.*s),(farH(p+vec2(0.,s),l)-farH(p-vec2(0.,s),l))/(2.*s)); e+=b*(1.-Ag); wat+=(1.-smoothstep(5.,9.,c*255.))*(1.-Ag); }
  if(uTz.y>0.){ float k=uTz.y*(1.-smoothstep(0.,.8,inTown(p))); e=mix(e,vec3(uTz.x,0.,0.),k); }
  if(off) wat=1.; float h=e.x; vec2 sl=e.yz*smoothstep(.008,.05,length(e.yz)); vec3 N=normalize(vec3(-sl,1.)); g=pow(g,vec3(2.2))*.5;
  float mg=dot(n,uSun), mz=max(mg,.02), tH, tau=sunTau(vec3(p,h),0.,mz,tH), dir=exp(-.3*tau-.3*tH), tv=(tau+tH*.7)*mz, tot=1./(1.+.75*.15*tv); vec3 SG=sunT(.1+h,mg), am=ambient(mg), col=vec3(0.), sL=normalize(vec3(uSun.xy-mg*n.xy,max(mg,.001))), vL=normalize(vec3(-rd.xy-ci*n.xy,max(ci,.001)));
  float b1=textureLod(uN,vec3(p*3.1,.77),max(0.,log2(foot*300.+1e-4))).a, b2=textureLod(uN,vec3(mat2(.8,.6,-.6,.8)*p*13.7,.2),max(0.,log2(foot*1300.+1e-4))).a, b3=textureLod(uN,vec3(mat2(.6,-.8,.8,.6)*p*61.,.5),max(0.,log2(foot*5800.+1e-4))).a;
  if(wat<.98){ float hf=(b2-.5)*.55*(1.-smoothstep(.006,.02,foot))+(b3-.5)*.75*(1.-smoothstep(.0015,.006,foot)); float nl=max(dot(N,sL),0.)*step(0.,mg)*bShade(p,0.); vec3 al=min(mix(vec3(dot(g,vec3(.3,.6,.1))),g,1.12)*1.18+.004,.75)*clamp(1.+hf*.6,.45,1.7); ROADA_ float sn=0.; if(uSnow>0.&&!off){ if(wi<1.) sn=textureLod(uOg,uo,max(0.,log2(foot/3.+1e-5))).a; if(wi>0.) sn=mix(sn,textureLod(uGnd,u,max(0.,log2(foot+1e-5)-.5)).a,wi); sn*=uSnow; } if(sn>.03){ float slp=smoothstep(.45,.86,N.z), asp=clamp(-N.y*.12,-.08,.10), snN=(b1-.5)*.28+(b2-.5)*.20*(1.-smoothstep(.02,.08,foot))+(b3-.5)*.14*(1.-smoothstep(.003,.015,foot)), veg=smoothstep(.025,.11,dot(al,vec3(.3,.6,.1))); float sc=smoothstep(.03,.16,sn)*clamp(smoothstep(.08,.70,sn+snN*(1.-sn*.55)+asp-(1.-veg)*.10)*slp,0.,1.); if(Rk>0.) sc*=1.-Rk*smoothstep(.18,.06,dot(ra,vec3(.3,.6,.1)))*(1.-smoothstep(.55,.92,sn))*.65; al=mix(al,vec3(.66,.70,.75)*clamp(1.+hf*.22,.85,1.12),sc); } vec3 E=SG*(nl*dir+mz*max(tot-dir,0.)+.10*mz*tot)+am*mix(1.,tot,.7)*1.45*(.7+.3*N.z); col=al*E/PI; }
  if(wat>.02){ vec2 pw=p+.11*vec2(sin(p.y*2.3+1.7*sin(p.x*.71)),sin(p.x*1.9+1.9*sin(p.y*.83))); float bw=textureLod(uN,vec3(pw*3.1,.77),max(0.,log2(foot*300.+1e-4))).a, hf=(bw-.5)*.7*(1.-smoothstep(.02,.07,foot))+(b2-.5)*.7*(1.-smoothstep(.008,.03,foot)); vec3 al=off?vec3(.006,.013,.03):min(g,.25)+.01; float cv=max(vL.z,.02), W=.028; vec2 q1=mat2(.8,.6,-.6,.8)*pw+.02*sin(p.yx*31.), q2=mat2(.29,.957,-.957,.29)*pw; float sw=textureLod(uN,vec3(q2*3.7,.2),max(0.,log2(foot*355.))).a-.5; vec2 wp=vec2(bw-.5,sw); q1+=wp*.085; q2+=wp.yx*.06; vec2 wv=(vec2(textureLod(uN,vec3(q1*19.,.4),max(0.,log2(foot*1820.))).a,textureLod(uN,vec3(q2*29.,.9),max(0.,log2(foot*2780.))).a)-.5)*(.75+2.2*sw)*(1.-smoothstep(.002,.012,foot))+sw*.35*(1.-smoothstep(.01,.06,foot)); vec3 wn_=normalize(vec3(wv*.22,1.));
    float fr=.02+.98*pow(1.-max(dot(vL,wn_),.0),5.)*.6; vec3 H=normalize(sL+vL); float hz=dot(H,wn_), t2=(1.-hz*hz)/(hz*hz); float gl=exp(-t2/W)/(PI*W)*(.02+.98*pow(1.-max(dot(H,vL),0.),5.))/(4.*max(cv,.12)*pow(max(hz,.2),4.))*step(0.,mg);
    vec3 sk=(am*1.1)/PI; if(uCam.z<30.){ vec3 rf=reflect(rd,normalize(n+vec3(wv*.22,0.))); rf.z=abs(rf.z)+.05; sk=mix(sk,skyL(normalize(rf)).rgb,1.-smoothstep(12.,30.,uCam.z)); } sk=mix(sk,(SG*mz+am)/PI*max(tot,uHaze.w)*.9,uTc); vec3 cs=al*(SG*mz*tot+am*tot)/PI*(1.+hf*.25)+fr*sk*mix(1.,tot,.6*(1.-uTc))+SG*gl*dir; col=mix(col,cs,wat); }
  if(uEm.x>0.){ float lf=max(0.,log2(foot+1e-5)), t=town(p,lf), far=smoothstep(.02,.12,foot), c1=textureLod(uN,vec3(p*2.3,.13),max(0.,log2(foot*220.+1e-4))).r; vec3 lc=mix(vec3(1.,.82,.62),vec3(1.,1.15,1.35),smoothstep(.3,1.,t));      // far away: the satellite's light map; near: lamps along the real roads
    vec3 near=mix(vec3(1.,.92,.75),vec3(.95,1.3,1.85),smoothstep(.45,.62,c1))*pow(st,1.8)*mix(.20,.60,smoothstep(.004,.02,foot))*mix(.62+.76*b2,1.,smoothstep(.02,.08,foot))*mix(1.,.30,Rk)+lc*t*t*.03; ROADN_ float gy=dot(g,vec3(.3,.6,.1)), tr=mix((1.-smoothstep(.05,.17,length(e.yz)))*clamp(pow(gy/.13,1.7),.06,2.6),1.,smoothstep(.3,1.4,foot)); float grain=mix(.25+1.9*smoothstep(.42,.75,b1),1.,smoothstep(.005,.025,foot)); col+=uEm*mix(lc*t*t*mix(.17,.62,smoothstep(10.,70.,uCam.z))*grain*tr*(1.-.9*wat),near,s0*(1.-far*.5)); }
  vec3 Ta; vec3 Ai=air(rd,d,vH,Ta); o=vec4(col*Ta+Ai,d); }`;
// near the ground a second version adds the painted streets. It leaves out the two pictures of far-away lands, since a phone allows 16 pictures at most
GLSL.land1 = GLSL.land.replace('ROADS_', `uniform highp sampler2DArray uRd; uniform vec4 uRw[4]; uniform vec4 uRf;      // uRw = eye from the middle of each picture (m), 1 / its size, how far it is in use
vec4 street(vec2 q,out float k){ vec4 c=vec4(0.); float a=0.; vec2 gx=dFdx(q), gy=dFdy(q); for(int i=0;i<4;i++){ vec4 w=uRw[i]; if(w.w<=0.||a>.995) continue; vec2 u=(q+w.xy)*w.z; float e=max(abs(u.x),abs(u.y)), f=w.w*(1.-smoothstep(.40,.485,e))*(1.-a); if(f>0.){ vec2 A=gx*w.z, B=gy*w.z; float la=dot(A,A), lb=dot(B,B); vec4 t; if(i<2&&max(la,lb)>9.*min(la,lb)){ vec2 m=la>lb?A:B; if(la>lb) A*=.2; else B*=.2; t=vec4(0.); for(int j=-2;j<=2;j++) t+=textureGrad(uRd,vec3(u+.5+m*.2*float(j),float(i)),A,B); t*=.2; } else t=textureGrad(uRd,vec3(u+.5,float(i)),A,B); c+=t*f; a+=f; }      /* seen along the ground: five reads in a row keep the paint sharp */ } k=a; return a>0.?c/a:c; }`)
  .replace('ROADA_', `float rk; vec4 rc=street(vQ*1000.,rk); Rk=rk*uRf.x*(1.-smoothstep(3.,14.,foot*1000.)); if(uTz.y>0.) Rk*=smoothstep(-.02,.02,inTown(p)); if(Rk>0.){ ra=rc.rgb*rc.rgb; if(foot<.00006){ vec2 q2=vQ*1000.+uRf.zw; float fm=foot*1000., k1=1.-smoothstep(.012,.05,fm), k2=1.-smoothstep(.003,.012,fm); ra*=clamp(1.+(textureLod(uN,vec3(q2*.5,.31),max(0.,log2(fm*48.+1e-4))).a-.5)*.40*k1+(textureLod(uN,vec3(q2*2.+.37,.63),max(0.,log2(fm*192.+1e-4))).a-.5)*.55*k2+(textureLod(uN,vec3(q2*8.+.11,.17),max(0.,log2(fm*768.+1e-4))).a-.5)*.30*k2,.45,1.7); } al=mix(al,ra,Rk); lamp=rc.a*Rk; }`)
  .replace('ROADN_', `if(Rk>0.){ near=near*mix(1.,dot(ra,vec3(.3,.6,.1))/.16,Rk)+vec3(1.,.80,.55)*ra*lamp*lamp*4.2; }`).replace('uniform sampler2D uC0,uC1,uC2,uGnd,uOg;', 'uniform sampler2D uC0,uC1,uC2,uGnd;\n#define uOg uGnd\n').replace('uniform sampler2D uNl,uOnl;', 'uniform sampler2D uNl;\n#define uOnl uNl\n');
GLSL.land = GLSL.land.replace('ROADS_', '').replace('ROADA_', '').replace('ROADN_', '');


// ---- buildings: one box each, 8 bytes, with a ridge for roofs that have one
GLSL.boxfun = `layout(location=0) in uvec2 aB; uniform vec4 uCell;      // cell corner x, y, size, and how far this class is drawn (km)
struct Box{ vec2 c,r,d; float L,W,h; uint k,roof,seed,fl; };
float sq(uint v,float m){ float f=float(v&255u)/255.; return f*f*m; }
Box box(){ Box b; b.r=vec2(float(aB.x&4095u)+.5,-(float((aB.x>>12)&4095u)+.5))/4096.*uCell.z; b.c=uCell.xy+b.r; b.L=max(sq(aB.x>>24,400.),2.5); b.W=max(sq(aB.y,200.),2.); float a=float((aB.y>>8)&255u)/256.*PI; b.d=vec2(cos(a),sin(a)); b.h=max(sq(aB.y>>16,560.),2.2); uint t=aB.y>>24; b.k=t&7u; b.roof=(t>>3)&15u; b.fl=t>>7; b.seed=(aB.x*2654435761u)^(aB.y*1597334677u); b.seed^=b.seed>>15; if(uTz.y>.5&&inTown(b.c)<0.) b.h=-1.; return b; }
vec3 corner(Box b,int v,float sink){ if(b.roof==15u&&b.k==1u) sink=-max(b.h-1.8,0.); float up=b.roof==15u?0.:b.k==0u?min(b.W*.27,2.6):b.k==4u?min(b.W*.06,2.5):b.k==5u?min(b.W*.24,1.7):b.k==7u?min(b.W*.45,b.h*.45):0.; up=min(up,b.h*.5); if(v>7) return vec3((v==8?-.5:.5)*b.L,0.,b.h); int q=v&3; return vec3(vec2(q==0||q==3?-.5:.5,q<2?-.5:.5)*vec2(b.L,b.W),v<4?-sink:b.h-up); }
vec2 turn(Box b,vec2 m){ return (b.d*m.x+vec2(-b.d.y,b.d.x)*m.y)/1000.; }
`;
GLSL.boxv = GLSL.head + GLSL.hfun + GLSL.mistS + GLSL.eyepos + GLSL.boxfun + `uniform vec2 uRel; out float vH; out vec3 vR,vM; flat out vec2 vD; flat out vec4 vS; flat out uvec3 vK; flat out uint vF;
void main(){ Box b=box(); vF=b.fl; vec2 q=uRel+b.r; float g=1.-smoothstep(.84,1.,length(q)/uCell.w); if(g<=0.||b.h<0.){ gl_Position=vec4(2.,2.,2.,1.); return; } b.h*=g; float gr=hgt(b.c,.03); vec3 m=corner(b,gl_VertexID,4.+.12*b.L); vR=seen(q+turn(b,m.xy),gr+m.z/1000.); vM=m; vD=b.d; vS=vec4(b.L,b.W,b.h,gr); vK=uvec3(b.k,b.roof,b.seed); float d=max(length(vR),1e-4); vH=mist(vR/d,d,3); gl_Position=onScreen(vR); }`;
GLSL.box = GLSL.head + GLSL.atm + GLSL.tfun + GLSL.skyfun + GLSL.shfun + GLSL.bsh + `in float vH; in vec3 vR,vM; flat in vec2 vD; flat in vec4 vS; flat in uvec3 vK; flat in uint vF; out vec4 o; uniform vec3 uEl; uniform float uLit,uShop,uSnow; uniform sampler2D uGnd; uniform highp sampler2DArray uRd; uniform vec4 uRw[4];
const vec3 PAL[16]=vec3[16](vec3(.42,.41,.39),vec3(.30,.30,.30),vec3(.17,.17,.18),vec3(.17,.33,.22),vec3(.28,.42,.32),vec3(.13,.27,.50),vec3(.32,.47,.62),vec3(.62,.62,.60),vec3(.46,.22,.13),vec3(.27,.13,.10),vec3(.50,.44,.35),vec3(.14,.17,.23),vec3(.30,.22,.15),vec3(.05,.06,.09),vec3(.60,.63,.62),vec3(.52,.45,.28));
const vec3 WAL[32]=vec3[32](vec3(.56,.52,.45),vec3(.36,.20,.14),vec3(.60,.59,.56),vec3(.44,.42,.39), vec3(.38,.21,.15),vec3(.52,.47,.39),vec3(.50,.49,.47),vec3(.33,.24,.19), vec3(.66,.65,.61),vec3(.60,.57,.50),vec3(.58,.59,.60),vec3(.64,.60,.52), vec3(.40,.43,.46),vec3(.52,.51,.49),vec3(.24,.28,.33),vec3(.46,.44,.41), vec3(.56,.58,.60),vec3(.42,.50,.58),vec3(.62,.61,.57),vec3(.48,.47,.45), vec3(.62,.65,.64),vec3(.60,.63,.62),vec3(.64,.66,.66),vec3(.57,.60,.60), vec3(.55,.49,.41),vec3(.45,.27,.19),vec3(.58,.57,.54),vec3(.50,.47,.43), vec3(.40,.22,.16),vec3(.62,.61,.58),vec3(.36,.30,.26),vec3(.50,.45,.38));
float hs(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; return float(v.x&0xffffffu)/16777215.; }
vec3 airN(vec3 rd,float d,float h1,out vec3 T){ float h0=max(uCam.z,0.), a=max(h1,0.); vec2 k=vec2(HR,3.), m; for(int i=0;i<2;i++){ float x=(a-h0)/k[i]; m[i]=exp(-h0/k[i])*(abs(x)<1e-3?1.-.5*x:(1.-exp(-x))/x); } vec3 od=(BR*m.x+HZ*.0035*m.y)*d+hzC()*vH; T=exp(-od); vec4 s=skyL(rd); float oi=max(-log(max(s.a,1e-5)),od.g); return s.rgb*(1.-T)/max(1.-exp(-od*oi/max(od.g,1e-6)),1e-4)*mix(1.,mix(.07,.8,smoothstep(10.,110.,d)),uDw.x); }
void main(){ float d=length(vR); vec3 rd=vR/d, c=cross(dFdx(vM),dFdy(vM)), nm=normalize(c); vec3 N=vec3(vD*nm.x+vec2(-vD.y,vD.x)*nm.y,nm.z); if(dot(N,rd)>0.){ N=-N; nm=-nm; } uint k=vK.x, sd=vK.z; float r1=float(sd&255u)/255., r2=float((sd>>8)&255u)/255., mg=uSun.z, mz=max(mg,.02), h=vS.w+vM.z/1000.; vec2 p=uCam.xy+vR.xy; bool roof=nm.z>.3; vec3 al, em=vec3(0.), sp=vec3(0.);
  if(roof&&vK.y==15u){ float e2=vS.y*.5-abs(vM.y), f2=max(fwidth(vM.x),fwidth(vM.y)); al=mix(vec3(.50,.49,.47),vec3(.23,.23,.24),smoothstep(.5-f2*.5,.9+f2*.5,e2)); al=mix(al,vec3(.62),(1.-smoothstep(.09,.09+f2,abs(vM.y)))*step(.5,fract(vM.x/10.))*(1.-smoothstep(.15,.6,f2))); em=uEl*vec3(1.,.70,.40)*mix(.14,.42,uLit); } else if(roof){ al=PAL[vK.y]*(.86+.28*r1); if(k!=0u&&k!=4u&&k!=5u&&k!=7u){ float ed=min(vS.x*.5-abs(vM.x),vS.y*.5-abs(vM.y)), f=max(fwidth(vM.x),fwidth(vM.y)); al=mix(WAL[k*4u+(sd>>16&3u)]*.92,al,smoothstep(.35-f*.5,.7+f*.5,ed)); vec2 gq=floor(vM.xy/5.5); float ob=hs(uvec3(ivec3(ivec2(gq)+64,int(sd&1023u)))); if(ob>.86&&ed>1.5) al=mix(al,vec3(.36,.36,.35)+.2*(ob-.93),1.-smoothstep(1.,4.,f)); } else if(k==4u) al*=1.+.07*sin(vM.x*2.1)*(1.-smoothstep(.4,1.5,fwidth(vM.x))); if(uSnow>0.){ float sn=textureLod(uGnd,uvOf(p),0.).a*uSnow; if(sn>.06){ float sc=smoothstep(.06,.22,sn)*smoothstep(.12,.72,sn+(r1-.5)*.22)*smoothstep(.45,.82,nm.z); al=mix(al,vec3(.66,.70,.75),sc*.92); } } }
  else if(vK.y==15u){ al=vec3(.46,.455,.44)*(.86+.2*r2); em=uEl*uLit*vec3(1.,.70,.40)*al*.25; } else { al=WAL[k*4u+(sd>>16&3u)]*(.78+.2*r2); bool sx=abs(nm.x)>abs(nm.y); bool isG=vF==1u; if(isG) al=mix(vec3(.13,.23,.35),vec3(.62,.61,.58),step(.84,fract((sx?vM.y:vM.x)/12.))); float u=sx?vM.y+vS.y*.5:vM.x+vS.x*.5, len=sx?vS.y:vS.x; vec2 cell=k==2u?vec2(3.4,2.85):k==3u?vec2(1.9,3.7):k==6u?vec2(3.2,3.6):k==4u?vec2(5.5,4.5):vec2(3.1,2.95), sz=k==2u?(sx?vec2(.34,.40):vec2(.80,.52)):k==3u?vec2(.86,.66):k==6u?vec2(.66,.50):k==4u?vec2(.40,.22):vec2(.46,.44);
    // shops at street level: where the light of street lamps reaches the foot of this side
    float bl=max(fwidth(u),fwidth(vM.z)), shop=0.; if(uShop>0.&&k!=2u&&(k!=4u||vS.z>6.5)&&k!=5u&&uRw[2].w>0.&&d<.7&&vS.z>3.4){ vec2 mid=(p-uCam.xy)*1000.-(vD*vM.x+vec2(-vD.y,vD.x)*vM.y)+N.xy*((sx?vS.x:vS.y)*.5+5.), t=vec2(-N.y,N.x)*min(len*.3,9.); float la=0.; for(int i=-1;i<2;i++){ vec2 q=(mid+t*float(i)+uRw[2].xy)*uRw[2].z; if(max(abs(q.x),abs(q.y))<.45) la=max(la,textureLod(uRd,vec3(q+.5,2.),2.).a); } shop=step(.045+(k==4u?.04:.30)*hs(uvec3(sd,sx?3u:5u,nm.x+nm.y>0.?7u:2u)),la)*(1.-smoothstep(.45,.7,d)); }
    bool tall=k==2u&&vS.z>26., modern=tall&&float(sd>>9&7u)<(vS.z>48.?6.5:3.5); if(shop>0.&&(k<2u||k==4u)){ cell=vec2(3.6,3.4); sz=vec2(.72,.56); } if(tall&&!sx) sz=vec2(.70,.62);
    cell.x=len/max(1.,floor(len/cell.x+.5)); vec2 uv=vec2(u,vM.z)/cell, id=floor(uv), f=abs(fract(uv)-.5)*2., aw=vec2(fwidth(u),fwidth(vM.z))/cell*1.6; vec2 mm=1.-smoothstep(sz-aw,sz+aw,f); float avg=sz.x*sz.y, far=smoothstep(.5,1.3,max(aw.x,aw.y)), win=mix(mm.x*mm.y,avg,far); if(k==5u) win=0.; win*=step(0.,vM.z); vec2 wm=(fract(uv)-.5)*cell; float det=1.-smoothstep(.02,.09,bl);
    if(modern){      // towers of the last twenty years: white frames around groups of floors, darker panels set back between them
      float gw=3.+float(sd>>12&1u), gh=4.+float(sd>>13&3u), cg=floor(uv.x/gw), yo=floor(hs(uvec3(uint(cg)+3u,sd&2047u,1u))*gh); vec2 e=vec2(abs(fract(uv.x/gw)-.5)*gw*cell.x,abs(fract((uv.y+yo)/gh)-.5)*gh*cell.y), lim=vec2(gw*cell.x*.5-.48,gh*cell.y*.5-.45); float fr=max(smoothstep(lim.x-bl,lim.x+bl,e.x),smoothstep(lim.y-bl,lim.y+bl,e.y)); float pn=hs(uvec3(uint(cg)+17u,uint(floor((uv.y+yo)/gh))+5u,sd&4095u)); vec3 wh=vec3(.62,.615,.59), dk=pn<.34?vec3(.10,.098,.096):pn<.62?vec3(.42,.41,.395):pn<.8?vec3(.56,.55,.53):(sd>>15&3u)==0u?vec3(.17,.28,.285):vec3(.20,.195,.19); if(sx) dk=mix(dk,wh,.75); al=mix(dk,wh,mix(fr,.42,smoothstep(1.,3.2,bl)))*(.86+.14*r2); if(vM.z<cell.y*2.) al=vec3(.30,.285,.26)*(.8+.3*r2); }
    else { if(k==2u&&!sx&&(sd&7u)>2u) al=mix(al,WAL[8u+(sd>>18&3u)]*vec3(.72,.76,.82),(1.-far)*step(.93,fract(uv.x/3.))*.8); if(k<2u&&al.r>al.b*1.55){ vec2 bq=vec2(u,vM.z)/vec2(.21,.075); bq.x+=.5*mod(floor(bq.y),2.); vec2 bf=abs(fract(bq)-.5); float bd=1.-smoothstep(.006,.022,bl); al*=1.+bd*((hs(uvec3(ivec3(floor(bq),7)+4096))-.5)*.35-.0)-.22*bd*max(smoothstep(.43,.47,bf.x),smoothstep(.36,.44,bf.y)); } al*=1.-.22*det*(1.-smoothstep(.03,.05+bl,abs(fract(uv.y+.5)-.5)*cell.y))*step(.5,float(k)); }
    vec3 glz=isG?vec3(.085,.16,.25):vec3(.045,.05,.055); { vec2 hw=sz*cell*.5; float curt=hs(uvec3(ivec3(ivec2(id)+33,int(sd%8191u)))); glz=mix(glz,vec3(.26,.25,.225),.75*step(.70,curt)*step(fract(curt*37.),.5+.5*sign(wm.x))); float fw=.045+bl*.5; vec2 e=hw-abs(wm); float frm=max(1.-smoothstep(fw-bl*.5,fw+bl*.5,min(e.x,e.y)),(1.-smoothstep(.03,.03+bl,abs(wm.x)))*step(1.2,hw.x*2.)); glz=mix(glz,modern?vec3(.12):vec3(.50),frm*(1.-far)*(1.-smoothstep(.08,.3,bl))); if(k==2u&&!sx&&wm.y<-hw.y+1.02){ float rail=max(1.-smoothstep(.018,.018+bl,abs(fract(u/.13)-.5)*.13),smoothstep(-hw.y+.94-bl,-hw.y+.96,wm.y)); glz=mix(glz,modern?vec3(.10):vec3(.42),mix(.30,rail,1.-smoothstep(.03,.10,bl))*(1.-far)); } }
    if(shop>0.&&vM.z<4.25){ float bay=max(3.6,min(6.5,len)), q=len/max(1.,floor(len/bay+.5)), bi=floor(u/q), bx=fract(u/q)*q; float hh=hs(uvec3(uint(bi)+9u,sd&8191u,sx?1u:0u)), h2=fract(hh*91.7), h4=fract(hh*713.3); win=0.; if(vM.z>3.0){ vec3 sg=hh<.20?vec3(.46,.035,.03):hh<.34?vec3(.56,.38,.03):hh<.46?vec3(.03,.17,.07):hh<.58?vec3(.03,.09,.32):hh<.72?vec3(.60,.59,.56):hh<.86?vec3(.03):vec3(.42,.20,.12), tx=dot(sg,vec3(.3,.6,.1))>.28?(h2<.5?vec3(.06):vec3(.40,.03,.03)):(h2<.25?vec3(.62,.50,.08):vec3(.64)); float ed=min(min(bx,q-bx),min(vM.z-3.0,4.25-vM.z)); vec2 g=vec2(bx-q*.16,vM.z-3.32)/vec2(.62,.62); float in_=step(0.,g.x)*step(g.x,floor(q*.68/.62))*step(0.,g.y)*step(g.y,1.); vec2 c=floor(fract(g)*vec2(5.,5.)); float ink=step(.42,hs(uvec3(uint(c.x+c.y*5.),uint(g.x)+uint(bi)*13u+3u,sd&1023u)))*step(.5,c.x+.0)*step(c.x,4.5); vec3 si=mix(sg,tx,in_*mix(ink,.42,smoothstep(.05,.22,bl))); al=mix(al*.8,si,smoothstep(.04-bl*.3,.06+bl,ed)); em+=si*uEl*step(.01,uLit)*(h4<.8?1.3:.1)*min(uLit*3.,1.); }
      else { float mu=min(abs(fract(bx/q*4.+.5)-.5)*q/4.,min(abs(vM.z-2.35),abs(vM.z-.35))); float pier=1.-smoothstep(.16,.16+bl,min(bx,q-bx)), fm=(1.-smoothstep(.035,.035+bl,mu))*(1.-smoothstep(.1,.3,bl)); float shut=step(.80,h4); vec3 gs=mix(vec3(.05,.052,.055),vec3(.30,.13,.09),.5*step(.6,h2)*step(vM.z,1.6)*step(.45,hs(uvec3(uint(bx*2.2),uint(vM.z*2.2)+3u,uint(bi)+sd%511u)))); if(shut>0.) gs=vec3(.33,.33,.32)*(.86+.14*sin(vM.z*62.)*det); al=mix(mix(gs,vec3(.16),fm),al*.85,pier); win=(1.-pier)*(1.-shut)*.8; glz=al; em+=gs*0.+uEl*vec3(1.,.88,.70)*(1.-pier)*(1.-shut)*min(uLit*2.2,1.)*(.10+.30*h2)*step(.25,h4)*(.55+.45*smoothstep(0.,2.6,vM.z)); } }
    vec3 rf=reflect(rd,N); rf.z=abs(rf.z)*.8+.06; float fr=.07+.6*pow(1.-max(-dot(rd,N),0.),4.); sp=skyL(normalize(rf)).rgb*fr*win*(k==3u?1.6:1.); al=mix(al,glz,min(win,1.));
    if(uLit>0.){ float pr=uLit*(k==2u?1.:k==3u?.55:k==1u?.8:k==0u?.75:k==6u?.2:k==4u?.2:k==5u?0.:.15), a=hs(uvec3(ivec3(ivec2(id)+9,int(sd%8191u)+(sx?77:0)+(nm.x+nm.y>0.?31:0)))), b=hs(uvec3(ivec3(ivec2(id)+901,int(sd%4093u)))); vec3 wc=mix(vec3(1.,.70,.40),vec3(.92,.96,1.),step(.62,b))*(.55+.6*b); float a2=hs(uvec3(ivec3(ivec2(floor(uv/vec2(2.,3.)))+77,int(sd%8191u)+(sx?77:0)))); em=(shop>0.&&vM.z<4.25?em:vec3(0.))+(shop>0.&&vM.z<4.25?0.:1.)*mix(step(a,pr)*mm.x*mm.y*wc*1.1,pr*avg*vec3(1.,.74,.46)*mix(.55+1.7*step(.72,a2),1.05,smoothstep(1.2,3.5,max(aw.x*.5,aw.y*.33))),far)*uEl+uEl*vec3(1.,.70,.40)*al*uLit*.55*exp(-max(vM.z,0.)/6.); } }
  float tH, tau=sunTau(vec3(p,h),0.,mz,tH), dir=exp(-.3*tau-.3*tH), tv=(tau+tH*.7)*mz, tot=1./(1.+.1125*tv), nl=max(dot(N,uSun),0.)*step(0.,mg)*bShade(p+(roof?vec2(0.):N.xy*.0028),max(vM.z,0.)); vec3 SG=sunT(.1+h,mg), am=ambient(mg); float ao=roof?1.:.62+.38*smoothstep(0.,14.,vM.z);
  vec3 E=SG*(nl*dir+mz*max(tot-dir,0.)*(.6+.4*N.z)+.06*mz*tot)+(am*mix(1.,tot,.7)*1.45*(.56+.44*N.z)+(SG*mz*dir+am)*.13*(1.-N.z)*.6)*ao; vec3 col=al*E/PI+sp*ao+em; vec3 Ta, Ai=airN(rd,d,uCam.z+vR.z,Ta); o=vec4(col*Ta+Ai,d); }`;
GLSL.boxshv = GLSL.head + GLSL.twn + GLSL.boxfun + `uniform vec4 uSw; uniform vec3 uSh; out float vZ;
void main(){ Box b=box(); if(b.h<0.){ gl_Position=vec4(2.,2.,2.,1.); return; } int v=gl_VertexID; vec3 m=corner(b,v<4?v+4:v,0.); vec2 p=b.c+turn(b,m.xy); vZ=m.z; if(v<4){ p-=uSh.xy/uSh.z*m.z/1000.; vZ=0.; } gl_Position=vec4((p-uSw.xy)*uSw.z*2.,0.,1.); }`;
GLSL.boxsh = `#version 300 es
precision highp float; in float vZ; out vec4 o; void main(){ o=vec4(sqrt(max(vZ,0.)/560.)); }`;

// ---- the detailed town comes as a stack of pictures: colour + direct light, light given off, direction of the surface + glass, depth
GLSL.town = GLSL.head + GLSL.atm + GLSL.tfun + GLSL.skyfun + GLSL.mistS + GLSL.shfun + GLSL.twn + `uniform sampler2D uTa,uTe,uTs,uTd; uniform vec3 uFw,uRt,uUp,uEl; uniform vec2 uTan,uJ,uRes; uniform float uNz,uSeed,uWin,uSnow; uniform mat3 uTm; out vec4 o; float vH;
vec3 airN(vec3 rd,float d,float h1,out vec3 T){ float h0=max(uCam.z,0.), a=max(h1,0.); vec2 k=vec2(HR,3.), m; for(int i=0;i<2;i++){ float x=(a-h0)/k[i]; m[i]=exp(-h0/k[i])*(abs(x)<1e-3?1.-.5*x:(1.-exp(-x))/x); } vec3 od=(BR*m.x+HZ*.0035*m.y)*d+hzC()*vH; T=exp(-od); vec4 s=skyL(rd); float oi=max(-log(max(s.a,1e-5)),od.g); return s.rgb*(1.-T)/max(1.-exp(-od*oi/max(od.g,1e-6)),1e-4)*mix(1.,mix(.07,.8,smoothstep(10.,110.,d)),uDw.x); }
void main(){ ivec2 i=ivec2(gl_FragCoord.xy); float z=texelFetch(uTd,i,0).r; if(z>=.9999999) discard; vec2 nd=gl_FragCoord.xy/uRes*2.-1.-uJ; vec3 R=(uFw+nd.x*uTan.x*uRt+nd.y*uTan.y*uUp)*(uNz/(1.-z)); float d=length(R); vec3 rd=R/d; vec4 a=texelFetch(uTa,i,0), s=texelFetch(uTs,i,0); vec3 N=normalize(uTm*(s.xyz*2.-1.)); vec2 p=mapAt(rd,d); float h=max(altAt(rd,d),0.), up=(h-uTz.x)*1000.;
  float e=inTown(p); if(up<1.2&&e>-.3){ float r=fract(52.9829189*fract(dot(gl_FragCoord.xy+uSeed*61.,vec2(.06711056,.00583715)))); if(r<smoothstep(-.3,-.02,e)) discard; }      // its ground melts into the land at the edge
  vec3 al=a.rgb*a.rgb*(up<.4&&N.z>.9?.66:.80); if(uWin>0.&&al.g>al.b*1.25&&al.r<al.g*1.02){ float k=uWin*smoothstep(.48,.66,al.r/al.g)*smoothstep(1.25,1.7,al.g/max(al.b,1e-3)); al=mix(al,dot(al,vec3(.35,.55,.1))*vec3(1.24,1.,.66)*(up>1.?.72:.92),k); } if(uSnow>.04&&N.z>.55){ float sc=smoothstep(.04,.18,uSnow)*smoothstep(.55,.88,N.z)*smoothstep(.10,.75,uSnow); al=mix(al,vec3(.66,.70,.75),sc*.88); } float mg=uSun.z, mz=max(mg,.02), tH, tau=sunTau(vec3(p,h),0.,mz,tH), dir=exp(-.3*tau-.3*tH), tv=(tau+tH*.7)*mz, tot=1./(1.+.1125*tv), nl=a.a*step(0.,mg), ao=N.z>.7?1.:.62+.38*smoothstep(0.,14.,up); vec3 SG=sunT(.1+h,mg), am=ambient(mg), sp=vec3(0.);
  if(s.a>.02){ vec3 rf=reflect(rd,N); rf.z=N.z>.7?abs(rf.z)+.02:abs(rf.z)*.8+.06; sp=skyL(normalize(rf)).rgb*(.05+.62*pow(1.-max(-dot(rd,N),0.),4.))*s.a; }
  vec3 E=SG*(nl*dir+mz*max(tot-dir,0.)*(.6+.4*N.z)+.06*mz*tot)+(am*mix(1.,tot,.7)*1.45*(.56+.44*N.z)+(SG*mz*dir+am)*.13*(1.-N.z)*.6)*ao, col=al*E/PI+sp*ao+texelFetch(uTe,i,0).rgb*uEl*.62; vH=mist(rd,d,3);
  vec3 Ta, Ai=airN(rd,d,uCam.z+R.z,Ta); o=vec4(col*Ta+Ai,d); gl_FragDepth=z; }`;

// ---- put sky, land and cloud together
GLSL.back = GLSL.head + GLSL.atm + GLSL.tfun + GLSL.skyfun + GLSL.field + GLSL.mist + GLSL.rain + `uniform sampler2D uScene,uPrev; uniform vec3 uFw,uRt,uUp,uSC,uTint; uniform float uSeed; uniform vec2 uTan,uRes,uJ; uniform float uExp,uNight,uMix,uDry; uniform vec4 uBm,uMo; uniform vec3 uSs; uniform int uMoon; uniform sampler2D uMw,uMf; uniform vec3 uMx,uMy,uMz,uM1,uM2,uM3; uniform vec2 uMg; uniform vec3 uMk; out vec4 o;      // uMg = strength of the Milky Way, light lost overhead
void main(){ vec2 uv=gl_FragCoord.xy/uRes, nd=uv*2.-1.-uJ; vec3 rd=normalize(uFw+nd.x*uTan.x*uRt+nd.y*uTan.y*uUp); vec4 s=texelFetch(uScene,ivec2(gl_FragCoord.xy),0); vec3 bg;
  if(s.a>0.) bg=s.rgb; else { bg=skyL(rd).rgb*uMk.z; float m=dot(rd,uSun); float dsk=smoothstep(.9999875,.9999903,m); if(uMg.x>0.&&rd.z>0.){ vec3 e=uMx*rd.x+uMy*rd.y+uMz*rd.z; float w=textureLod(uMw,vec2(fract(atan(e.y,e.x)/(2.*PI)),.5-asin(clamp(e.z,-1.,1.))/PI),0.).r, L=max(glowT(rd).a,.3); w*=w*3.2*exp2(-1.3288*uMg.y/(rd.z+.025*exp(-11.*rd.z))); bg+=vec3(.93,1.,1.1)*uMg.x*pow(w,.7)*pow(L,-.38)/uExp/uTint; }      // the Milky Way, as far as the sky is dark enough
    if(uMoon<2) bg+=uSC*uDry*(uNight>0.?vec3(exp((m-1.)*16000.)*.10/uExp):vec3(dsk*30.+exp((m-1.)*10000.)*3.5+exp((m-1.)*2200.)*1.45+uBm.x*(exp((m-1.)*420.)*.55*mix(1.,.35,smoothstep(15.,60.,uCam.z))+exp((m-1.)*70.)*.075*(1.-smoothstep(10.,40.,uCam.z)))))*step(uHz-.004,asin(clamp(rd.z,-1.,1.)));
    if(uMo.w>0.){ vec3 q=(rd-uMo.xyz*dot(rd,uMo.xyz))/uMo.w; float d2=dot(q,q); if(d2<1.2&&dot(rd,uMo.xyz)>0.){ vec3 nn=q-uMo.xyz*sqrt(max(1.-d2,0.)); float l=smoothstep(-.02,.22,dot(nn,uSs))*(1.-smoothstep(.85,1.15,d2)); float fc=1.; if(uMk.x>0.){ vec3 b=vec3(dot(uM1,nn),dot(uM2,nn),dot(uM3,nn)); fc=mix(1.,textureLod(uMf,vec2(atan(b.y,b.x)/(2.*PI)+.5,asin(clamp(b.z,-1.,1.))/PI+.5),0.).r,uMk.x); fc*=fc; } bg+=(uNight>0.?vec3(uMk.y)/uExp/uTint:vec3(.05))*l*fc*skyL(rd).a*uDry; } } }      // the moon at its true size and phase, with its real face when you zoom in
  if(uRk.x>0.){ if(uRk.y>0.&&s.a>0.){ vec4 a=paint(mapAt(rd,s.a),max(0.,log2(s.a*.003))); bg=mix(bg,(.12+dot(bg,vec3(.3,.6,.1))*.7)*(.2+1.5*a.rgb),a.a*.55*uRk.y*smoothstep(1.2,4.,uCam.z)); } float Tr; vec3 W=rainy(rd,s.a>0.?s.a:4000.,.5+.45*sin(uSeed*6.2832+fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832),Tr); bg=bg*Tr+W; }
  o=vec4(bg,s.a>0.?1.:0.); if(uMix<1.) o=mix(texelFetch(uPrev,ivec2(gl_FragCoord.xy),0),o,uMix); }`;
GLSL.final = GLSL.head + GLSL.atm + GLSL.skyfun + `uniform sampler2D uC,uBack,uReal; uniform vec3 uFw,uRt,uUp; uniform vec2 uTan,uRes; uniform float uExp,uSplit,uMv,uGl; uniform vec3 uTint,uDk; uniform vec3 uDg; out vec4 o;      // uDk = light of the sun's disc that still comes through thick cloud, uDg = the soft glow around it, in shares of the cloud's own light
vec3 tone(vec3 x){ x*=uExp; x.g=max(x.g,mix(x.g,min(x.r,x.b),.6));      // light in three wavelengths overstates purple, so part of it is taken out
  vec3 a=x*(2.51*x+.03), b=x*(2.43*x+.59)+.14; return clamp(a/b,0.,1.); }
float lm(vec3 c){ float v=dot(c,vec3(.3,.6,.1))*uExp; return v/(1.+v); }
vec3 smooth5(vec2 uv){ vec2 x=1./uRes; vec3 m=textureLod(uBack,uv,0.).rgb; float a=lm(textureLod(uBack,uv+vec2(-1.,-1.)*x,0.).rgb), b=lm(textureLod(uBack,uv+vec2(1.,-1.)*x,0.).rgb), c=lm(textureLod(uBack,uv+vec2(-1.,1.)*x,0.).rgb), e=lm(textureLod(uBack,uv+x,0.).rgb), l=lm(m), lo=min(l,min(min(a,b),min(c,e))), hi=max(l,max(max(a,b),max(c,e))); if(hi-lo<max(.03,hi*.12)||textureLod(uBack,uv,0.).a+textureLod(uBack,uv+x*2.,0.).a+textureLod(uBack,uv-x*2.,0.).a<.01) return m;      // soften stair steps while moving, but not the stars
  vec2 d=vec2(-((a+b)-(c+e)),(a+c)-(b+e)); d=clamp(d/(min(abs(d.x),abs(d.y))+max((a+b+c+e)*.03,.004)),-6.,6.)*x; vec3 p=.5*(textureLod(uBack,uv-d/6.,0.).rgb+textureLod(uBack,uv+d/6.,0.).rgb), q=p*.5+.25*(textureLod(uBack,uv-d*.5,0.).rgb+textureLod(uBack,uv+d*.5,0.).rgb); float lq=lm(q); return lq<lo||lq>hi?p:q; }
void main(){ vec2 uv=gl_FragCoord.xy/uRes, nd=uv*2.-1.; vec3 rd=normalize(uFw+nd.x*uTan.x*uRt+nd.y*uTan.y*uUp); vec4 c=textureLod(uC,uv,0.); vec3 bg;
  bg=uMv>0.?smooth5(uv):texelFetch(uBack,ivec2(gl_FragCoord.xy),0).rgb;
  vec3 col=bg*max(c.a,0.)+c.rgb; if(uDg.x>1e-3){ float m=dot(rd,uSun); if(m>.85&&texelFetch(uBack,ivec2(gl_FragCoord.xy),0).a<.5){ float al_=acos(min(m,1.)), hz_=smoothstep(uHz-.004,uHz+.02,asin(clamp(rd.z,-1.,1.))); col+=(uDk*smoothstep(.9999865,.9999913,m)+c.rgb*uDg*(exp(-al_*21.2)-exp(-9.56))*hz_)*clamp(1.-c.a*17.,0.,1.)+c.rgb*uDg*.32*exp(-al_*10.5)*hz_*(1.-c.a)*smoothstep(.05,.35,c.a); } }      // glow: thick altostratus (25 Dec) + thin cirrus aureole (30 Dec 2026)
  if(uGl>0.){ float th=acos(clamp(dot(rd,uSun),-1.,1.)); col/=1.+uGl*(5.4*exp(-th*5.2)*(1.-.4*exp(-th*th*170.))+(texelFetch(uBack,ivec2(gl_FragCoord.xy),0).a>.5?1.1*exp(-th*1.9)*(1.-smoothstep(.4,1.5,uCam.z))*(1.-smoothstep(.1,.3,uHaze.x)):0.)); }      // the eye and a phone camera hold back the light around a bare sun: measured against its angle in photos of 27 Dec 2026, 15:47
  col=tone(col*uTint);
  if(uSplit>0.&&uv.x>uSplit){ float t=toGround(uCam.z,rd.z); vec2 q=t>0.?uvOf(mapAt(rd,t)):vec2(-1.); col=(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)?pow(textureLod(uReal,q,0.).rgb,vec3(1.75)):vec3(0.); }
  col=pow(col,vec3(1./2.2)); col+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.; o=vec4(col,1.); }`;
