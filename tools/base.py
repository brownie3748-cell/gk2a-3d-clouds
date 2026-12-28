# lines of the road map: coast, provinces, counties, main roads, rail; Lambert km x 50 (20 m), as steps
import duckdb,json,zlib,base64,numpy as np,shapely,struct; from shapely.ops import linemerge
import sys; sys.path.insert(0,'../ship5'); import gk2a_live as G
c=duckdb.connect(); c.execute("LOAD spatial"); X0,Y1=-500,472; box=shapely.box(X0,Y1-1152,X0+1280,Y1)
def xy(g): 
    def f(a): x,y=G.ll2xy(a[:,1],a[:,0]); return np.c_[x,y]
    return shapely.transform(g,f)
def parts(g): 
    for q in shapely.get_parts(shapely.get_parts(np.atleast_1d(g))): yield q
def lines(gs,tol,minl=0.):
    m=linemerge([q for g in gs for q in shapely.get_parts(np.atleast_1d(g)) if q.geom_type=='LineString' and len(q.coords)>1]); m=shapely.simplify(shapely.get_parts(np.atleast_1d(m)),tol); m=shapely.get_parts(shapely.intersection(m,box)); return [np.asarray(q.coords) for q in m if q.geom_type=='LineString' and q.length>minl]
def pack(L):
    o=bytearray(); px=py=0
    def v(n):
        n=(n<<1)^(n>>63); n&=(1<<64)-1
        while n>127: o.append(n&127|128); n>>=7
        o.append(n)
    v(len(L))
    for a in sorted(L,key=lambda a:(int((a[0][1])//40),a[0][0])):
        q=np.round((a-[X0,Y1])*50).astype(int); k=np.r_[True,np.any(np.diff(q,axis=0)!=0,axis=1)]; q=q[k]; v(len(q))
        for x,y in q.tolist(): v(x-px); v(y-py); px,py=x,y
    return bytes(o)
D={}
ar=c.execute("SELECT country,g FROM 'division_area.parquet' WHERE subtype='country' AND class='land'").fetchall(); land=[]
for co,g in ar:
    if co not in('KR','KP','JP','CN'): continue      # a claim is not a coast
    g=shapely.make_valid(shapely.from_wkb(bytes(g))); g=shapely.intersection(g,shapely.box(112,27,140,46)); g=shapely.intersection(shapely.make_valid(xy(g)),box); print(co,g.area)
    for q in parts(g):
        if q.geom_type=='Polygon' and q.area>.02: 
            q=shapely.simplify(q,.03 if co=='KR' or co=='KP' else .12); 
            if not q.is_empty: land+= [np.asarray(r.coords) for r in [q.exterior,*[h for h in q.interiors if shapely.Polygon(h).area>.05]]]
D['land']=land
b=c.execute("SELECT subtype,g FROM 'division_boundary.parquet' WHERE class='land'").fetchall()
for k in ('region','county'): D[k]=lines([xy(shapely.from_wkb(bytes(g))) for s,g in b if s==k or (k=='region' and s=='country')],.06)
W=c.execute("SELECT ST_AsWKB(ST_GeomFromWKB(g)) FROM '../rd/water.parquet' WHERE subtype IN ('lake','reservoir','river','water') AND ST_Area(ST_GeomFromWKB(g))>2e-5").fetchall(); wa=[]
for (g,) in W:
    for q in parts(shapely.make_valid(xy(shapely.from_wkb(bytes(g))))):
        if q.geom_type=='Polygon' and q.area>.15:
            q=shapely.simplify(q,.03)
            if not q.is_empty and q.geom_type=='Polygon': wa+=[np.asarray(r.coords) for r in [q.exterior,*[h for h in q.interiors if shapely.Polygon(h).area>.1]]]
D['water']=wa
for k,cl,tol in (('m',"'motorway'",.02),('t',"'trunk'",.025),('p',"'primary'",.025),('s',"'secondary'",.03)): D[k]=lines([xy(shapely.from_wkb(bytes(g))) for (g,) in c.execute(f"SELECT ST_AsWKB(ST_GeomFromWKB(g)) FROM '../rd/seg.parquet' WHERE class={cl}").fetchall()],tol,.04)
D['rail']=lines([xy(shapely.from_wkb(bytes(g))) for (g,) in c.execute("SELECT g FROM 'rail.parquet' WHERE class IN ('standard_gauge','subway','light_rail')").fetchall()],.025,.25)
P={k:pack(v) for k,v in D.items()}
for k,v in D.items(): print(k,len(v),sum(map(len,v)),len(P[k])//1024,'KB')
def wr(fn,ks):
    b=b''.join(P[k] for k in ks); z=zlib.compressobj(9,zlib.DEFLATED,-15); p=z.compress(b)+z.flush(); json.dump({'k':ks,'z':base64.b64encode(p).decode()},open(fn,'w')); print(fn,len(p)*4//3//1024,'KB')
wr('base1.json',['land','region','county','water','m','t','p','rail']); wr('base2.json',['s'])
