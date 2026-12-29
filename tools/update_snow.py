#!/usr/bin/env python3
"""Builds real-world snow cover maps for GK2A 3D Clouds on the viewer's LCC grids:
  - Korea:     1280 x 1152 (1 km/px, x in [-500, 780], y in [-680, 472]) -> snow.webp
  - East Asia: 1240 x 1200 (3 km/px, x in [-1720, 2000], y in [-1900, 1700]) -> o_snow.webp
  - Metadata:  snow.json

Data sources fused:
  1. High-resolution satellite NDSI snow cover (NASA GIBS: VIIRS NOAA-20 & NOAA-21 375 m,
     MODIS Aqua 500 m; multi-day clear-sky composite).
  2. Cloud-free 1 km multisensor satellite snow analysis (NOAA/NSIDC IMS 1 km).
  3. Ground snow depth: Open-Meteo snow depth grid + optional KMA API Hub ASOS/AWS
     snow depth (kma_snow1.php, only when KMA_KEY / --key is given).

Usage:
  python3 tools/update_snow.py --out site/data --date 2026-12-23
  python3 tools/update_snow.py --out live
"""
import argparse, datetime, gzip, io, json, math, os, re, sys, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np
from PIL import Image

UA = {'User-Agent': 'gk2a-3d-clouds-snow/1.0'}

# ---------- LCC projection (exact match with src/app.js & site/pipeline/gk2a_live.py)
_A = 6378.137
_F = 1.0 / 298.257223563
_E = math.sqrt(2.0 * _F - _F * _F)
_D2R = math.pi / 180.0
def _m(p): return math.cos(p) / math.sqrt(1.0 - (_E * math.sin(p)) ** 2)
def _t(p): return math.tan(math.pi / 4.0 - p / 2.0) / ((1.0 - _E * math.sin(p)) / (1.0 + _E * math.sin(p))) ** (_E / 2.0)
_P1, _P2, _L0 = 30.0 * _D2R, 60.0 * _D2R, 126.0 * _D2R
_N = math.log(_m(_P1) / _m(_P2)) / math.log(_t(_P1) / _t(_P2))
_FF = _m(_P1) / (_N * _t(_P1) ** _N)
_R0 = _A * _FF * _t(38.0 * _D2R) ** _N

def lcc_to_ll(x, y):
    r = np.hypot(x, _R0 - y)
    th = np.arctan2(x, _R0 - y)
    q = (r / (_A * _FF)) ** (1.0 / _N)
    p = np.pi / 2.0 - 2.0 * np.arctan(q)
    for _ in range(5):
        s = _E * np.sin(p)
        p = np.pi / 2.0 - 2.0 * np.arctan(q * ((1.0 - s) / (1.0 + s)) ** (_E / 2.0))
    return p / _D2R, (_L0 + th / _N) / _D2R

def ll_to_lcc(lat, lon):
    p = np.asarray(lat) * _D2R
    r = _A * _FF * (np.tan(np.pi / 4.0 - p / 2.0) / ((1.0 - _E * np.sin(p)) / (1.0 + _E * np.sin(p))) ** (_E / 2.0)) ** _N
    th = _N * (np.asarray(lon) * _D2R - _L0)
    return r * np.sin(th), _R0 - r * np.cos(th)

def make_grid(x0, y1, nx, ny, step):
    x = x0 + (np.arange(nx, dtype=np.float64) + 0.5) * step
    y = y1 - (np.arange(ny, dtype=np.float64) + 0.5) * step
    xx, yy = np.meshgrid(x, y)
    lat, lon = lcc_to_ll(xx, yy)
    return xx.astype(np.float32), yy.astype(np.float32), lat.astype(np.float32), lon.astype(np.float32)

def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()

# ---------- 1. NASA GIBS VIIRS (375 m) & MODIS (500 m) NDSI Snow Cover
def load_ndsi_lut():
    """Returns a dict mapping (r,g,b) -> NDSI value 1..100 from NASA GIBS colormap XML."""
    lut = {}
    try:
        txt = fetch('https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_NDSI_Snow_Cover.xml', timeout=15).decode()
        root = ET.fromstring(txt)
        for e in root.iter('ColorMapEntry'):
            if e.attrib.get('transparent') == 'true':
                continue
            sv = e.attrib.get('sourceValue', '').strip('[]')
            if sv.isdigit():
                v = int(sv)
                if 1 <= v <= 100:
                    rgb = tuple(int(c) for c in e.attrib['rgb'].split(','))
                    lut[rgb] = v
    except Exception as ex:
        print('warn: GIBS colormap fetch failed:', ex)
    return lut

