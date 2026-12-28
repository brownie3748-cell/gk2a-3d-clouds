import sys; sys.path[:0]=['/home/claude/work/cj','/home/claude/work/bld']; from buildings_read import *
O='/home/claude/work/bak/pre_cj/'; rx,ry=[float(v[0]) for v in ll2xy(np.array([36.6392]),np.array([127.4407]))]
i,j=19,18; X0,Y0=GX+i*S,GY-j*S; T=json.load(open(O+'19_18.json')); Bj=json.load(open(O+'19_18_02.json')); sub=[f[1:] for f in idx['near']['19_18'] if f[0]=='19_18_02'][0]; print('part',sub,idx['near']['19_18'])
def cells(js,cls,sub):
    u=np.frombuffer(base64.b64decode(js['b']),'<u4').reshape(-1,2); C={}; k=at=0
    for c in cls:
        n=CL[c]; a,b,m=(int(sub[0]*n),int(sub[1]*n),int(sub[2]*n)) if sub else (0,0,n)
        for y in range(b,b+m):
            for x in range(a,a+m): q=(ord(js['n'][k])-35)*91+ord(js['n'][k+1])-35; k+=2; C[(c,x,y)]=[tuple(int(w) for w in r) for r in u[at:at+q]]; at+=q
    assert at==len(u) and k==len(js['n']); return C
