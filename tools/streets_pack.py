import numpy as np,json,zlib,base64,os,sys,time,shapely,pyarrow.parquet as pq,shutil; sys.path.insert(0,'/home/claude/work'); from gk2a_live import ll2xy
t=time.time(); GX,GY,BS,Q=-500000.,472000.,8192.,.2; I4=lambda f:np.fromfile(f,'i4'); h=I4('o_h.bin').reshape(-1,11); p=I4('o_p.bin').reshape(-1,2)/100.; it=np.fromfile('o_i.bin','f4').reshape(-1,6); names=json.load(open('names.json'))
cnt=h[:,0].astype(int); G_=shapely.simplify(shapely.linestrings(p,indices=np.repeat(np.arange(len(cnt)),cnt)),np.array([.35,.35,.35,.35,.4,.4,.8,.5,.9,.6,.5,.9,4.5,4.,.5,1.])[h[:,1]][:]); p,_i=shapely.get_coordinates(G_,return_index=True); print('points',cnt.sum(),len(p)); cnt=np.bincount(_i,minlength=len(cnt)); st=np.r_[0,np.cumsum(cnt)]; mid=(p[st[:-1]+(cnt-1)//2]+p[st[:-1]+cnt//2])/2; cls=h[:,1]
def vz(a): a=a.astype('i8'); u=np.where(a<0,-2*a-1,2*a); assert u.max(initial=0)<2**21; n=1+(u>127)+(u>16383); o=np.zeros(n.sum(),'u1'); e=np.r_[0,np.cumsum(n)[:-1]]; o[e]=(u&127)|((n>1)*128); m=n>1; o[e[m]+1]=((u[m]>>7)&127)|((n[m]>2)*128); m=n>2; o[e[m]+2]=(u[m]>>14)&127; return o
# streets of older quarters (low buildings close by, hardly any tower): there the wires hang on poles
from scipy.spatial import cKDTree
_b=np.asarray(np.load('/home/claude/work/bld/boxes.npy',mmap_mode='r')); _lo=_b[(_b[:,5]<21)&(_b[:,2]*_b[:,3]<900)][:,:2]; _hi=_b[_b[:,5]>=34][:,:2]; _k=np.where((cls>=3)&(cls<=7))[0]; OLD=np.zeros(len(cls),int); OLD[_k]=(cKDTree(_lo).query_ball_point(mid[_k],50,return_length=True,workers=2)>=5)&(cKDTree(_hi).query_ball_point(mid[_k],60,return_length=True,workers=2)<=3); print('streets with wires',OLD.sum(),'of',len(_k))
# extra items: mapped lamps and trees
lamp=np.fromfile('i_lamp.bin','f8').reshape(-1,2); lt=pq.read_table('land.parquet').to_pandas(); tg=shapely.from_wkb(lt.g[lt['class']=='tree'].to_numpy()); c=shapely.get_coordinates(tg); tx=np.c_[ll2xy(c[:,1],c[:,0])]*1000
rows=[]; 
for g in shapely.from_wkb(lt.g[lt['class']=='tree_row'].to_numpy()):
    c=shapely.get_coordinates(g); l=shapely.linestrings(np.c_[ll2xy(c[:,1],c[:,0])]*1000); rows.append(shapely.get_coordinates(shapely.line_interpolate_point(l,np.arange(0,l.length,8.))))
tx=np.r_[tx,np.concatenate(rows)]; z=lambda a,k:np.c_[a,np.zeros((len(a),3)),np.full(len(a),k)]; it=np.r_[it.astype('f8'),z(lamp,4),z(tx,3)]; print('items',len(it),'trees',len(tx),'lamps',len(lamp))
# areas
K={}; 
for k,v in dict(residential=12,commercial=11,retail=11,industrial=11,works=11,school=4,university=4,college=4,kindergarten=4,military=12,religious=12,farmland=0,farmyard=0,meadow=1,orchard=6,allotments=0,vineyard=6,greenhouse_horticulture=0,plant_nursery=6,park=1,grass=1,village_green=1,garden=1,cemetery=13,grave_yard=13,golf_course=1,fairway=1,green=1,tee=1,bunker=10,recreation_ground=1,pitch=2,playground=3,track=3,pedestrian=8,plaza=8,construction=14,landfill=14,quarry=14).items(): K['land_use',k]=v
for k,v in dict(wood=5,forest=5,scrub=6,heath=6,shrubbery=6,grassland=1,grass=1,wetland=1,bare_rock=14,scree=14,shingle=14,sand=10,beach=10).items(): K['land',k]=v
for k in ('river','pond','reservoir','water','lake','basin','fishpond','moat','reflecting_pool','swimming_pool','lagoon','wastewater','canal','stream'): K['water',k]=7
K['infrastructure','parking']=9; K['infrastructure','pier']=8; K['infrastructure','platform']=8
AG,AK=[],[]
for ty in ('land_use','land','water','infrastructure'):
    d=pq.read_table(ty+'.parquet').to_pandas(); k=np.array([K.get((ty,c),-1) for c in d['class']]); g=shapely.from_wkb(d.g.to_numpy()); m=(k>=0)&np.isin(shapely.get_type_id(g),[3,6]); g,k=g[m],k[m]; g=shapely.transform(g,lambda c:np.c_[ll2xy(c[:,1],c[:,0])]*1000); tol=np.where(k==5,24.,np.where(np.isin(k,[0,6,13,12,11]),4.,np.where(np.isin(k,[1,7]),1.8,.5)))
    g=shapely.simplify(g,tol); g=shapely.make_valid(g); ar=shapely.area(g); m=ar>np.where(k==5,9000,np.where(k==0,300,60)); AG.append(g[m]); AK.append(k[m]); print(ty,m.sum(),shapely.get_num_coordinates(g[m]).sum())
AG=np.concatenate(AG); AK=np.concatenate(AK); BO=shapely.bounds(AG); byb={}
i0,j0,i1,j1=((BO[:,0]-GX)//BS).astype(int),((GY-BO[:,3])//BS).astype(int),((BO[:,2]-GX)//BS).astype(int),((GY-BO[:,1])//BS).astype(int)
for a in range(len(AG)):
    for j in range(j0[a],j1[a]+1):
        for i in range(i0[a],i1[a]+1): byb.setdefault((i,j),[]).append(a)
bi=((mid[:,0]-GX)//BS).astype(int); bj=((GY-mid[:,1])//BS).astype(int); key=bj*1000+bi; od=np.argsort(key*100+15-cls,kind='stable'); ks=key[od]; U,s0=np.unique(ks,return_index=True); s1=np.r_[s0[1:],len(ks)]; E={int(u):od[a:b] for u,a,b in zip(U,s0,s1)}
ib=((GY-it[:,1])//BS).astype(int)*1000+((it[:,0]-GX)//BS).astype(int); io=np.argsort(ib*10+it[:,5],kind='stable'); iu,a0=np.unique(ib[io],return_index=True); a1=np.r_[a0[1:],len(io)]; IT={int(u):io[a:b] for u,a,b in zip(iu,a0,a1)}
RAW={}; bn={}; tot=np.zeros(5)
keys=sorted(set(E)|{j*1000+i for i,j in byb})
for u in keys:
    j,i=divmod(u,1000); ox,oy=GX+(i+.5)*BS,GY-(j+.5)*BS; e=E.get(u,np.zeros(0,int)); n=len(e); 
    if n<3: continue
    c=cnt[e]; ix=np.repeat(st[e]-np.r_[0,np.cumsum(c)[:-1]],c)+np.arange(c.sum()); q=np.rint((p[ix]-[ox,oy])/Q).astype(int); f0=np.r_[0,np.cumsum(c)[:-1]]; dq=np.diff(q,axis=0,prepend=0); mk=np.ones(len(q),bool); mk[f0]=False; dv=dq[mk]; X=np.clip(q[f0],-32767,32767); ls,li=np.unique(h[e,8],return_inverse=True); H=h[e]
    l0=f0+c-1; Z=np.clip(q[l0],-32767,32767); at={}
    for a in range(n): at.setdefault((X[a,0],X[a,1]),[]).append(a)
    usedq=np.zeros(n,bool); O_=[]
    for a in np.lexsort((X[:,0],X[:,1]//400)):
        while a is not None and not usedq[a]:
            usedq[a]=True; O_.append(a); nx=at.get((Z[a,0],Z[a,1])); a=next((b for b in nx if not usedq[b]),None) if nx else None
    O_=np.array(O_); X=X[O_]; pe=np.r_[[[0,0]],Z[O_[:-1]]]; ds=X-pe; H=H[O_]; li=li[O_]; cz=c[O_]; ip=np.repeat(f0[O_]-np.r_[0,np.cumsum(cz)[:-1]],cz)+np.arange(cz.sum()); q=q[ip]; c=cz; f0=np.r_[0,np.cumsum(c)[:-1]]; dq=np.diff(q,axis=0,prepend=0); mk=np.ones(len(q),bool); mk[f0]=False; dv=dq[mk]
    e1=np.concatenate([vz(ds[:,0]),vz(ds[:,1]),(c-1).astype('<u2').view('u1'),(H[:,1]|(H[:,9]>0)*16|OLD[e][O_]*32).astype('u1'),H[:,2].astype('u1'),(H[:,3]|H[:,4]*16).astype('u1'),np.clip(H[:,5],0,255).astype('u1'),np.minimum((H[:,6]+3)//4*4,252).astype('u1'),np.minimum((H[:,7]+3)//4*4,252).astype('u1'),li.astype('<u2').view('u1'),vz(dv[:,0]),vz(dv[:,1])])
    m=IT.get(u,np.zeros(0,int)); q=it[m]; e2=np.concatenate([np.rint((q[:,0]-ox)/Q).astype('<i2').view('u1'),np.rint((q[:,1]-oy)/Q).astype('<i2').view('u1'),(np.rint(q[:,2]/(2*np.pi)*256).astype(int)&255).astype('u1'),np.clip(np.rint(q[:,3]*4),0,255).astype('u1'),q[:,4].astype('u1'),q[:,5].astype('u1')]) if len(m) else np.zeros(0,'u1')
    A=[],[],[]; box=shapely.box(ox-BS/2,oy-BS/2,ox+BS/2,oy+BS/2); al=np.array(byb.get((i,j),[]),int); na=0; R=[]; rk=[]; rn=[]
    if len(al):
        g=shapely.intersection(AG[al],box); pt,pi=shapely.get_parts(g,return_index=True); ok=(shapely.get_type_id(pt)==3); pt,pk=pt[ok],AK[al][pi[ok]]; ok=shapely.area(pt)>25; pt,pk=pt[ok],pk[ok]; na=len(pt)
        if na: rr,ri=shapely.get_rings(pt,return_index=True); cc,ci=shapely.get_coordinates(rr,return_index=True); keep=np.r_[ci[1:]==ci[:-1],False]; cc,ci=cc[keep],ci[keep]; rl=np.bincount(ci,minlength=len(rr)); qa=np.rint((cc-[ox,oy])/Q).astype(int); fa=np.r_[0,np.cumsum(rl)[:-1]]; da=np.diff(qa,axis=0,prepend=0); e3=np.concatenate([pk.astype('u1'),np.bincount(ri,minlength=na).astype('<u2').view('u1'),rl.astype('<u2').view('u1'),vz(da[:,0]),vz(da[:,1])]); nr=len(rr)
    if not na: e3=np.zeros(0,'u1'); nr=0
    nt='\n'.join(names[k] for k in ls).encode(); hd=np.array([n,int(mk.sum()),len(m),na,nr,int(rl.sum()) if na else 0,len(nt)],'<u4').view('u1'); raw=np.concatenate([hd,e1,e2,e3,np.frombuffer(nt,'u1')]).tobytes(); co=zlib.compressobj(9,zlib.DEFLATED,-15,9); b=co.compress(raw)+co.flush(); RAW[(i,j)]=raw; sz=[len(zlib.compress(v.tobytes(),9)) for v in (e1,e2,e3)]; sh=globals().setdefault('SH',np.zeros(3)); sh+=sz; tot+=[len(b),n,len(m),na,len(raw)]; bn[(i,j)]=b
print('MB roads, items, areas',SH/1e6); print('blocks',len(bn),'deflated MB',tot[0]/1e6,'edges',tot[1],'items',tot[2],'areas',tot[3],'raw MB',tot[4]/1e6,round(time.time()-t),'s')

if len(sys.argv)>1:      # squeeze harder, slow
    import zopfli.zlib as zz
    from multiprocessing import Pool
    def zp(r): return zz.compress(r,numiterations=5)[2:-4]
    with Pool(2) as P_:
        for k_,v_ in zip(list(RAW),P_.imap(zp,RAW.values(),chunksize=8)):
            if len(v_)<len(bn[k_]): bn[k_]=v_
O='/home/claude/work/app/data/r/'; shutil.rmtree(O,ignore_errors=True); os.makedirs(O); out=[]
def go(i,j,n,lim=1.7e6):
    k=[(x,y) for y in range(j,j+n) for x in range(i,i+n) if (x,y) in bn]; z=sum(len(bn[q]) for q in k)
    if not k: return
    if z>lim and n>1:
        for y in (0,n//2):
            for x in (0,n//2): go(i+x,j+y,n//2)
        return
    out.append((z,k))
for j in range(0,144,8):
    for i in range(0,160,8): go(i,j,8)
out.sort(key=lambda q:q[0]); fin=[]; C=lambda k:np.mean(k,0)
while out:
    z,k=out.pop(0)
    while z<6e5 and out:
        c=[(float(np.hypot(*(C(q[1])-C(k)))),n) for n,q in enumerate(out) if q[0]+z<1.5e6]
        if not c or min(c)[0]>11: break
        q=out.pop(min(c)[1]); z+=q[0]; k=k+q[1]
    fin.append((z,k))
fin.sort(key=lambda q:q[1][0]); idx={}
for n,(z,k) in enumerate(fin): json.dump({f'{x}_{y}':base64.b64encode(bn[x,y]).decode() for x,y in k},open(O+f'q{n:02d}.json','w'),separators=(',',':')); idx[f'data/r/q{n:02d}.json']=' '.join(f'{x}_{y}' for x,y in k)
json.dump({'b':idx},open(O+'index.json','w'),separators=(',',':')); print(len(fin),'files MiB',sum(q[0] for q in fin)/1048576,'max MB',max(q[0] for q in fin)/1e6)
