import duckdb,urllib.request,urllib.parse,re,time,sys
u='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'; c=duckdb.connect(); c.execute("LOAD httpfs; LOAD spatial; SET threads=8; SET enable_progress_bar=false; SET http_retries=6")
SK="bbox.xmin<132 AND bbox.xmax>124.5 AND bbox.ymin<38.7 AND bbox.ymax>33.0 AND NOT (bbox.xmin>129.0 AND bbox.ymin<34.86)"
J=[('divisions','division',"SELECT names.primary n,map_extract(names.common,'ko')[1] ko,map_extract(names.common,'en')[1] en,subtype,class,country,region,parent_division_id pid,id,population,ST_X(geometry) x,ST_Y(geometry) y"),
('places','place',"SELECT names.primary n,map_extract(names.common,'ko')[1] ko,map_extract(names.common,'en')[1] en,basic_category cat,taxonomy.primary tx,confidence,operating_status st,ST_X(geometry) x,ST_Y(geometry) y"),
('base','land',"SELECT names.primary n,map_extract(names.common,'ko')[1] ko,map_extract(names.common,'en')[1] en,subtype,class,elevation,ST_X(ST_Centroid(geometry)) x,ST_Y(ST_Centroid(geometry)) y,ST_Area(geometry) a"),
('base','water',"SELECT names.primary n,map_extract(names.common,'ko')[1] ko,map_extract(names.common,'en')[1] en,subtype,class,ST_X(ST_Centroid(geometry)) x,ST_Y(ST_Centroid(geometry)) y,ST_Area(geometry) a"),
('base','infrastructure',"SELECT names.primary n,map_extract(names.common,'ko')[1] ko,map_extract(names.common,'en')[1] en,subtype,class,ST_X(ST_Centroid(geometry)) x,ST_Y(ST_Centroid(geometry)) y"),
('divisions','division_boundary',"SELECT subtype,class,country,region,ST_AsWKB(geometry) g"),
('divisions','division_area',"SELECT names.primary n,subtype,class,country,ST_AsWKB(geometry) g")]
for th,ty,sel in J:
    if len(sys.argv)>1 and ty not in sys.argv[1:]: continue
    f=[]; tok=''; k=f'release/2026-12-16.0/theme={th}/type={ty}/'; t=time.time()
    while True:
        x=urllib.request.urlopen(u+'?list-type=2&prefix='+k+tok,timeout=60).read().decode(); f+=re.findall(r'<Key>([^<]+\.parquet)</Key>',x); m=re.search(r'<NextContinuationToken>([^<]+)<',x)
        if not m: break
        tok='&continuation-token='+urllib.parse.quote(m.group(1))
    hit=[]
    for q in f:
        r=dict((a,(b,d)) for a,b,d in c.execute(f"SELECT path_in_schema,min(CAST(stats_min_value AS DOUBLE)),max(CAST(stats_max_value AS DOUBLE)) FROM parquet_metadata('{u+q}') WHERE path_in_schema IN ('bbox, xmin','bbox, ymin') GROUP BY 1").fetchall())
        if r['bbox, xmin'][0]<132 and r['bbox, xmin'][1]>124.5 and r['bbox, ymin'][0]<38.7 and r['bbox, ymin'][1]>33.0: hit.append(q)
    L="["+",".join(f"'{u+q}'" for q in hit)+"]"; nn='' if ty=='division_boundary' else ' AND names.primary IS NOT NULL'
    try: c.execute(f"COPY ({sel} FROM read_parquet({L}) WHERE {SK}{nn}) TO '{ty}.parquet' (FORMAT parquet,COMPRESSION zstd)"); print(ty,len(f),len(hit),round(time.time()-t),'s',c.execute(f"SELECT count(*) FROM '{ty}.parquet'").fetchone(),flush=True)
    except Exception as e: print(ty,'ERR',str(e)[:400],flush=True)
