# all boxes near a point, decoded from the page files
import json,base64,numpy as np,sys; sys.path.insert(0,'/home/claude/work'); from gk2a_live import ll2xy
GX,GY,S=-500,472,32.768; CL=[8,16,32,32]; D='/home/claude/work/app/data/'
idx=json.load(open(D+[f for f in ('tiles.json','ground.json','index.json') if __import__('os').path.exists(D+f)][0]))
def dec(u,cnt,i,j,cls,sub,fn):
    u=np.frombuffer(base64.b64decode(u),'<u4').reshape(-1,2); o=[]; k=at=0
    for c in cls:
        n=CL[c]; s=S/n; a,b,m=(int(sub[0]*n),int(sub[1]*n),int(sub[2]*n)) if sub else (0,0,n)
        for y in range(b,b+m):
            for x in range(a,a+m):
                q=(ord(cnt[k])-35)*91+ord(cnt[k+1])-35; k+=2
                if q: 
                    p=u[at:at+q].astype('i8'); cx,cy=GX+i*S+x*s,GY-j*S-y*s
                    X=cx+((p[:,0]&4095)+.5)/4096*s; Y=cy-((p[:,0]>>12&4095)+.5)/4096*s
                    o.append(np.c_[X,Y,p,np.full(q,c),np.arange(at,at+q)]); at+=q
    return np.concatenate(o)
def region(lat,lon,R=1.6):
    x,y=[float(v[0]) for v in ll2xy(np.array([lat]),np.array([lon]))] if True else 0
    out=[]; i0,i1=int((x-R-GX)//S),int((x+R-GX)//S); j0,j1=int((GY-y-R)//S),int((GY-y+R)//S)
    for i in range(i0,i1+1):
        for j in range(j0,j1+1):
            t=json.load(open(D+f't/{i}_{j}.json')); 
            if t.get('b'): a=dec(t['b'],t['n'],i,j,[0,1],None,0); out.append((f't/{i}_{j}',a))
            for f in idx['near'].get(f'{i}_{j}',[]):
                q,u,v,m=f; b=json.load(open(D+f'b/{q}.json')); out.append((f'b/{q}',dec(b['b'],b['n'],i,j,[2,3],[u,v,m],0)))
    F=[];A=[]
    for f,a in out:
        k=np.hypot(a[:,0]-x,a[:,1]-y)<R; F+=[f]*k.sum(); A.append(a[k])
    A=np.concatenate(A); p,q=A[:,2].astype('i8'),A[:,3].astype('i8'); sq=lambda v,m:(v/255)**2*m
    return x,y,np.array(F),A,dict(x=A[:,0],y=A[:,1],L=np.maximum(sq(p>>24&255,400),2.5),W=np.maximum(sq(q&255,200),2),a=(q>>8&255)/256*np.pi,h=np.maximum(sq(q>>16&255,560),2.2),k=q>>24&7,roof=q>>27&15)