def decode_ndsi_png(data, lut):
    im = Image.open(io.BytesIO(data)).convert('RGBA')
    a = np.asarray(im)
    alpha = a[..., 3] > 128
    out = np.zeros(a.shape[:2], dtype=np.float32)
    if not alpha.any():
        return out
    rgb = a[..., :3]
    if lut:
        # Fast vectorized hash lookup for exact colormap matches
        keys = (rgb[..., 0].astype(np.int32) << 16) | (rgb[..., 1].astype(np.int32) << 8) | rgb[..., 2].astype(np.int32)
        k_arr = np.array([(r << 16) | (g << 8) | b for (r, g, b) in lut.keys()], dtype=np.int32)
        v_arr = np.array(list(lut.values()), dtype=np.float32)
        order = np.argsort(k_arr)
        k_arr, v_arr = k_arr[order], v_arr[order]
        m_keys = keys[alpha]
        idx = np.searchsorted(k_arr, m_keys)
        idx_c = np.clip(idx, 0, len(k_arr) - 1)
        exact = k_arr[idx_c] == m_keys
        vals = np.where(exact, v_arr[idx_c], 0.0)
        # Fallback for any anti-aliased/interpolated non-transparent pixel: map G channel (240->133 => 1..99)
        if not exact.all():
            g_ch = rgb[..., 1][alpha].astype(np.float32)
            r_ch = rgb[..., 0][alpha].astype(np.float32)
            fb = np.where((r_ch > 248) & (g_ch < 20), 100.0, np.clip((241.0 - g_ch) * (99.0 / 108.0), 10.0, 99.0))
            vals = np.where(exact, vals, fb)
        out[alpha] = vals / 100.0
    else:
        g_ch = rgb[..., 1].astype(np.float32)
        out[alpha] = np.clip((241.0 - g_ch[alpha]) / 108.0, 0.1, 1.0)
    return out

def sample_latlon(grid_val, lat, lon, lat0, lon0, lat1, lon1):
    h, w = grid_val.shape
    u = (lon - lon0) / (lon1 - lon0) * (w - 1)
    v = (lat1 - lat) / (lat1 - lat0) * (h - 1)
    inside = (u >= 0) & (u <= w - 1) & (v >= 0) & (v <= h - 1)
    u = np.clip(u, 0, w - 1.001)
    v = np.clip(v, 0, h - 1.001)
    i = u.astype(np.int32)
    j = v.astype(np.int32)
    fx = u - i
    fy = v - j
    c00 = grid_val[j, i]
    c10 = grid_val[j, i + 1]
    c01 = grid_val[j + 1, i]
    c11 = grid_val[j + 1, i + 1]
    res = (c00 * (1 - fx) + c10 * fx) * (1 - fy) + (c01 * (1 - fx) + c11 * fx) * fy
    return np.where(inside, res, 0.0).astype(np.float32)

def fetch_gibs_composite(target_date, bbox, w, h, lut, days=4):
    """Multi-day clear-sky composite of VIIRS NOAA-20, VIIRS NOAA-21 (375 m) & MODIS Aqua (500 m)."""
    lat0, lon0, lat1, lon1 = bbox
    layers = [
        'VIIRS_NOAA20_NDSI_Snow_Cover',
        'VIIRS_NOAA21_NDSI_Snow_Cover',
        'MODIS_Aqua_NDSI_Snow_Cover',
    ]
    comp = np.zeros((h, w), dtype=np.float32)
    used = set()
    for d_off in range(days):
        dt = (target_date - datetime.timedelta(days=d_off)).strftime('%Y-%m-%d')
        decay = 1.0 - 0.08 * d_off
        day_max = np.zeros((h, w), dtype=np.float32)
        for layer in layers:
            u = (f'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi'
                 f'?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS={layer}'
                 f'&CRS=EPSG:4326&BBOX={lat0},{lon0},{lat1},{lon1}'
                 f'&WIDTH={w}&HEIGHT={h}&FORMAT=image/png&TIME={dt}')
            try:
                ndsi = decode_ndsi_png(fetch(u, timeout=25), lut)
                if (ndsi > 0).any():
                    day_max = np.maximum(day_max, ndsi)
                    used.add(layer.split('_')[0] + ' ' + layer.split('_')[1])
            except Exception as ex:
                print(f'warn: GIBS {layer} {dt}: {ex}')
        # Newest clear-sky observation takes priority; older days only fill gaps
        fill = (comp <= 0.01) & (day_max > 0.01)
        comp[fill] = day_max[fill] * decay
    return comp, sorted(used)

