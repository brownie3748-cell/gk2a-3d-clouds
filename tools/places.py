# every place that can be searched, in one packed file: name, English name, kind, district, position to 11 m
import duckdb,re,json,zlib,base64,collections,numpy as np,shapely; from shapely import STRtree
c=duckdb.connect(); c.execute("LOAD spatial"); Q=lambda s:c.execute(s).fetchall(); HAN=re.compile('[가-힣]'); LAT=re.compile('[A-Za-z]')
SIDO={'KR-11':'서울','KR-26':'부산','KR-27':'대구','KR-28':'인천','KR-29':'광주','KR-30':'대전','KR-31':'울산','KR-41':'경기','KR-42':'강원','KR-43':'충북','KR-44':'충남','KR-45':'전북','KR-46':'전남','KR-47':'경북','KR-48':'경남','KR-49':'제주','KR-50':'세종'}
A=c.execute("SELECT n,ST_AsWKB(ST_GeomFromWKB(g)) g FROM 'division_area.parquet' WHERE subtype='county' AND class='land' AND country='KR'").fetchall(); cg=[shapely.from_wkb(bytes(g)) for _,g in A]; cn=[n for n,_ in A]; ct=STRtree(cg)
R=c.execute("SELECT n,g FROM 'division_area.parquet' WHERE subtype='region' AND class='land' AND country='KR'").fetchall(); rg=[shapely.from_wkb(bytes(g)) for _,g in R]; short=lambda n:{'충청북도':'충북','충청남도':'충남','경상북도':'경북','경상남도':'경남','전라남도':'전남','전북특별자치도':'전북','전라북도':'전북','강원특별자치도':'강원','제주특별자치도':'제주'}.get(n,n[:2]); print([n for n,_ in R]); rt=STRtree(rg); rn=[short(n) for n,_ in R]
gu={n:g for n,g in ()}
def region(P):
    p=shapely.points(P); o=[-1]*len(P); a,b=ct.query(p,'within'); s=[-1]*len(P); 
    for i,j in zip(a,b): o[i]=j
    a,b=rt.query(p,'within')
    for i,j in zip(a,b): s[i]=j
    m=[i for i in range(len(P)) if o[i]<0]
    if m:
        ix,d=ct.query_nearest(p[m],return_distance=True)
        for (k,j),q in zip(ix.T,d):
            if q<.06: o[m[k]]=j; 
    ret=[((rn[s[i]]+' ' if s[i]>=0 else '')+cn[o[i]] if o[i]>=0 else rn[s[i]] if s[i]>=0 else '') for i in range(len(P))]
    return ['경북 울릉군' if x>131.8 and y>37 else r for r,(x,y) in zip(ret,P)]
E=[]   # ko,en,kind,x,y,rank (0 best)
def add(n,ko,en,k,x,y,r=3):
    n=(n or '').strip(); ko=(ko or '').strip() or (n if HAN.search(n) else ''); en=(en or '').strip() or (n if not HAN.search(n) and LAT.search(n) else '')
    if ko and LAT.search(ko) and HAN.search(ko) and not en:
        m=re.match(r'^([^A-Za-z(]*[가-힣][^A-Za-z(]*)[ (]+([A-Za-z].*?)\)?$',ko)
        if m and len(m[1].strip())>1: ko,en=m[1].strip(),m[2]
    if k!='x' and len(ko)>26 or not (ko or en) or len(en)>44: return
    E.append((re.sub(r'\s+',' ',ko),re.sub(r'\s+',' ',en),k,float(x),float(y),r))
# administrative
for n,ko,en,st,cl,co,x,y in Q("SELECT n,ko,en,subtype,class,country,x,y FROM 'division.parquet'"):
    if co not in('KR','KP'): continue
    q=ko or n; k={'region':'r','county':'c','country':None}.get(st,'v')
    if k is None: continue
    if q.endswith(('구','시','군')) and st!='region': k='c'
    elif k=='v' and q.endswith(('동','읍','면','가')): k='d'
    add(n,ko,en,k,x,y,{'r':0,'c':0,'d':1,'v':3}[k])
for n,ko,en,cl,x,y in Q("SELECT n,ko,en,class,x,y FROM 'infrastructure.parquet' WHERE class IN ('railway_station','subway_station','ferry_terminal','motorway_junction','bus_station','airport','international_airport','military_airport','regional_airport','municipal_airport','viewpoint','toll_booth','bridge')"):
    q=ko or n
    if cl in('railway_station','subway_station'): 
        if HAN.search(q) and not re.search('역($|[ (])',q): ko=q=re.sub(r'\s*\(.*','',q)+'역'
        if en and not re.search('Station',en): en+=' Station'
        add(n,ko,en,'s',x,y,1)
    elif 'airport' in cl:
        if '공항' in q and '군' not in q: add(n,ko,en,'a',x,y,0)
    elif cl=='ferry_terminal': add(n,ko,en,'f',x,y,3)
    elif cl=='motorway_junction' and re.search('(IC|JC|나들목|분기점)$',q): add(n,ko,en,'j',x,y,2)
    elif cl=='bus_station' and '터미널' in q: add(n,ko,en,'b',x,y,2)
    elif cl=='viewpoint' and re.search('전망대|대$',q): add(n,ko,en,'l',x,y,3)
    elif cl=='bridge' and re.search('(대교|교)$',q) and '대교' in q: add(n,ko,en,'l',x,y,3)