def pack(C):
    s='';o=[]
    for key,l in C.items(): s+=chr(len(l)//91+35)+chr(len(l)%91+35); o+=l
    return base64.b64encode(np.array(o,'<u4').tobytes()).decode(),s
CT,CB=cells(T,[0,1],None),cells(Bj,[2,3],sub); assert pack(CT)==(T['b'],T['n']) and pack(CB)==(Bj['b'],Bj['n']); print('round trip exact')
def dec1(key,r):
    c,cx,cy=key; s=S/CL[c]; p,q=r; sq=lambda v,m:(v/255)**2*m
    return dict(x=(X0+cx*s+((p&4095)+.5)/4096*s-rx)*1000,y=(Y0-cy*s-((p>>12&4095)+.5)/4096*s-ry)*1000,L=max(sq(p>>24,400),2.5),W=max(sq(q&255,200),2),a=(q>>8&255)/256*np.pi,h=sq(q>>16&255,560),k=q>>24&7,roof=q>>27&15)
def seed(p,q): v=((p*2654435761)&0xffffffff)^((q*1597334677)&0xffffffff); return v^(v>>15)
qz=lambda v,m,n=255:int(np.clip(round((v/m)**.5*n),0,n))
def seth(r,h,roof=None,k=None):
    p,q=r; q=(q&~(255<<16))|(qz(h,560)<<16)
    if roof is not None: q=(q&~(15<<27))|(roof<<27)
    if k is not None: q=(q&~(7<<24))|(k<<24)
    return (p,q)
def add(x,y,L,W,a,h,k,roof,want=None,cls=None,glass=0):
    if W>L: L,W,a=W,L,a+np.pi/2
    a%=np.pi; c=0 if h>=28 or L*W>=2500 else 1 if h>=11 or L*W>=400 else 2; c=cls if cls is not None else c; s=S/CL[c]; X,Y=rx+x/1000,ry+y/1000; cx,cy=int((X-X0)/s),int((Y0-Y)/s); u,v=(X-X0-cx*s)/s*4096-.5,(Y0-Y-cy*s)/s*4096-.5; best=None
    for r in range(0,3):
        for du in range(-r,r+1):
            for dv in range(-r,r+1):
                for dh in (0,1,-1,2):
                    for dl in (0,1,-1):
                        p=(int(round(u))+du&4095)|((int(round(v))+dv&4095)<<12)|((qz(L,400)+dl)<<24); q=qz(W,200)|((int(round(a/np.pi*256))%256)<<8)|((qz(h,560)+dh)<<16)|(k<<24)|(roof<<27)|(glass<<31); sd=seed(p,q)
                        if want is None or want(sd): best=(p,q); break
                    if best: break
                if best: break
            if best: break
        if best: break
    assert best,(x,y); (CT if c<2 else CB)[(c,cx,cy)].append(best); return best
w=lambda i,mod=None:(lambda s:(s>>16&3)==i and (mod is None or (s>>9&7)<3 if mod else (s>>9&7)==7))
wal=lambda i:(lambda s:(s>>16&3)==i)
def near(x,y,tol=.7,hh=None):
    f=[]
    for C in (CT,CB):
        for key,l in C.items():
            for n,r in enumerate(l):
                d=dec1(key,r)
                if abs(d['x']-x)<tol and abs(d['y']-y)<tol and (hh is None or abs(d['h']-hh)<1): f.append((C,key,n,d))
    assert len(f)==1,(x,y,[(q[3]) for q in f]); return f[0]
def tint(r,i):      # nudge the place by less than a metre until the wall gets the wanted colour
    for a in range(-3,4):
        for b in range(-3,4):
            p=(r[0]&~0xffffff)|(((r[0]&4095)+a)&4095)|((((r[0]>>12)&4095)+b&4095)<<12)
            if (seed(p,r[1])>>16&3)==i: return (p,r[1])
    raise 0
def ch(x,y,h,tol_=.7,col=None,**k):
    C,key,n,d=near(x,y,tol_); C[key][n]=seth(C[key][n],h,**k)
    if col is not None: C[key][n]=tint(C[key][n],col)
    LOG.append((round(x),round(y),round(d['h']),h))
def rm(x,y): C,key,n,d=near(x,y); del C[key][n]; LOG.append((round(x),round(y),round(d['h']),'removed'))
LOG=[]
# --- heights measured in the photos
for x,y,h,kw in ((-130.1,16.4,21,dict(k=6,roof=0,col=0)),(-81,-29,13,dict(roof=4,k=6,col=2)),(-80,-32,13,dict(roof=4,k=6,col=2)),(-81,-30,14,dict(roof=0,k=6,col=2)),(-50,62.7,9,dict(roof=4,col=2)),(-93,76.5,10,dict(col=2)),(52.4,25.9,8,dict(k=4,roof=5)),(68.2,73.5,7,dict(col=3)),
 (-232,-76,43,{}),(18,212.7,10,dict(k=4)),(7.4,332.9,8,dict(k=4)),(52.5,216.5,6,{}),(61.4,350.4,8,{}),(-172,189.5,9,{}),(-170.5,159.7,8,{}),(-64.3,167.2,10,{}),(-69.1,198.4,12,{}),
 # out of the frame or hidden, but beside factories that were 2 to 3 times too tall: usual factory height
 (114.9,-38.1,12,dict(k=4,roof=7)),(87.9,7.9,10,dict(k=4)),(108.9,23.4,10,dict(k=4)),(106,60.2,9,{}),(97.4,187.4,14,{}),(99.9,214.4,12,{}),(84.4,228.9,12,{}),(91.4,268.9,12,{}),(108.9,234.9,10,{}),(-9,683.5,18,dict(tol_=2))):
    if (x,y)==(-232,-76): continue
    ch(x,y,h,**kw)
big=[r for (c,cx,cy),l in CT.items() for r in l if abs(dec1((c,cx,cy),r)['h']-35.3)<.5 and dec1((c,cx,cy),r)['L']*dec1((c,cx,cy),r)['W']>3000 and abs(dec1((c,cx,cy),r)['x']-160)<20 and abs(dec1((c,cx,cy),r)['y']-17)<30]; d=[dec1(k_,r) for k_,l in CT.items() for r in l if r in big]; print('second big',d); assert len(big)==1; q=[d_ for d_ in d if abs(d_['x']-160)<20][0]; ch(q['x'],q['y'],12,k=4,roof=7)
# --- outlines of buildings that are gone or were replaced
for p in ((-24.1,173.4),(-66.5,147.7),(39.5,-17),(54.2,-11.5),(-.8,75.5),(8,70.2)): rm(*p)
rm(-233,-27)
# --- 주은 101: three steps
for x,L,h in ((-269,22,42),(-229,58,45),(-193,14,31)): add(x,-27+(x+233)*.045,L,12,.045,h,2,8,wal(0))
# --- missing buildings: x, y, length, width, angle, height, kind, roof, colour
N=dict(jikji_right=(-3,131,30,58,0,61,3,7,wal(0)),jikji_left=(-41.5,126,47,44,0,58,3,7,wal(0)),jikji_frame=(-40,128,34,22,0,62.5,3,7,wal(1)),jikji_parking=(-64,122.5,24,35,0,26,6,7,wal(2)),
 starh_podium=(-125,153,66,38,0,13,3,2,wal(2)),starh_left=(-146,164,31,23,0,82,3,7,wal(1)),starh_main=(-114,164,32,24,0,79,2,7,lambda s:(s>>9&7)<6 and (s>>16&3) in(0,1)),
 sejung_top=(-318,357,28,14,0,67,3,0,wal(1)),
 kma_main=(2,41,25,15,0,9,1,0,wal(0)),kma_stair=(3,43,7,6,0,12.5,1,8,wal(0)),kma_annex=(12.5,58,15,14,0,11.5,3,8,wal(3)),kma_back=(-4,57,16,10,0,10,1,6,wal(1)),
 grey_shed=(53,-17,20,34,0,7,4,1,wal(2)),jungchan=(-32,-123,18,11,0,17,1,0,wal(1)),
 ildong_front=(87,128,50,14,0,10,6,0,wal(2)),ildong_sign=(65,126,7,9,0,13,6,8,wal(2)),ildong_rear=(93,150,48,26,0,19,4,7,wal(2)),ildong_plant=(53,130,15,13,0,6,4,7,wal(2)),
 hsbiz_stairs=(66,315,13,33,0,33,6,0,wal(2)),hsbiz_main=(82,315,18,31,0,35,6,0,wal(2)),
 apt1=(-318.5,85.5,41,13,0,56,2,4,w(0,False)),apt1t=(-318.5,85.5,15,9,0,62,2,4,wal(0)),apt2=(-319,155.5,40,13,0,56,2,4,w(0,False)),apt2t=(-319,155.5,15,9,0,62,2,4,wal(0)),apt3=(-321,224,38,13,0,56,2,4,w(0,False)),apt3t=(-321,224,15,9,0,62,2,4,wal(0)))
for n,v in N.items(): add(*v,glass=int(n in('jikji_right','jikji_left','jikji_frame','sejung_top')))
# --- 세중테크노밸리
ch(-325,356,62,k=3) if 0 else None
for k_,l in CT.items():
    for n,r in enumerate(l):
        d=dec1(k_,r)
        if abs(d['x']+324)<2 and abs(d['y']-356)<2.5 and d['h']<40 and d['L']*d['W']>1500: l[n]=seth(r,62,k=3,roof=0); l[n]=(l[n][0],l[n][1]|1<<31); LOG.append(('sejung',round(d['h']),62))
        elif abs(d['x']+232)<3 and abs(d['y']+76)<3 and 40<d['h']<44: LOG.append(('102 kept',round(d['h'])))
        elif -626<d['x']<-480 and 65<d['y']<296 and d['h']>28 and d['k']==2: l[n]=seth(r,62); LOG.append(('daenong',round(d['h']),62))
        elif -1090<d['x']<-880 and 295<d['y']<500 and d['h']>=60 and d['k']==2: h=151 if d['y']<330 and d['x']<-930 else 137 if d['x']>-930 and d['y']<330 else 158; l[n]=seth(r,h); LOG.append(('jiwell',round(d['h']),h))
b,n=pack(CT); T['b'],T['n']=b,n; b,n=pack(CB); Bj['b'],Bj['n']=b,n
json.dump(T,open(D+'t/19_18.json','w'),separators=(',',':')); json.dump(Bj,open(D+'b/19_18_02.json','w'),separators=(',',':'))
from collections import Counter; print(len(LOG),[l for l in LOG if not isinstance(l[0],str)]); print(Counter(l[0] for l in LOG if isinstance(l[0],str))); print('new',len(N)+3)

import pandas as pd,shapely
s_=pd.read_parquet('/home/claude/work/rd/seg.parquet',columns=['g','class','name']); G_=shapely.from_wkb(s_.g.to_numpy()); bb=shapely.bounds(G_); k=(bb[:,0]<127.4435)&(bb[:,2]>127.435)&(bb[:,1]<36.6435)&(bb[:,3]>36.637)
for n,v in N.items():
    x,y,L,W,a=v[:5]; R=shapely.box(x-L/2,y-W/2,x+L/2,y+W/2)
    for q,nm,c in zip(G_[k],s_.name[k],s_['class'][k]):
        w_=shapely.get_coordinates(q); u=ll2xy(w_[:,1],w_[:,0]); d=shapely.LineString((np.c_[u[0],u[1]]-[rx,ry])*1000).distance(R)
        if d<9: print('near road',n,nm,c,round(d,1),'m from the middle')