# ---------- 2. NOAA / NSIDC IMS 1 km Daily Snow & Ice Analysis
# Polar Stereographic (WGS84 sphere R=6371.2 km, true at 60N, central meridian -80 deg)
_IMS_R = 6371.2
_IMS_S = (1.0 + math.sin(60.0 * _D2R)) * _IMS_R
_IMS_N = 24576
_IMS_RES = 1.0  # km (approx 1.0 km at 60N; exact grid extent +/- 12288 km)

def ll_to_ims_ij(lat, lon):
    p = lat * _D2R
    l = (lon + 80.0) * _D2R
    r = _IMS_S * np.cos(p) / (1.0 + np.sin(p))
    # IMS polar stereographic: +x is 10E (lon=-80 is -y axis -> x = r*sin(lon+80), y = -r*cos(lon+80))
    x = r * np.sin(l)
    y = -r * np.cos(l)
    i = np.floor(x / _IMS_RES + _IMS_N / 2.0).astype(np.int32)
    j = np.floor(y / _IMS_RES + _IMS_N / 2.0).astype(np.int32)
    return i, j

def fetch_ims_1km(target_date, k_lat, k_lon, w_lat, w_lon):
    """Downloads NOAA IMS 1 km for target_date (or up to 2 days earlier) and samples both grids."""
    # Compute bounding box in IMS (i, j) so we only hold the East Asia slice in memory
    wi, wj = ll_to_ims_ij(w_lat, w_lon)
    ki, kj = ll_to_ims_ij(k_lat, k_lon)
    i0 = max(0, int(min(wi.min(), ki.min())) - 2)
    i1 = min(_IMS_N, int(max(wi.max(), ki.max())) + 3)
    j0 = max(0, int(min(wj.min(), kj.min())) - 2)
    j1 = min(_IMS_N, int(max(wj.max(), kj.max())) + 3)

    for d_off in range(3):
        dt = target_date - datetime.timedelta(days=d_off)
        doy = dt.timetuple().tm_yday
        u = f'https://noaadata.apps.nsidc.org/NOAA/G02156/1km/{dt.year}/ims{dt.year}{doy:03d}_00UTC_1km_v1.3.asc.gz'
        try:
            raw = fetch(u, timeout=45)
            sub = np.zeros((j1 - j0, i1 - i0), dtype=np.uint8)
            with gzip.GzipFile(fileobj=io.BytesIO(raw)) as gz:
                # Skip header until first 24576-byte grid row
                row_idx = 0
                while True:
                    line = gz.readline()
                    if not line:
                        break
                    if len(line) >= _IMS_N:
                        if j0 <= row_idx < j1:
                            sub[row_idx - j0] = np.frombuffer(line, dtype=np.uint8, count=i1 - i0, offset=i0) - 48
                        row_idx += 1
                        if row_idx >= j1:
                            break
            k_snow = (sub[np.clip(kj - j0, 0, j1 - j0 - 1), np.clip(ki - i0, 0, i1 - i0 - 1)] == 4).astype(np.float32)
            w_snow = (sub[np.clip(wj - j0, 0, j1 - j0 - 1), np.clip(wi - i0, 0, i1 - i0 - 1)] == 4).astype(np.float32)
            print(f'IMS 1km {dt.strftime("%Y-%m-%d")}: Korea snow px={int(k_snow.sum())}, EastAsia snow px={int(w_snow.sum())}')
            return k_snow, w_snow, f'NOAA/NSIDC IMS 1 km ({dt.strftime("%Y-%m-%d")})'
        except Exception as ex:
            print(f'warn: IMS 1km {dt}: {ex}')
    return None, None, None