for n,ko,en,cl,e,x,y,a in Q("SELECT n,ko,en,class,elevation,x,y,a FROM 'land.parquet'"):
    k={'peak':'m','island':'i','islet':'i','archipelago':'i','beach':'h','volcano':'m','mountain_range':'m','hill':'m','cave_entrance':'l','valley':'l','saddle':'m'}.get(cl)
    if k: 
        try: h=float(e or 0)
        except: h=0
        add(n,ko,en,k,x,y,1 if h>1000 or cl=='volcano' else 2 if k!='m' or h>500 else 3)
for n,ko,en,cl,x,y,a in Q("SELECT n,ko,en,class,x,y,a FROM 'water.parquet' WHERE class IN ('reservoir','river','lake','waterfall','bay','cape','strait','hot_spring','lagoon') OR (class='stream' AND n LIKE '%천')"):
    add(n,ko,en,'w',x,y,2 if (a or 0)>5e-5 or cl=='river' else 4)
KI={'college_university':'u','hospital':'o','elementary_school':'e','middle_school':'e','high_school':'e','park':'p','national_park':'p','nature_reserve':'p','garden':'p','beach':'h','museum':'l','stadium_arena':'l','amusement_park':'l','zoo':'l','aquarium':'l','castle':'l','fort':'l','historic_site':'l','monument':'l','buddhist_place_of_worship':'t','government_office':'g','community_and_government':'g','police_station':'g','fire_station':'g','courthouse':'g','government_department':'g','mountain':'m','condominium':'n','department_store':'q','superstore':'q','shopping_mall':'q','warehouse_club_store':'q','market':'q','farmers_market':'q','cultural_center':'l','library':'l','train_station':'s','airport':'a','lighthouse':'l','observatory':'l','planetarium':'l','research_institute':'g','campus_building':'u','waterfall':'w','lake':'w','ski_area':'l','resort':'l','golf_course':'l','island':'i','performing_arts_venue':'l','military_site':None}
PAT={'u':'(대학교|대학|캠퍼스|University)( .{0,8}캠퍼스)?$','o':'(대학교병원|대학병원|의료원|종합병원|성모병원|아산병원|세브란스|병원)$','e':'(초등학교|중학교|고등학교)$','p':'(공원|수목원|식물원|휴양림|생태원|정원|숲|유원지)$','h':'(해수욕장|해변)$','t':'(사|암)$','g':'(도청|시청|군청|구청|행정복지센터|주민센터|읍사무소|면사무소|기상청|기상지청|기상대|관측소|센터|연구원|연구소|경찰서|소방서|법원|교육청|세무서|검찰청)$','m':'(산|봉|령|재|고개|대)$','n':'(아파트|단지|빌|파크|자이|푸르지오|래미안|힐스테이트|더샵|캐슬).*$','q':'(점|마트|아울렛|몰|시장|백화점|플라자|스퀘어)$','s':'역$','a':'공항$'}
CF={'o':.93,'e':.6,'p':.75,'t':.85,'g':.75,'m':.8,'n':.6,'q':.9,'l':.92,'u':.7,'h':.7,'w':.8,'i':.8,'s':.8,'a':.8}
for n,ko,en,cat,cf,x,y in Q("SELECT n,ko,en,cat,confidence,x,y FROM 'place.parquet' WHERE operating_status_ok") if False else Q("SELECT n,ko,en,cat,confidence,x,y FROM 'place.parquet' WHERE st IS NULL OR st<>'permanently_closed'"):
    k=KI.get(cat); m=re.sub(r'\s*\(.*?\)','',ko or n).strip()
    if '기상' in m and re.search('(기상청|기상지청|기상대|기상관측소|기상과학관|기상레이더.*)$',m): k='g'; cf=1
    if not k or cf<CF[k]: continue
    base=re.sub(r"\s+[A-Za-z].*$",'',m) if HAN.search(m) else m
    if k in PAT and not re.search(PAT[k],base): 
        if not(k=='p' and cat=='national_park'): continue
    if not HAN.search(m) and cat not in('museum','national_park','stadium_arena','college_university','amusement_park'): continue
    if k=='g' and re.search('(고객|서비스|판매|정비|교육|심리|상담|운전|문화|스포츠|체험)센터$',base): continue
    add(m,'' ,en,k,x,y,2 if k in'uo' and re.search('(대학교|대학교병원|의료원)$',base) else 1 if re.search('(도청|시청|군청|구청|기상청|기상지청|기상대)$',base) else 4 if k in 'enqt' else 3)
