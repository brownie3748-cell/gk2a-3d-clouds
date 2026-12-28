// roads -> edges between junctions, with setbacks, crossings, stop lines, arrows, signals. Units: metres on the map grid
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cmath>
#include <vector>
#include <unordered_map>
#include <algorithm>
#include <cstring>
using namespace std; typedef double D; typedef vector<int> VI;
template<class T> vector<T> rd(const char*n){ FILE*f=fopen(n,"rb"); if(!f){fprintf(stderr,"no %s\n",n);exit(1);} fseek(f,0,2); long s=ftell(f); rewind(f); vector<T> v(s/sizeof(T)); if(fread(v.data(),sizeof(T),v.size(),f)!=v.size()) exit(2); fclose(f); return v; }
template<class T> void wr(const char*n,const vector<T>&v){ FILE*f=fopen(n,"wb"); fwrite(v.data(),sizeof(T),v.size(),f); fclose(f); }
struct P{D x,y;}; struct E{ int seg,n0,n1; int cls,fl,F,B; float w,len; float s0,s1; int nm; bool sig0,sig1; int urban; vector<P> p; };
struct Item{ float x,y,dir,a,b; int t; };
static int64_t key(D x,D y,D g){ return ((int64_t)floor(x/g)<<32)^(uint32_t)(int32_t)floor(y/g); }
int main(){
  auto off=rd<int>("i_off.bin"); auto xy=rd<double>("i_xy.bin"); auto cls=rd<uint8_t>("i_cls.bin"), fl=rd<uint8_t>("i_fl.bin"), LF=rd<uint8_t>("i_lf.bin"), LB=rd<uint8_t>("i_lb.bin"); auto w=rd<float>("i_w.bin"); auto nm=rd<int>("i_nm.bin"); auto co=rd<int>("i_co.bin"), ci=rd<int>("i_ci.bin"); auto ca=rd<double>("i_ca.bin");
  auto cr=rd<double>("i_cross.bin"), sg=rd<double>("i_sig.bin"), xs=rd<double>("i_xw.bin"); auto ug=rd<uint8_t>("i_urb.bin"); auto uh=rd<double>("i_urbh.bin"); int UW=uh[3]; auto urban=[&](D x,D y)->int{ int i=(x-uh[0])/uh[2], j=(y-uh[1])/uh[2]; if(i<0||j<0||i>=UW||j>=(int)(ug.size()/UW)) return 0; return ug[j*UW+i]; };
  int N=off.size()-1, nc=0; for(int c:ci) nc=max(nc,c+1); vector<uint8_t> deg(nc,0);
  for(int s=0;s<N;s++) if(cls[s]<8) for(int k=co[s];k<co[s+1];k++){ int a=(ca[k]<=1e-9||ca[k]>=1-1e-9)?1:2; deg[ci[k]]=min(250,deg[ci[k]]+a); }
  vector<E> G; G.reserve(N*3/2); vector<VI> arms(nc);
  for(int s=0;s<N;s++){ int n=off[s+1]-off[s]; if(n<2) continue; vector<D> L(n,0); for(int i=1;i<n;i++) L[i]=L[i-1]+hypot(xy[2*(off[s]+i)]-xy[2*(off[s]+i-1)],xy[2*(off[s]+i)+1]-xy[2*(off[s]+i-1)+1]); D T=L[n-1]; if(T<.4) continue;
    vector<pair<D,int>> c; if(cls[s]<8) for(int k=co[s];k<co[s+1];k++) if(deg[ci[k]]>=3) c.push_back({ca[k]*T,ci[k]}); sort(c.begin(),c.end()); if(c.empty()||c[0].first>.3) c.insert(c.begin(),{0,-1}); if(c.back().first<T-.3) c.push_back({T,-1}); if(c.size()<2) continue;
    for(size_t q=0;q+1<c.size();q++){ D a=c[q].first,b=c[q+1].first; if(b-a<.3) continue; E e; e.seg=s; e.cls=cls[s]; e.fl=fl[s]; e.F=LF[s]; e.B=LB[s]; e.w=w[s]; e.nm=nm[s]; e.s0=e.s1=0; e.sig0=e.sig1=false; auto at=[&](D t){ int i=upper_bound(L.begin(),L.end(),t)-L.begin(); i=max(1,min(i,n-1)); D f=(t-L[i-1])/max(1e-9,L[i]-L[i-1]); int o=2*(off[s]+i-1); return P{xy[o]+(xy[o+2]-xy[o])*f,xy[o+1]+(xy[o+3]-xy[o+1])*f}; };
      e.p.push_back(at(a)); for(int i=1;i<n-1;i++) if(L[i]>a+.2&&L[i]<b-.2) e.p.push_back({xy[2*(off[s]+i)],xy[2*(off[s]+i)+1]}); e.p.push_back(at(b)); e.len=b-a; e.n0=c[q].second; e.n1=c[q+1].second; P m=at((a+b)/2); e.urban=urban(m.x,m.y); int id=G.size(); G.push_back(e); if(e.n0>=0) arms[e.n0].push_back(id*2); if(e.n1>=0) arms[e.n1].push_back(id*2+1); } }
  fprintf(stderr,"%zu edges\n",G.size());
  auto along=[&](const E&e,D t,P&d){ if(t<0)t=0; D a=0; for(size_t i=1;i<e.p.size();i++){ D l=hypot(e.p[i].x-e.p[i-1].x,e.p[i].y-e.p[i-1].y); if(a+l>=t||i+1==e.p.size()){ D f=min(1.,(t-a)/max(l,1e-9)); d={(e.p[i].x-e.p[i-1].x)/max(l,1e-9),(e.p[i].y-e.p[i-1].y)/max(l,1e-9)}; return P{e.p[i-1].x+(e.p[i].x-e.p[i-1].x)*f,e.p[i-1].y+(e.p[i].y-e.p[i-1].y)*f}; } a+=l; } d={1,0}; return e.p[0]; };
  // signals and known crossings on a grid
  unordered_map<int64_t,VI> SG; for(size_t i=0;i<sg.size()/2;i++) SG[key(sg[2*i],sg[2*i+1],40)].push_back(i);
  auto sigNear=[&](P p,D r){ for(int j=-1;j<2;j++) for(int i=-1;i<2;i++){ auto it=SG.find(key(p.x+i*40,p.y+j*40,40)); if(it!=SG.end()) for(int k:it->second) if(hypot(sg[2*k]-p.x,sg[2*k+1]-p.y)<r) return true; } return false; };
  vector<uint8_t> nsig(nc,0); vector<Item> I; size_t nj=0,ns=0;
  for(int c=0;c<nc;c++){ auto&A=arms[c]; if(A.size()<3) continue; nj++; int m=A.size(); vector<P> d(m); vector<D> hw(m); vector<int> k(m); P q; for(int i=0;i<m;i++){ E&e=G[A[i]>>1]; P t,a,b; if(A[i]&1){ a=along(e,e.len,t); b=along(e,e.len-min<D>(12,e.len),t);} else { a=along(e,0,t); b=along(e,min<D>(12,e.len),t);} D l=max(1e-6,hypot(b.x-a.x,b.y-a.y)); d[i]={(b.x-a.x)/l,(b.y-a.y)/l}; hw[i]=e.w/2; k[i]=e.cls; q=a; }
    bool major=false; for(int i=0;i<m;i++) for(int j=i+1;j<m;j++){ D x=fabs(d[i].x*d[j].y-d[i].y*d[j].x); bool ln=(G[A[i]>>1].fl&1)||(G[A[j]>>1].fl&1); if(x>.5&&k[i]>0&&k[j]>0&&!ln&&k[i]<=3&&k[j]<=3) major=true; } int ur=urban(q.x,q.y); bool big=false; for(int i=0;i<m;i++) if(k[i]<=4) big=true; bool S=(sigNear(q,32)&&big)||(major&&ur); nsig[c]=S; ns+=S;
    for(int i=0;i<m;i++){ D s=0; for(int j=0;j<m;j++) if(i!=j){ D cs=d[i].x*d[j].x+d[i].y*d[j].y; if(cs<-.87) continue; if(!S&&k[i]<=4&&k[j]>=5) continue; D sn=sqrt(max(0.,1-cs*cs)); D v=sn<.17?22:(hw[j]+hw[i]*cs)/sn; bool link=(G[A[i]>>1].fl&1)||(G[A[j]>>1].fl&1); s=max(s,min(v,link?14.:24.)); } E&e=G[A[i]>>1]; if(s>0) s+=1; if(A[i]&1){ e.s1=s; e.sig1=S; } else { e.s0=s; e.sig0=S; } } }
  fprintf(stderr,"%zu junctions, %zu with signals\n",nj,ns);
  // short links inside a crossing of divided roads carry no marks
  vector<uint8_t> inner(G.size(),0); for(size_t i=0;i<G.size();i++){ E&e=G[i]; if(e.n0<0||e.n1<0||e.cls>7||e.len>45) continue; bool dual=false; P t,u; along(e,e.len/2,t); for(int c:{e.n0,e.n1}) for(int a:arms[c]) if((size_t)(a>>1)!=i){ E&g=G[a>>1]; if((g.fl&6)&&g.cls<=4){ along(g,g.len/2,u); if(fabs(t.x*u.y-t.y*u.x)>.5) dual=true; } } if((dual&&e.len<34)||e.s0+e.s1>=e.len-3){ inner[i]=1; } }
  // edges on a grid
  unordered_map<int64_t,VI> EG; for(size_t i=0;i<G.size();i++) if(G[i].cls<8){ auto&p=G[i].p; for(size_t k=1;k<p.size();k++){ D l=hypot(p[k].x-p[k-1].x,p[k].y-p[k-1].y); int n=l/20+1; int64_t was=-1; for(int j=0;j<=n;j++){ int64_t q=key(p[k-1].x+(p[k].x-p[k-1].x)*j/n,p[k-1].y+(p[k].y-p[k-1].y)*j/n,40); if(q!=was){ auto&v=EG[q]; if(v.empty()||v.back()!=(int)i) v.push_back(i); was=q; } } } }
  auto nearest=[&](P q,D r,D&best,D&s){ int b=-1; best=r; for(int j=-1;j<2;j++) for(int i=-1;i<2;i++){ auto it=EG.find(key(q.x+i*40,q.y+j*40,40)); if(it==EG.end()) continue; for(int e:it->second){ D a=0; auto&p=G[e].p; for(size_t k=1;k<p.size();k++){ D dx=p[k].x-p[k-1].x,dy=p[k].y-p[k-1].y,l=hypot(dx,dy); if(l<1e-6) continue; D t=max(0.,min(1.,((q.x-p[k-1].x)*dx+(q.y-p[k-1].y)*dy)/(l*l))); D o=hypot(q.x-p[k-1].x-dx*t,q.y-p[k-1].y-dy*t); if(o<best-1e-4){ best=o; b=e; s=a+t*l; } a+=l; } } } return b; };
  struct X{ D s,dep,off,len; }; vector<vector<X>> xw(G.size()); unordered_map<int64_t,vector<P>> used; size_t nk=0,ny=0,nn=0;
  auto mark=[&](P q){ used[key(q.x,q.y,16)].push_back(q); }; auto was=[&](P q,D r){ for(int j=-1;j<2;j++) for(int i=-1;i<2;i++){ auto it=used.find(key(q.x+i*16,q.y+j*16,16)); if(it!=used.end()) for(P&u:it->second) if(hypot(u.x-q.x,u.y-q.y)<r) return true; } return false; };
  auto put=[&](int e,D s,D dep){ E&g=G[e]; for(auto&x:xw[e]) if(fabs(x.s-s)<7) return false; xw[e].push_back({s,dep,0,g.w}); return true; };
  for(size_t i=0;i<xs.size()/4;i++){ P a{xs[4*i],xs[4*i+1]},b{xs[4*i+2],xs[4*i+3]}; D l=hypot(b.x-a.x,b.y-a.y); if(l<3||l>60) continue; P u{(b.x-a.x)/l,(b.y-a.y)/l}; int n=max(1,(int)(l/3)); VI seen; for(int j=0;j<=n;j++){ P q{a.x+(b.x-a.x)*j/n,a.y+(b.y-a.y)*j/n}; D o,s; int e=nearest(q,3.,o,s); if(e<0||find(seen.begin(),seen.end(),e)!=seen.end()) continue; P t; along(G[e],s,t); if(fabs(t.x*u.x+t.y*u.y)>.6) continue; seen.push_back(e); if(put(e,s,4)) nk++; } mark(a); mark(b); mark({(a.x+b.x)/2,(a.y+b.y)/2}); }
  for(size_t i=0;i<cr.size()/2;i++){ P q{cr[2*i],cr[2*i+1]}; D o,s; int e=nearest(q,2.5,o,s); if(e<0) continue; if(put(e,s,4)) nn++; }
  auto lane=[&](E&e){ int n=max(1,e.F+e.B); return (D)e.w/n; };
  for(size_t i=0;i<G.size();i++){ E&e=G[i]; if(e.cls>=8) continue; if(inner[i]){ xw[i].clear(); e.s0=e.len; e.s1=0; continue; }
    if(e.cls>0) for(int end=0;end<2;end++){ bool S=end?e.sig1:e.sig0; if(!S||(e.fl&1)||e.w<5.5||(e.cls>=5&&e.w<6)) continue; D sb=end?e.s1:e.s0; bool has=false; for(auto&x:xw[i]){ D d=end?e.len-x.s:x.s; if(d<sb+20) has=true; } D d=sb+3; if(!has&&d+8<e.len*(e.sig0&&e.sig1?.5:1)){ xw[i].push_back({end?e.len-d:d,4,0,e.w}); ny++; } }
    D lw=lane(e), W=e.w; D a0=e.s0,a1=e.s1; for(auto&x:xw[i]){ P t; P c=along(e,x.s,t); D dir=atan2(t.y,t.x); if(x.s<e.s0*.45||x.s>e.len-e.s1*.45) { if(e.s0>2||e.s1>2) { /* on the crossing itself */ } } I.push_back({(float)c.x,(float)c.y,(float)dir,(float)W,(float)x.dep,0});
      bool n0=e.n0>=0&&x.s<e.s0+20, n1=e.n1>=0&&e.len-x.s<e.s1+20; D g=x.dep/2+2; if(n0) a0=max(a0,x.s+g); if(n1) a1=max(a1,e.len-x.s+g); if(W<5.5) continue; int F=e.F,B=e.B; bool s0=e.sig0,s1=e.sig1;
      auto line=[&](D s,int n,D lat,D dd,bool sig,bool arrows){ if(s<1||s>e.len-1||n<1) return; P t2; P c2=along(e,s,t2); P l{-t2.y,t2.x}; I.push_back({(float)(c2.x+l.x*lat),(float)(c2.y+l.y*lat),(float)atan2(t2.y,t2.x),(float)(n*lw-.4),0,1}); P f{t2.x*dd,t2.y*dd}, r{f.y,-f.x}; D dirf=atan2(f.y,f.x);
        if(arrows&&n>=2&&e.cls<=4) for(int rep=0;rep<2;rep++) for(int k=0;k<n;k++){ D back=8+rep*32; P t3; D sa=s-dd*back; if(sa<a0+3||sa>e.len-3||(dd<0&&sa>e.len-e.s1-3)) continue; P c3=along(e,sa,t3); P f3{t3.x*dd,t3.y*dd}, r3{f3.y,-f3.x}; D mid=lat*dd*-1; D o=mid+(k-(n-1)/2.)*lw; I.push_back({(float)(c3.x+r3.x*o),(float)(c3.y+r3.y*o),(float)atan2(f3.y,f3.x),0,(float)(k==0&&n>=2?1:k==n-1?2:0),5}); }
        if(sig){ D sp=s+dd*(2*g-1.2); P t3; P c3=along(e,sp,t3); P r3{t3.y*dd,-t3.x*dd}; D o=-lat*dd+n*lw/2+1.0; I.push_back({(float)(c3.x+r3.x*o),(float)(c3.y+r3.y*o),(float)dirf,(float)min(10.,max(2.5,n*lw*.8)),0,2}); } };
      // speed numbers on the road, one in each lane, past the junction
      auto num=[&](D s,int n,D lat,D dd,int v){ if(n<1||n*lw<2.6||s<a0+6||s>e.len-a1-14) return; P t2; along(e,s,t2); for(int k=0;k<n;k++){ P c2=along(e,s,t2); D o=lat+(k-(n-1)/2.)*lw; I.push_back({(float)(c2.x-t2.y*o),(float)(c2.y+t2.x*o),(float)atan2(t2.y*dd,t2.x*dd),(float)v,0,6}); } };
      if(e.urban&&e.cls>=2&&e.cls<=4&&e.F+e.B>=2){ int v=e.F+e.B>=3?5:3; if(n0&&F) num(a0+16,F,-W/2+F*lw/2,1,v); if(n1&&B) num(e.len-a1-16,B,W/2-B*lw/2,-1,v); }
      // forward lanes run on the right-hand side
      if(!n0&&F&&(n1||e.cls<=4)) line(x.s-g,F,-W/2+F*lw/2,1,n1&&s1,n1&&s1); if(!n1&&B&&(n0||e.cls<=4)) line(x.s+g,B,W/2-B*lw/2,-1,n0&&s0,n0&&s0); }
    e.s0=min<D>(a0,e.len); e.s1=min<D>(a1,e.len); }
  fprintf(stderr,"crossings: %zu mapped lines, %zu mapped points, %zu added at signals; %zu items\n",nk,nn,ny,I.size());
  // out: pieces no longer than 480 m
  vector<double> op; vector<float> oi; vector<int> oh; for(auto&e:G){ D L=e.len; int n=max(1,(int)ceil(L/480)); D done=0; size_t i=1; P cur=e.p[0]; D a=0; for(int q=0;q<n;q++){ D end=q==n-1?L:floor(L/n*(q+1)/8)*8; vector<P> p{cur}; while(i<e.p.size()){ D l=hypot(e.p[i].x-cur.x,e.p[i].y-cur.y); if(q<n-1&&a+l>=end){ D f=(end-a)/max(l,1e-9); cur={cur.x+(e.p[i].x-cur.x)*f,cur.y+(e.p[i].y-cur.y)*f}; p.push_back(cur); a=end; break; } a+=l; cur=e.p[i]; p.push_back(cur); i++; } if(p.size()<2) continue; D s0=max(0.,e.s0-done), s1=max(0.,e.s1-(L-end)); done=end;
      oh.insert(oh.end(),{(int)p.size(),e.cls,e.fl,e.F,e.B,(int)lround(e.w*5),(int)min(255L,lround(s0*4)),(int)min(255L,lround(s1*4)),e.nm,e.urban,e.seg}); for(P&u:p){ op.push_back(u.x-0); op.push_back(u.y); } } }
  // positions as doubles would be exact; floats hold 3 cm here at 500 km, so keep centimetres as ints
  vector<int> opi(op.size()); { size_t k=0; for(auto&e:G){(void)e;break;} for(k=0;k<op.size();k++) opi[k]=lround(op[k]*100.); }
  wr("o_h.bin",oh); wr("o_p.bin",opi); for(auto&t:I) oi.insert(oi.end(),{t.x,t.y,t.dir,t.a,t.b,(float)t.t}); wr("o_i.bin",oi); }