# ---------- 3. Open-Meteo real snow depth grid (free, no key)
def fetch_open_meteo_snow(target_date, k_lat, k_lon, w_lat, w_lon):
    """Queries Open-Meteo snow_depth (m) on a coarse grid over East Asia + finer grid over Korea."""
    # Coarse East Asia grid (9x8 = 72 points) + Korea grid (7x8 = 56 points)
    w_lats = np.linspace(22.0, 52.0, 8)
    w_lons = np.linspace(106.0, 146.0, 9)
    k_lats = np.linspace(33.0, 41.5, 8)
    k_lons = np.linspace(124.5, 131.5, 7)

    today = datetime.datetime.now(datetime.timezone.utc).date()
    dt_str = target_date.strftime('%Y-%m-%d')
    use_archive = (today - target_date).days > 14

    def query_grid(lats, lons):
        pts = [(float(la), float(lo)) for la in lats for lo in lons]
        la_s = ','.join(f'{p[0]:.2f}' for p in pts)
        lo_s = ','.join(f'{p[1]:.2f}' for p in pts)
        if use_archive:
            u = f'https://archive-api.open-meteo.com/v1/archive?latitude={la_s}&longitude={lo_s}&hourly=snow_depth&start_date={dt_str}&end_date={dt_str}&timezone=UTC'
        else:
            u = f'https://api.open-meteo.com/v1/forecast?latitude={la_s}&longitude={lo_s}&hourly=snow_depth&start_date={dt_str}&end_date={dt_str}&timezone=UTC'
        arr = json.loads(fetch(u, timeout=25).decode())
        if isinstance(arr, dict):
            arr = [arr]
        vals = np.zeros((len(lats), len(lons)), dtype=np.float32)
        for idx, item in enumerate(arr):
            sd = [v for v in (item.get('hourly', {}).get('snow_depth') or []) if v is not None]
            vals[idx // len(lons), idx % len(lons)] = float(sd[-1]) if sd else 0.0
        # Open-Meteo returns rows south->north; flip to north->south for sample_latlon
        return vals[::-1]

    try:
        kg = query_grid(k_lats, k_lons)
        wg = query_grid(w_lats, w_lons)
        k_cm = sample_latlon(kg * 100.0, k_lat, k_lon, k_lats[0], k_lons[0], k_lats[-1], k_lons[-1])
        w_cm = sample_latlon(wg * 100.0, w_lat, w_lon, w_lats[0], w_lons[0], w_lats[-1], w_lons[-1])
        print(f'Open-Meteo snow depth ({dt_str}): Korea max={k_cm.max():.1f} cm, EastAsia max={w_cm.max():.1f} cm')
        return k_cm, w_cm, f'Open-Meteo ({dt_str})'
    except Exception as ex:
        print('warn: Open-Meteo snow depth failed:', ex)
        return np.zeros_like(k_lat), np.zeros_like(w_lat), None

# ---------- 4. Optional KMA API Hub real-time snow depth (ASOS/AWS laser gauges)
def fetch_kma_snow(target_dt_utc, key):
    """Fetches KMA total snow depth (cm) via kma_snow1.php if a key is provided.
    Returns list of (x_km, y_km, depth_cm) or []."""
    if not key:
        return []
    kst = target_dt_utc + datetime.timedelta(hours=9)
    tm = kst.strftime('%Y%m%d%H00')
    u = f'https://apihub.kma.go.kr/api/typ01/url/kma_snow1.php?sd=tot&tm={tm}&help=0&authKey={key}'
    try:
        txt = fetch(u, timeout=20).decode('euc-kr', errors='ignore')
        pts = []
        for line in txt.splitlines():
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            parts = line.split()
            # Format: TM STN LON LAT STN_KO ... SD_TOT (cm)
            if len(parts) >= 8 and parts[0].isdigit():
                try:
                    lon, lat = float(parts[2]), float(parts[3])
                    # Find numeric snow depth column (usually last or near-last float >= 0)
                    sd = float(parts[-1])
                    if 32.0 <= lat <= 40.0 and 124.0 <= lon <= 132.0 and 0.0 <= sd < 500.0:
                        x, y = ll_to_lcc(lat, lon)
                        pts.append((float(x), float(y), sd))
                except ValueError:
                    continue
        print(f'KMA snow stations ({tm} KST): {len(pts)} stations, snowy={sum(1 for p in pts if p[2] > 0)}')
        return pts
    except Exception as ex:
        print('warn: KMA snow fetch failed:', ex)
        return []

def apply_kma_stations(cover, kx, ky, pts):
    """Blends KMA ground station snow depths into the Korea cover map within ~28 km radius."""
    if not pts:
        return cover
    num = np.zeros_like(cover)
    den = np.zeros_like(cover)
    for sx, sy, cm in pts:
        d2 = (kx - sx) ** 2 + (ky - sy) ** 2
        w = np.exp(-d2 / (2.0 * 18.0 ** 2))
        mask = w > 0.02
        if mask.any():
            sc = 0.0 if cm < 0.2 else min(1.0, 1.0 - math.exp(-cm / 3.5))
            num[mask] += w[mask] * sc
            den[mask] += w[mask]
    has = den > 0.05
    if has.any():
        stn_cov = num[has] / den[has]
        alpha = np.clip(den[has] * 0.75, 0.0, 0.75)
        cover = cover.copy()
        cover[has] = cover[has] * (1.0 - alpha) + stn_cov * alpha
    return cover

def depth_to_cover(cm):
    """Converts real snow depth (cm) to fractional ground snow cover 0..1."""
    return np.where(cm < 0.3, 0.0, np.clip(1.0 - np.exp(-cm / 4.0), 0.0, 1.0)).astype(np.float32)

def fuse(ndsi, ims, depth_cm, coarse_depth=False):
    """Fuses high-resolution satellite NDSI, cloud-free IMS 1 km, and real ground snow depth."""
    # High-res satellite NDSI (0..1): inside IMS snow mask, NDSI >= 0.12 gives crisp fractional detail;
    # outside IMS snow mask, require classic NDSI >= 0.42 to avoid cloud-edge / urban false positives.
    sat_in = np.where(ndsi >= 0.12, np.clip((ndsi - 0.10) / 0.55, 0.25, 1.0), 0.0).astype(np.float32)
    sat_out = np.where(ndsi >= 0.42, np.clip((ndsi - 0.35) / 0.40, 0.0, 1.0), 0.0).astype(np.float32)
    dep = depth_to_cover(depth_cm)

    if ims is not None:
        in_ims = ims > 0.5
        # Inside IMS 1 km snow area: sharp VIIRS/MODIS NDSI where clear, or depth-modulated IMS where cloudy
        cov_in = np.where(sat_in > 0.02, np.maximum(sat_in, dep * 0.85), np.maximum(0.55, dep))
        # Outside IMS 1 km snow area: only strong high-res NDSI ridges (or fresh local depth in Korea)
        fresh = np.zeros_like(dep) if coarse_depth else np.where(depth_cm >= 2.0, dep * 0.85, 0.0)
        cov_out = np.maximum(sat_out, fresh)
        cov = np.where(in_ims, cov_in, cov_out)
    else:
        cov = np.maximum(sat_out, dep * 0.9)

    return np.clip(cov, 0.0, 1.0)

def land_mask(terrain_path, w, h):
    """Returns True on land pixels (terrain.webp R > 8) so open ocean stays clean 0."""
    p = Path(terrain_path)
    if not p.exists():
        return None
    im = Image.open(p).convert('L')
    if im.size != (w, h):
        im = im.resize((w, h), Image.BILINEAR)
    return np.asarray(im) > 7

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='live', help='Output directory for snow.webp, o_snow.webp, snow.json')
    ap.add_argument('--date', default='', help='Target UTC date YYYY-MM-DD (default: today UTC)')
    ap.add_argument('--key', default='', help='Optional path to KMA API Hub key file')
    ap.add_argument('--days', type=int, default=4, help='Days of VIIRS/MODIS clear-sky composite')
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    root = Path(__file__).resolve().parent.parent

    if args.date:
        target_date = datetime.date.fromisoformat(args.date)
        target_dt = datetime.datetime(target_date.year, target_date.month, target_date.day, 12, 0, tzinfo=datetime.timezone.utc)
    else:
        target_dt = datetime.datetime.now(datetime.timezone.utc)
        target_date = target_dt.date()

    print(f'Building real snow cover for {target_date} -> {out}')
    kx, ky, k_lat, k_lon = make_grid(-500.0, 472.0, 1280, 1152, 1.0)
    wx, wy, w_lat, w_lon = make_grid(-1720.0, 1700.0, 1240, 1200, 3.0)

    sources = []

    # 1. NASA GIBS VIIRS 375 m + MODIS 500 m NDSI
    lut = load_ndsi_lut()
    k_bbox = (float(k_lat.min()) - 0.2, float(k_lon.min()) - 0.2, float(k_lat.max()) + 0.2, float(k_lon.max()) + 0.2)
    w_bbox = (float(w_lat.min()) - 0.5, float(w_lon.min()) - 0.5, float(w_lat.max()) + 0.5, float(w_lon.max()) + 0.5)
    k_gibs_raw, k_sats = fetch_gibs_composite(target_date, k_bbox, 1600, 1400, lut, days=args.days)
    w_gibs_raw, w_sats = fetch_gibs_composite(target_date, w_bbox, 1400, 1300, lut, days=args.days)
    k_ndsi = sample_latlon(k_gibs_raw, k_lat, k_lon, *k_bbox)
    w_ndsi = sample_latlon(w_gibs_raw, w_lat, w_lon, *w_bbox)
    sats = sorted(set(k_sats) | set(w_sats))
    if sats:
        sources.append('NASA GIBS (' + ', '.join(sats) + ' NDSI)')
        print(f'NASA GIBS ({", ".join(sats)}): Korea snow px={(k_ndsi > 0.05).sum()}, EastAsia snow px={(w_ndsi > 0.05).sum()}')

    # 2. NOAA / NSIDC IMS 1 km cloud-free snow analysis
    k_ims, w_ims, ims_src = fetch_ims_1km(target_date, k_lat, k_lon, w_lat, w_lon)
    if ims_src:
        sources.append(ims_src)

    # 3. Open-Meteo real snow depth
    k_cm, w_cm, om_src = fetch_open_meteo_snow(target_date, k_lat, k_lon, w_lat, w_lon)
    if om_src:
        sources.append(om_src)

    # Fuse satellite + IMS + depth
    k_cov = fuse(k_ndsi, k_ims, k_cm, coarse_depth=False)
    w_cov = fuse(w_ndsi, w_ims, w_cm, coarse_depth=True)

    # 4. Optional KMA API Hub ASOS/AWS snow depth stations
    kma_key = ''
    if args.key and Path(args.key).exists():
        kma_key = Path(args.key).read_text().strip()
    elif os.environ.get('KMA_KEY'):
        q = os.environ['KMA_KEY'].strip()
        m = re.search(r'authKey=([\w-]{8,})', q) or re.fullmatch(r'([\w-]{8,})', q)
        if m:
            kma_key = m.group(1)
    kma_pts = fetch_kma_snow(target_dt, kma_key) if kma_key else []
    if kma_pts:
        k_cov = apply_kma_stations(k_cov, kx, ky, kma_pts)
        sources.append(f'KMA ASOS/AWS ({len(kma_pts)} stations)')

    # Mask open ocean so snow only covers land
    kmask = land_mask(root / 'site/data/terrain.webp', 1280, 1152)
    wmask = land_mask(root / 'site/data/o_terrain.webp', 1240, 1200)
    if kmask is not None:
        k_cov = np.where(kmask, k_cov, 0.0)
    if wmask is not None:
        w_cov = np.where(wmask, w_cov, 0.0)

    # Save compact lossless WebP grayscale images
    k_u8 = np.clip(np.round(k_cov * 255.0), 0, 255).astype(np.uint8)
    w_u8 = np.clip(np.round(w_cov * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(k_u8, mode='L').save(out / 'snow.webp', 'WEBP', lossless=True, quality=90, method=6)
    Image.fromarray(w_u8, mode='L').save(out / 'o_snow.webp', 'WEBP', lossless=True, quality=90, method=6)

    meta = {
        'date': target_date.strftime('%Y-%m-%d'),
        'updated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'sources': sources,
        'stations': len(kma_pts),
        'koreaPct': round(float((k_u8 > 25).mean() * 100.0), 2),
        'widePct': round(float((w_u8 > 25).mean() * 100.0), 2),
    }
    (out / 'snow.json').write_text(json.dumps(meta, separators=(',', ':')))
    print(f'Saved snow.webp ({(out / "snow.webp").stat().st_size // 1024} KB), '
          f'o_snow.webp ({(out / "o_snow.webp").stat().st_size // 1024} KB), '
          f'Korea snowy={meta["koreaPct"]}%, EastAsia snowy={meta["widePct"]}%')

if __name__ == '__main__':
    main()