# main roads by district
for n,x,y,l,k in Q("SELECT name,avg(ST_X(ST_Centroid(ST_GeomFromWKB(g)))),avg(ST_Y(ST_Centroid(ST_GeomFromWKB(g)))),count(*),round(ST_X(ST_StartPoint(ST_GeomFromWKB(g)))*6)*1000+round(ST_Y(ST_StartPoint(ST_GeomFromWKB(g)))*8) cell FROM '../rd/seg.parquet' WHERE class IN ('motorway','trunk','primary','secondary','tertiary') AND name IS NOT NULL AND regexp_matches(name,'(로|고속도로|순환도로)$') GROUP BY name,cell"): add(n,'','','z',x,y,4)
for l in open('asos.txt',encoding='utf8').read().split('\n'):
    i,k,e,x,y=l.split('\t'); add(f'{k} ASOS {i}',f'{k} ASOS {i}',f'{e} weather station {i}','x',float(x),float(y),1)
print(len(E),collections.Counter(e[2] for e in E))
# the same name of the same kind close together is one place
g_=collections.defaultdict(list)
for e in E: g_[(e[0] or e[1]).replace(' ','')].append(e)
O=[]; near={'z':9,'w':9,'v':1.5,'d':3,'s':1.2,'c':12,'r':50,'m':2.5,'a':5,'u':1.5,'p':1.5,'l':1.5}
for n,L in g_.items():
    L.sort(key=lambda e:(e[5],-bool(e[1]))); K=[]
    for e in L:
        t=next((q for q in K if (q[2]==e[2] or {q[2],e[2]}<={'c','d','v'} or {q[2],e[2]}<={'m','l','p'}) and np.hypot((q[3]-e[3])*89,(q[4]-e[4])*111)<near.get(e[2],1)),None)
        if t is None: K.append(list(e))
        elif not t[1] and e[1]: t[1]=e[1]
    O+=K
for e in O:
    if e[1]=='Liancourt Rocks': e[1]='Dokdo (Liancourt Rocks)'
reg=region([(e[3],e[4]) for e in O]); 
O=[(e,r) for e,r in zip(O,reg)]; print(len(O),collections.Counter(e[2] for e,_ in O))
EN={'서울':'Seoul','부산':'Busan','대구':'Daegu','인천':'Incheon','광주':'Gwangju','대전':'Daejeon','울산':'Ulsan','경기':'Gyeonggi','강원':'Gangwon','충북':'Chungbuk','충남':'Chungnam','전북':'Jeonbuk','전남':'Jeonnam','경북':'Gyeongbuk','경남':'Gyeongnam','제주':'Jeju','세종':'Sejong'}
ce={}
for n,en in Q("SELECT coalesce(ko,n),en FROM 'division.parquet' WHERE country='KR' AND subtype='county' AND en IS NOT NULL"): ce[n]=re.sub('-(si|gun|gu)$','',en)
def ren(r):
    a=r.split(' '); o=[ce.get(a[1],a[1])] if len(a)>1 else []
    if a[0] and EN.get(a[0],a[0]) not in o: o.append(EN.get(a[0],a[0]))
    return ', '.join(o)
rl=sorted({r for _,r in O}); ri={r:i for i,r in enumerate(rl)}; ks=sorted({e[2] for e,_ in O}); out=[]
O.sort(key=lambda q:(q[0][2],q[1],q[0][0]))
lines='\n'.join('\t'.join((e[0],e[1])) for e,_ in O); num={'k':''.join(e[2] for e,_ in O),'r':''.join(str(min(e[5],9)) for e,_ in O),'g':[ri[r] for _,r in O],'x':[round((e[3]-124)*1e4) for e,_ in O],'y':[round((e[4]-33)*1e4) for e,_ in O]}
dl=lambda a:[a[0]]+[b-c for c,b in zip(a,a[1:])]
raw=json.dumps({'R':rl,'Q':[ren(r) for r in rl],'n':lines,'k':num['k'],'r':num['r'],'g':dl(num['g']),'x':dl(num['x']),'y':dl(num['y'])},ensure_ascii=False,separators=(',',':')).encode()
z=zlib.compressobj(9,zlib.DEFLATED,-15); p=z.compress(raw)+z.flush(); open('places.json','w').write(json.dumps({'z':base64.b64encode(p).decode()})); print('raw KB',len(raw)//1024,'packed KB',len(p)*4//3//1024)
import random; random.seed(2)
for q in ('복대동','야당역','충북대학교','한라산','청주기상지청','부모산','상당로','청주국제공항','대청호','경복궁','해운대','오송역','운정'):
    print(q,[(e[0],e[1],e[2],r,e[5]) for e,r in O if q in e[0]][:4])
print([e[0]+'/'+e[1]+'/'+e[2]+'/'+r for e,r in random.sample(O,40)])

print(rl[60:64],[ren(r) for r in rl[60:64]],[ (e,r) for e,r in O if e[0]=='독도'])
