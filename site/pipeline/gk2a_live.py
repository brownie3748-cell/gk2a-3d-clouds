#!/usr/bin/env python3
"""GK2A 3D Clouds: turns the newest GK2A images into the cloud layers that the page draws.

Inputs, all public. Only the KMA API Hub needs a key, and without one its stations are left out:
  GK2A AMI level 1B full disk   https://noaa-gk2a-pds.s3.amazonaws.com   (KMA data, mirrored by NOAA)
  cloud top height, type, fog    https://nmsc.kma.go.kr                 (KMA National Meteorological Satellite Center, KOGL type 1)
  rain intensity, rain or snow   https://radar.kma.go.kr                (KMA Weather Radar Center, KOGL type 1)
  cloud base, visibility, humidity  https://apihub.kma.go.kr            (KMA ASOS and AWS stations, synoptic reports of the neighbours; key in the file given as --key)
  airport cloud base, visibility https://aviationweather.gov             (METAR)
  temperature with height        https://api.open-meteo.com
Between the stations: every place gets an estimate from the readings around it, weighted by distance and height, on top of what
humidity (over 700 stations), the terrain and the satellite's fog and cloud pictures say about that very place. See between().
Usage: python3 gk2a_live.py --static static.bin --out DIR --doc FILE [--time YYYYMMDDHHMM,.. (UTC)] [--key FILE]
  static.bin is a zip of land, sea, terrain and clear-sky maps. The --doc FILE is the page's present list of frames, as read from it.
  Makes the newest frame, then for about four minutes the hourly ones that the list lacks. Prints NOTHING NEW, or the files to upload in
  order, the change for the list with ID1, ID2, .. in place of the ids of those uploads, and ids that can be deleted.
Needs: numpy opencv-python-headless h5py pillow
"""
import sys, os, io, re, json, math, time, zlib, zipfile, base64, argparse, datetime as D, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2, h5py
from PIL import Image
S3 = 'https://noaa-gk2a-pds.s3.amazonaws.com/'; NET = [0, 0]

def get(u, a=None, b=None, tries=5, tmo=60):
    for k in range(tries):
        try:
            d = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'gk2a-3d-clouds', **({'Range': f'bytes={a}-{b - 1}'} if a is not None else {})}), timeout=tmo).read(); NET[0] += 1; NET[1] += len(d); return d
        except Exception as e_:
            if k == tries - 1: raise
            time.sleep(25 if getattr(e_, 'code', 0) == 429 else 1.5 * (k + 1))      # 429 = asked too often: wait longer

class Remote(io.RawIOBase):            # just enough of a file for h5py to read the header and block index
    def __init__(s, u): s.u, s.p, s.c = u, 0, {}; s.size = int(urllib.request.urlopen(urllib.request.Request(u, method='HEAD'), timeout=40).headers['Content-Length'])
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.p
    def seek(s, o, w=0): s.p = o if w == 0 else s.p + o if w == 1 else s.size + o; return s.p
    def readinto(s, buf):
        n = min(len(buf), s.size - s.p); out = bytearray(); B = 1 << 18
        while len(out) < n:
            i, o = divmod(s.p + len(out), B)
            if i not in s.c: s.c[i] = get(s.u, i * B, min((i + 1) * B, s.size))
            out += s.c[i][o:o + n - len(out)]
        buf[:n] = out; s.p += n; return n

# ---------- map: Lambert conformal conic 30/60, 126E 38N, WGS84, km
A = 6378.137; f_ = 1 / 298.257223563; e = math.sqrt(2 * f_ - f_ * f_)
_m = lambda p: np.cos(p) / np.sqrt(1 - (e * np.sin(p)) ** 2); _t = lambda p: np.tan(np.pi / 4 - p / 2) / ((1 - e * np.sin(p)) / (1 + e * np.sin(p))) ** (e / 2)
p1, p2, p0, l0 = np.radians([30, 60, 38, 126]); n_ = np.log(_m(p1) / _m(p2)) / np.log(_t(p1) / _t(p2)); F_ = _m(p1) / (n_ * _t(p1) ** n_); r0 = A * F_ * _t(p0) ** n_
def ll2xy(lat, lon): r = A * F_ * _t(np.radians(lat)) ** n_; th = n_ * (np.radians(lon) - l0); return r * np.sin(th), r0 - r * np.cos(th)
def xy2ll(x, y):
    r = np.hypot(x, r0 - y); th = np.arctan2(x, r0 - y); q = (r / (A * F_)) ** (1 / n_); p = np.pi / 2 - 2 * np.arctan(q)
    for _ in range(5): p = np.pi / 2 - 2 * np.arctan(q * ((1 - e * np.sin(p)) / (1 + e * np.sin(p))) ** (e / 2))
    return np.degrees(p), np.degrees(l0 + th / n_)
def fdpix(lat, lon, km):               # full-disk column and row (0-based) for a pixel size of 0.5, 1 or 2 km
    k = 2 / km; la, dl = np.radians(lat), np.radians(lon - 128.2); c = np.arctan(.993305616 * np.tan(la)); rl = 6356.7523 / np.sqrt(1 - .00669438444 * np.cos(c) ** 2)
    a, b, z = 42164. - rl * np.cos(c) * np.cos(dl), -rl * np.cos(c) * np.sin(dl), rl * np.sin(c); rn = np.sqrt(a * a + b * b + z * z); cf = 20425338.90339320 * k * 2 ** -16; o = 2750 * k - .5 + OFF[km][0], 2750 * k - .5 + OFF[km][1]
    return (o[0] + np.degrees(np.arctan(-b / a)) * cf).astype('f4'), (o[1] + np.degrees(np.arcsin(-z / rn)) * cf).astype('f4')
OFF = {.5: (1., .75), 1: (.5, .375), 2: (.25, .19)}      # found by matching KMA's own Korea-area files
def sun(t, lat, lon):
    d = D.datetime.strptime(t, '%Y%m%d%H%M'); h = d.hour + d.minute / 60; g = 2 * np.pi / 365 * (d.timetuple().tm_yday - 1 + (h - 12) / 24)
    eq = 229.18 * (.000075 + .001868 * np.cos(g) - .032077 * np.sin(g) - .014615 * np.cos(2 * g) - .040849 * np.sin(2 * g)); dec = .006918 - .399912 * np.cos(g) + .070257 * np.sin(g) - .006758 * np.cos(2 * g) + .000907 * np.sin(2 * g) - .002697 * np.cos(3 * g) + .00148 * np.sin(3 * g)
    ha = np.radians((h * 60 + eq + 4 * lon) / 4 - 180); la = np.radians(lat); return (np.sin(la) * np.sin(dec) + np.cos(la) * np.cos(dec) * np.cos(ha)).astype('f4')

# ---------- satellite blocks
CH = {'vi006': (.5, 'fd005ge'), 'vi005': (1, 'fd010ge'), 'ir105': (2, 'fd020ge'), 'sw038': (2, 'fd020ge'), 'nr016': (2, 'fd020ge'), 'nr013': (2, 'fd020ge')}
def key(ch, t): return f'AMI/L1B/FD/{t[:6]}/{t[6:8]}/{t[8:10]}/gk2a_ami_le1b_{ch}_{CH[ch][1]}_{t}.nc'
def listed(ch, day_hour): 
    x = get(S3 + f'?list-type=2&prefix=AMI/L1B/FD/{day_hour[:6]}/{day_hour[6:8]}/{day_hour[8:10]}/gk2a_ami_le1b_{ch}_').decode(); return set(re.findall(r'_(\d{12})\.nc</Key>', x))
def latest(now=None):                 # newest time for which every channel has arrived
    now = now or D.datetime.now(D.timezone.utc)
    for back in range(0, 5):
        h = (now - D.timedelta(hours=back)).strftime('%Y%m%d%H'); s = set.intersection(*(listed(c, h) for c in ('vi006', 'vi005', 'ir105', 'sw038')))
        if s: return max(s)
    raise SystemExit('no recent GK2A data found')
def block(ch, t, cx, ry):             # counts resampled to a map grid whose full-disk columns and rows are cx, ry
    u = S3 + key(ch, t); h = h5py.File(Remote(u), 'r'); d = h['image_pixel_values']; n = d.chunks[0]; c0, c1, q0, q1 = int(cx.min()) - 2, int(cx.max()) + 3, int(ry.min()) - 2, int(ry.max()) + 3
    I = [(j, i) for j in range(q0 // n, q1 // n + 1) for i in range(c0 // n, c1 // n + 1)]; inf = {k: d.id.get_chunk_info_by_coord((k[0] * n, k[1] * n)) for k in I}; j0, i0 = I[0]; out = np.zeros(((I[-1][0] - j0 + 1) * n, (I[-1][1] - i0 + 1) * n), 'u2')
    def one(k): z = inf[k]; out[(k[0] - j0) * n:(k[0] - j0 + 1) * n, (k[1] - i0) * n:(k[1] - i0 + 1) * n] = np.frombuffer(zlib.decompress(get(u, z.byte_offset, z.byte_offset + z.size)), '<u2').reshape(n, n)
    with ThreadPoolExecutor(6) as ex: list(ex.map(one, I))
    cal = {k: float(h.attrs[k][0]) for k in ('DN_to_Radiance_Gain', 'DN_to_Radiance_Offset')}; c = h.attrs.get('Radiance_to_Albedo_c'); cal['c'] = float(c[0]) if c is not None else None; bits = int(d.attrs['number_of_valid_bits_per_pixel'][0]); bad = (out >> 14) > 1
    v = (out & ((1 << bits) - 1)).astype('f4'); v[bad] = np.nan
    if bad.any(): v = np.where(bad, np.nanmedian(v[::7, ::7]), v).astype('f4')
    return v, cal, i0 * n, j0 * n
def sample(ch, t, cx, ry, how=cv2.INTER_CUBIC, shrink=1):
    v, cal, i0, j0 = block(ch, t, cx, ry); L = v * cal['DN_to_Radiance_Gain'] + cal['DN_to_Radiance_Offset']
    if shrink > 1: L = cv2.resize(L, (L.shape[1] // shrink, L.shape[0] // shrink), interpolation=cv2.INTER_AREA); m = lambda q, o: (q - o + .5) / shrink - .5
    else: m = lambda q, o: q - o
    L = cv2.remap(L, m(cx, i0).astype('f4'), m(ry, j0).astype('f4'), how, borderMode=cv2.BORDER_REPLICATE)
    if cal['c']: return np.maximum(L * cal['c'], 0) * .967
    um, k = (10.4, (-.142866448475177, 1.00064069572049, -5.50443294960498e-07)) if ch == 'ir105' else (3.83, (-.447843939824124, 1.00065568090389, -6.33824089912448e-08)); nu = 1e4 / um; T = 1.4387752 * nu / np.log(1.191042e-5 * nu ** 3 / np.maximum(L, 1e-4) + 1); return (k[0] + k[1] * T + k[2] * T * T).astype('f4')

# ---------- a loop of the 2-minute scans of Korea: what changes from scan to scan is cloud
LAK = {'ir105': (2, 'la020ge'), 'vi005': (1, 'la010ge'), 'nr013': (2, 'la020ge')}; 
def scan(ch, t, cx, ry):              # one scan on the grid whose full-disk columns and rows are cx, ry; empty outside its area
    km, n = LAK[ch]; h = h5py.File(io.BytesIO(get(S3 + f'AMI/L1B/LA/{t[:6]}/{t[6:8]}/{t[8:10]}/gk2a_ami_le1b_{ch}_{n}_{t}.nc', tries=2)), 'r'); d = h['image_pixel_values']; v = d[:]; L = (v & ((1 << int(d.attrs['number_of_valid_bits_per_pixel'][0])) - 1)).astype('f4') * float(h.attrs['DN_to_Radiance_Gain'][0]) + float(h.attrs['DN_to_Radiance_Offset'][0]); L[(v >> 14) > 1] = np.nan
    if km < 2: L = cv2.resize(L, None, fx=km / 2, fy=km / 2, interpolation=cv2.INTER_AREA)
    f = km / 2; o = lambda k: float(h.attrs[k][0]) * f - .5 * f + .5 - 2750.5; q = cv2.remap(L, (cx + o('coff')).astype('f4'), (ry + o('loff')).astype('f4'), cv2.INTER_LINEAR, borderValue=np.nan)
    if ch != 'ir105': return np.maximum(q * float(h.attrs['Radiance_to_Albedo_c'][0]), 0) * .967
    nu = 1e4 / 10.4; return (1.4387752 * nu / np.log(1.191042e-5 * nu ** 3 / np.maximum(q, 1e-4) + 1)).astype('f4')
def swing(F):                         # how much each place changes against the still places around it
    ok = np.isfinite(F).all(0); M = np.where(ok, F, 0).mean(0); D_ = np.where(ok, F - M, 0); s = np.sqrt((D_ ** 2).mean(0))
    for _ in range(3): lv = np.percentile(s[ok], 10) + 1e-4; w = ok / (1 + (s / (2 * lv)) ** 2); H = np.stack([q - ncv(q, w.astype('f4'), 12) for q in D_.astype('f4')]); s = np.sqrt((H ** 2).mean(0))
    return cv2.medianBlur(np.where(ok, s, 0).astype('f4'), 5)
def loop(t, mu, raw=False):           # 0..1 on the Korea area at 2 km: surely moving cloud. Six scans over 20 minutes. Movement proves cloud, stillness proves nothing: a smooth fog sheet can be as still as the ground
    try:
        cx, ry = fdpix(OLA[CUT], OLO[CUT], 2); at = lambda m: (D.datetime.strptime(t, '%Y%m%d%H%M') + D.timedelta(minutes=m)).strftime('%Y%m%d%H%M'); lit = float((mu > .12).mean()) > .5; ch = 'vi005' if lit else 'ir105'
        def one(m):
            try: q = scan(ch, at(m), cx, ry); return q / np.maximum(sun(at(m), OLA[CUT], OLO[CUT]), .07) if lit else q
            except Exception: return None
        with ThreadPoolExecutor(4) as ex: F = [q for q in ex.map(one, (-12, -8, -4, 0, 4, 8)) if q is not None]
        if len(F) < 4: return None
        s = swing(np.stack(F))
        if raw: return s, lit
        return G(cv2.medianBlur((sst(*VMOVE, s) * (mu > .12) if lit else sst(*IMOVE, s)).astype('f4'), 5), .7)
    except Exception as e_: print('no loop:', str(e_)[:80]); return None
def streaks(t):                       # 0..1 on the Korea area: moves at 1.38 um. Bright dry mountains and noise stay where they are, cirrus does not
    try:
        cx, ry = fdpix(OLA[CUT], OLO[CUT], 2); at = lambda m: (D.datetime.strptime(t, '%Y%m%d%H%M') + D.timedelta(minutes=m)).strftime('%Y%m%d%H%M')
        def one(m):
            try: return scan('nr013', at(m), cx, ry) / np.maximum(sun(at(m), OLA[CUT], OLO[CUT]), .1)
            except Exception: return None
        with ThreadPoolExecutor(4) as ex: F = [q for q in ex.map(one, (-8, -4, 0, 4, 8)) if q is not None]
        return G(sst(.0008, .002, swing(np.stack(F))).astype('f4'), .7) if len(F) > 3 else None
    except Exception as e_: print('no streaks:', str(e_)[:80]); return None
VMOVE, IMOVE = (.006, .012), (.10, .22)      # change that counts as cloud: reflectance by day, kelvin at night. Against ceilometers at 10 times in Dec 2026: above .008 at 146 of 151 cloudy and 3 of 78 clear stations by day, above .15 at 225 of 242 and 11 of 63 at night

# ---------- KMA's own products, read back from their public pictures (every value class has its own colour)
NM, RD = 'https://nmsc.kma.go.kr/IMG/GK2A/AMI/L2/', 'https://radar.kma.go.kr/cgi-bin/'
HTC = {0x7f7f7f: (.0, .25), 0xbfbfbf: (.25, .5), 0x7f00bf: (.5, .6), 0x982bcf: (.6, .7), 0xb156df: (.7, .8), 0xcb81ef: (.8, .9), 0xe5acff: (.9, 1), 0xbf0000: (1, 2), 0xfcabab: (2, 3), 0xccaa00: (3, 4), 0xe5cd4d: (4, 5), 0xfff09a: (5, 6), 0x008000: (6, 7), 0x4bbf4b: (7, 8), 0x96fe96: (8, 9), 0x000390: (9, 11), 0x6567bc: (11, 13), 0xcbcce8: (13, 15)}
TYC = {0x00aaff: 1, 0x0000ff: 2, 0xaa00ff: 3, 0x00ff7f: 4, 0x00b544: 5, 0xffff00: 6, 0xff0000: 7, 0xff5500: 8, 0xff9600: 9}      # Ci Cs Dc Ac As Ns Cu Sc St
RNC = {0x00c8ff: .05, 0x009bf5: .22, 0x004af5: .71, 0x00ff00: 1.4, 0x00be00: 2.4, 0x008c00: 3.5, 0x005a00: 4.5, 0xffff00: 5.5, 0xffdc1f: 6.5, 0xf9cd00: 7.5, 0xe0b900: 8.5, 0xccaa00: 9.5, 0xff6600: 12.2, 0xff3200: 17.3, 0xd20000: 22.4, 0xb40000: 27.4, 0xe0a9ff: 34.6, 0xc969ff: 44.7, 0xb329ff: 54.8, 0x9300e4: 64.8, 0xb3b4de: 79.4, 0x4c4eb1: 99.5, 0x000390: 128., 0x333333: 160.}      # mm/h, middle of each class
def codes(u, table, clear, top=0, reach=6):      # class numbers from a picture: 0 = the clear colours, -1 = no data. Lines and letters take the nearest value
    d = get(u, tries=3, tmo=40); im = Image.open(io.BytesIO(d)).convert('RGBA'); a = np.asarray(im)[top:].astype('i4'); k = (a[..., 0] << 16) | (a[..., 1] << 8) | a[..., 2]; o = np.full(k.shape, -1, 'i4')
    for c in clear: o[k == c] = 0
    for n, c in enumerate(table): o[k == c] = n + 1
    return o, k, a[..., 3]
def fill(o, reach):
    bad = (o < 0).astype('u1')
    if not bad.any() or bad.all(): return o
    d, l = cv2.distanceTransformWithLabels(bad, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); lut = np.zeros(l.max() + 1, 'i4'); lut[l[bad == 0]] = o[bad == 0]; return np.where(d < reach, lut[l], -1)
def kma(t):                           # cloud top height class (from, to in km) and cloud type on the Korea area, 900 x 900 at 2 km; None when the pictures are missing
    for dm in (0, -2, 2, -4, 4):
        q = (D.datetime.strptime(t, '%Y%m%d%H%M') + D.timedelta(minutes=dm)).strftime('%Y%m%d%H%M'); p = f'{q[:6]}/{q[6:8]}/{q[8:10]}/gk2a_ami_le2_'
        try:
            out = []
            for u, tb in ((f'CTPS/KO/{p}ctps-cth_ko020lc_{q}.png', HTC), (f'CLA/KO/{p}cla-ct_ko020lc_{q}.png', TYC)): o = codes(NM + u, tb, (0xffffff,), 22)[0]; o[855:, 520:] = -1; o[868:, :145] = -1; out.append(fill(o, 6))
            h, c = out; v = np.array([(0, 0)] + list(HTC.values()), 'f4')[np.maximum(h, 0)]; ty = np.array([0] + list(TYC.values()))[np.maximum(c, 0)]
            if (h > 0).mean() < .002: return None
            return v[..., 0], v[..., 1], np.where((ty == 0) & (h > 0), 10, ty).astype('u1'), h < 0      # type 10 = cloud, but its type is not known (KMA gives types by day only); last = nothing known
        except Exception: continue
    return None
FOGC = {0xff0000: 0, 0xc00000: 1, 0xffc000: 2, 0xffff00: 3, 0x00b050: 4, 0x92d050: 5}      # cloud top this many degrees colder than the ground
def fogmap(t):                        # where the satellite sees fog or cloud close to the ground (0..1), KMA's Korea area at 2 km
    try: o, k, _ = codes(NM + f'FOG/KO/{t[:6]}/{t[6:8]}/{t[8:10]}/gk2a_ami_le2_fog_ko020lc_{t}.png', FOGC, (), 22)
    except Exception: return np.zeros((900, 900), 'f4')
    f = ((o > 0) & (o < 4)).astype('f4'); f[855:, 520:] = 0; f[868:, :145] = 0; line = (k & 255) > ((k >> 16) & 255) + 60; return ncv(f, (~line).astype('f4') + 1e-3, .8)
def radar(t, P):                      # rain intensity (mm/h) and share of snow: Korea at 1 km, East Asia at 4 km; None when there is no picture
    kst = D.datetime.strptime(t, '%Y%m%d%H%M') + D.timedelta(hours=9); kst -= D.timedelta(minutes=kst.minute % 5); R = None
    for back in (0, 5, 10):
        tm = (kst - D.timedelta(minutes=back)).strftime('%Y%m%d%H%M')
        try:
            o, k, _ = codes(RD + f'center/nph-rdr_cmp_img?tm={tm}&cmp=HSP&qcd=HSO&obs=ECHO&color=C4&aws=0&map=HB&grid=0&legend=0&itv=5&zoom_level=0&zoom_x=000000&zoom_y=000000&gov=KMA&title=0&xp=512&yp=512&lonlat=0&size=2304&zoom=0.5', RNC, (0xfafafa,))
            if o.shape != (2880, 2304): continue
            o[k == 0x8c8c8c] = 0; o = fill(o, 5); R = np.array([0] + list(RNC.values()), 'f4')[np.maximum(o, 0)]; break
        except Exception: continue
    if R is None: return None
    seen = cv2.connectedComponentsWithStats((R > 0).astype('u1'), connectivity=8); small = seen[2][:, 4] < 5; small[0] = False; R[small[seen[1]]] = 0      # single specks are not rain
    big = np.zeros((3600, 3720), 'f4'); big[1700 - 1113:1700 - 1113 + 2880, 1720 - 1200:1720 - 1200 + 2304] = R; Lg = np.log1p(big * 10); Lg = np.where(big > 0, G(Lg, .9) / np.maximum(G((big > 0).astype('f4'), .9), .3), 0); big = np.expm1(Lg) / 10
    inn = big[1700 - 472:1700 - 472 + 1152, 1720 - 500:1720 - 500 + 1280]; out = cv2.resize(big, (930, 900), interpolation=cv2.INTER_AREA)
    # rain or snow: the radar centre's own map where it has one, elsewhere the air temperature
    x, y = IX0 + (np.arange(320) + .5) * 4, IY1 - (np.arange(288) + .5) * 4; la, lo = xy2ll(*np.meshgrid(x, y)); sn = np.clip((1.9 - on(P['tw'], la, lo)) / 1.8, 0, 1); ox, oy = grid(OX0, OY1, 186, 180, 20.); la, lo = xy2ll(ox, oy); so = np.clip((1.9 - on(P['tw'], la, lo)) / 1.8, 0, 1)
    try:
        a1, o1 = xy2ll(IX0, IY1); a0, o0 = xy2ll(IX0 + 1280, IY1 - 1152); o, k, al = codes(RD + f'nph-rdr_sfc_pty2_img?&cmp=HSP&qcd=EXT&obs=RNSN&map=&xp=&yp=&lon=&lat=&zoom=1&tm={tm}&sizex=640&sizey=576&title=0&legend=0&trans=1&lonlat=0&center=0&topo=0&typ=0&wv=0&gc=&gc_itv=10&aws=0&wt=0&gov=KMA&x1=-10&y1=-10&x2=-10&y2=-10&lu_lon={o1:.6f}&lu_lat={a1:.6f}&rl_lon={o0:.6f}&rl_lat={a0:.6f}&alpha=', (0x3939e7, 0x009900, 0xdc12dc), ())
        w = ((o > 0) & (al > 200)).astype('f4'); w4 = G(cv2.resize(w, (320, 288), interpolation=cv2.INTER_AREA), 2) ; v4 = G(cv2.resize(w * np.choose(np.maximum(o, 0), (0, 0, .5, 1)).astype('f4'), (320, 288), interpolation=cv2.INTER_AREA), 2); m = np.clip(w4 * 12, 0, 1); sn = sn * (1 - m) + v4 / np.maximum(w4, 1e-3) * m
    except Exception: pass
    return inn, out, sn, so
BETA = lambda R, sn=0.: (1 - sn) * 2.24 * (.072 * np.maximum(R, 0) ** .88) ** .75 + sn * 10.36 * (np.maximum(R, 0) / 3.6) ** .7776      # light lost per km in rain and in snow, Stoelinga and Warner 1999; rain water after Marshall and Palmer, snow falling at 1 m/s

# ---------- small tools
G = lambda q, s: cv2.GaussianBlur(q.astype('f4'), (0, 0), s, borderType=cv2.BORDER_REPLICATE)
def ncv(v, w, s): return G(v * w, s) / (G(w, s) + 1e-6)
def dn(q, k): return cv2.resize(q.astype('f4'), (q.shape[1] // k, q.shape[0] // k), interpolation=cv2.INTER_AREA)
def up(q, shape): return cv2.resize(q.astype('f4'), shape[::-1], interpolation=cv2.INTER_LINEAR)
def sst(a, b, x): u = np.clip((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
def pct_win(h, w, levels, q, s):      # local percentile: the level that a share q of the weighted surroundings exceeds
    W0 = G(w, s) + 1e-6; prev = np.full(h.shape, levels[0], 'f4'); fp = np.ones(h.shape, 'f4')
    for a0, b0 in zip(levels[:-1], levels[1:]):
        fr = G(((h > b0) * w).astype('f4'), s) / W0; hit = fr >= q; prev = np.where(hit, b0, prev); cross = (~hit) & (fp >= q); prev = np.where(cross, a0 + (b0 - a0) * (fp - q) / np.maximum(fp - fr, 1e-4), prev); fp = np.where(hit, fr, -1)
    return prev.astype('f4'), W0
def Rtau(tau, m): x = .75 * .15 * tau; return (x + (.5 - .75 * m) * (1 - np.exp(-tau / m))) / (1 + x)      # two-stream reflectance of a cloud
TT = np.concatenate([[0], np.geomspace(.05, 120, 400)]); MU = np.linspace(.05, .95, 91); LUT = np.array([Rtau(TT, m) for m in MU])
def inv(R, m0):                       # and its inverse: reflectance to optical thickness
    mi = np.clip((m0 - MU[0]) / (MU[1] - MU[0]), 0, len(MU) - 1.001); k = mi.astype(int); out = np.zeros(R.shape, 'f4')
    for m in np.unique(k): s = k == m; w = mi[s] - m; r = R[s]; out[s] = (1 - w) * np.interp(r, LUT[m], TT) + w * np.interp(r, LUT[m + 1], TT)
    return out
FMU = lambda m: np.interp(m, [.05, .09, .13, .21, .34, .44, .5, .7, .95], [2.6, 2.4, 2.2, 1.4, 1.28, 1.15, 1.1, 1.05, 1.])      # tuned to KMA's own optical thickness, 22 Dec 2026
L105 = lambda T: 1.191042e-5 * (1e4 / 10.4) ** 3 / (np.exp(1.4387752 * (1e4 / 10.4) / T) - 1)
code = lambda tau: np.log1p(2 * tau) / np.log1p(180.)

# ---------- weather around the clouds: temperature with height, airport cloud base and visibility
GLA, GLO = np.arange(20, 53, 4.), np.arange(106, 152, 5.); ZG = np.arange(.25, 17.01, .25); PL = [1000, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 200, 150, 100]
def profile(t):
    la, lo = np.meshgrid(GLA, GLO, indexing='ij'); h = D.datetime.strptime(t, '%Y%m%d%H%M') + D.timedelta(minutes=30); h = h.strftime('%Y-%m-%dT%H:00'); v = ['temperature_2m', 'dew_point_2m', 'visibility', 'pressure_msl'] + [f'temperature_{p}hPa' for p in PL]
    a = json.loads(get('https://api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode({'latitude': ','.join('%g' % q for q in la.ravel()), 'longitude': ','.join('%g' % q for q in lo.ravel()), 'hourly': ','.join(v), 'start_hour': h, 'end_hour': h, 'cell_selection': 'nearest'}, safe=',:')))
    q = lambda k: np.array([(b['hourly'][k][0] if b['hourly'][k][0] is not None else np.nan) for b in a], 'f8').reshape(la.shape); T = np.stack([q(f'temperature_{p}hPa') for p in PL], -1) + 273.15; z = np.zeros_like(T); z[..., 0] = 29.27 * T[..., 0] * np.log(q('pressure_msl') / 1000) / 1000
    for i in range(1, len(PL)): z[..., i] = z[..., i - 1] + 29.27 * (T[..., i] + T[..., i - 1]) / 2 * np.log(PL[i - 1] / PL[i]) / 1000
    t2, d2 = q('temperature_2m'), q('dew_point_2m')
    return {'tw': (t2 - (t2 - d2) / 3).astype('f4'), 'T': np.stack([[np.interp(ZG, z[j, i], T[j, i]) for i in range(la.shape[1])] for j in range(la.shape[0])]).astype('f4'), 't2': (t2 + 273.15).astype('f4'), 'lcl': np.clip(.125 * (q('temperature_2m') - q('dew_point_2m')), .25, 2.4).astype('f4'), 'vis': np.nan_to_num(q('visibility'), nan=24000.).astype('f4') / 1000, 'rh': RHUM(t2, d2).astype('f4')}
RHUM = lambda t, d: np.clip(100 * np.exp(17.625 * d / (243.04 + d) - 17.625 * t / (243.04 + t)), 1, 100)      # relative humidity from temperature and dew point
def on(g, lat, lon): return cv2.remap(g.astype('f4'), ((lon - GLO[0]) / (GLO[1] - GLO[0])).astype('f4'), ((lat - GLA[0]) / (GLA[1] - GLA[0])).astype('f4'), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
def metar(t):
    d = D.datetime.strptime(t, '%Y%m%d%H%M') + D.timedelta(minutes=12); a = json.loads(get('https://aviationweather.gov/api/data/metar?bbox=24,112,48,146&format=json&hours=2&date=' + d.strftime('%Y-%m-%dT%H:%M:00Z')) or b'[]'); S = {}
    for q in sorted(a, key=lambda q: q['reportTime']): S[q['icaoId']] = q
    out = []
    for q in S.values():
        x, y = ll2xy(q['lat'], q['lon']); el = float(q.get('elev') or 0) / 1000; b = sorted(c['base'] * .3048e-3 + el for c in (q.get('clouds') or []) if c.get('base')); v = q.get('visib'); v = 99. if isinstance(v, str) else (float(v) * 1.609 if v is not None else np.nan)
        t_, d_ = q.get('temp'), q.get('dewp'); out.append((q['icaoId'], float(x), float(y), next((c for c in b if c < 3.2), np.nan), next((c for c in b if 3.2 <= c < 8), np.nan), v, el, float(RHUM(t_, d_)) if t_ is not None and d_ is not None else np.nan))
    return out

KEY = ['']                            # KMA API Hub key of the person who runs this. It comes from a private file (--key) and is never printed or saved
CAP = 100_000_000                     # KMA API Hub: at most 0.1 GB a day (Korean day) for this page; the total so far is kept in the page's list as q
OUT = [0]                             # 1 once KMA has refused (403): no more calls in this run
HUB = {'d': '', 'c': 0, 'b': 0}       # day, calls, bytes
kday = lambda: (D.datetime.now(D.timezone.utc) + D.timedelta(hours=9)).strftime('%Y%m%d')
def room():                           # may one more call be made today? The largest answer is about 0.5 MB
    if HUB['d'] != kday(): HUB.update(d=kday(), c=0, b=0)
    return HUB['b'] + 1_000_000 <= CAP
def api(q, need=1):                   # an answer of the KMA API Hub, line by line; nothing without a key or an answer
    if not KEY[0] or OUT[0]: return []
    t0 = time.time()
    for _ in range(6):
        if time.time() - t0 > 60: break
        if not room(): print('daily KMA limit reached'); return []
        HUB['c'] += 1
        try:
            d = get(f'https://apihub.kma.go.kr/api/typ01/{q}&authKey={KEY[0]}', tries=1, tmo=25); HUB['b'] += len(d); d = d.decode('cp949', 'ignore').splitlines()
            if len(d) > need: return d
        except Exception as e_:       # the error text could hold the address, so it is not shown
            if getattr(e_, 'code', 0) == 403: OUT[0] = 1; print('KMA refuses more data today: the account\'s own daily limit'); return []
        time.sleep(2)
    print('no answer from KMA for', q.split('?')[0].split('/')[-1]); return []
kst = lambda t, m=0: (D.datetime.strptime(t, '%Y%m%d%H%M') + D.timedelta(hours=9, minutes=m)).strftime('%Y%m%d%H%M')
def rows(d, sep=None):                # lines that begin with a time or a station number, as numbers
    for l in d:
        q = l.split(sep)
        if len(q) > 4 and q[0].strip().isdigit():
            try: yield [float(v) for v in q]
            except ValueError: yield q
STN = {}                              # KMA's list of its ASOS and AWS stations: place on the map and height above sea level, km
def stations(t):
    if not STN:
        for q in rows(api(f'url/stn_inf.php?inf=AWS&stn=&tm={kst(t)}&help=0', 300)): x, y = ll2xy(float(q[2]), float(q[1])); STN[int(float(q[0]))] = (float(x), float(y), float(q[4]) / 1000)
    return STN
def place(n, lo, la, S):              # a station's place and height; one that is not in the list stands on our own terrain
    if n in STN: return STN[n]
    x, y = map(float, ll2xy(la, lo)); return x, y, height(S, x, y)
def height(S, x, y): j, i = int((OY1 - y) // OD), int((x - OX0) // OD); return float(S['oh'][j, i]) if 0 <= j < ONY and 0 <= i < ONX else 0.
def asos(t, S):                       # ceilometers of about 97 ASOS stations over 25 minutes: [x, y, low cloud base above sea level in km, share of that time with low cloud, station height]
    Q = {}; out = []
    for q in rows(api(f'cgi-bin/url/nph-aws2_min_cloud?tm1={kst(t, -15)}&tm2={kst(t, 10)}&stn=0&disp=0&help=0', 100), ','):
        if len(q) > 7: Q.setdefault(int(q[1]), [float(q[2]), float(q[3]), []])[2].append(float(q[4]))
    for n, (lo, la, h) in Q.items():
        x, y, el = place(n, lo, la, S); h = np.array(h); z = h / 1000 + el; w = (h >= 0) & (z < 2.8)
        if len(h) < 5 or (w.all() and h.std() == 0): continue      # the same number for 25 minutes: a sensor that stands still
        fl = float(w.mean()); out.append((x, y, float(np.percentile(z[w], 30)) if fl >= .12 else np.nan, fl if fl >= .12 else 0., el))
    return out
def sight(t, S):                      # visibility sensors of about 274 ASOS and AWS stations, middle value of 7 minutes: [x, y, height, km]
    Q = {}
    for q in rows(api(f'cgi-bin/url/nph-aws2_min_vis?tm1={kst(t, -3)}&tm2={kst(t, 3)}&stn=0&disp=0&help=0', 200), ','):
        if len(q) > 7 and float(q[5]) >= 0: Q.setdefault(int(q[1]), [float(q[2]), float(q[3]), []])[2].append(float(q[5]) / 1000)
    return [(*place(n, lo, la, S), float(np.median(v))) for n, (lo, la, v) in Q.items()]
AIR = []                              # air temperature there: [x, y, height, K]
def damp(t):                          # humidity at more than 700 AWS stations: [x, y, height, %]
    R = list(rows(api(f'cgi-bin/url/nph-aws2_min?tm2={kst(t)}&stn=0&disp=0&help=0', 300)) if STN else []); AIR[:] = [(*STN[int(q[1])], q[8] + 273.15) for q in R if len(q) > 17 and int(q[1]) in STN and -45 < q[8] < 45]
    return [(*STN[int(q[1])], q[14]) for q in R if len(q) > 17 and int(q[1]) in STN and q[14] > 3]
VVC = {90: .04, 91: .05, 92: .2, 93: .5, 94: 1., 95: 2., 96: 4., 97: 10., 98: 20., 99: 50.}; CHC = [.025, .075, .15, .25, .45, .8, 1.25, 1.75, 2.25]      # WMO codes 4377 and 1600
def synop(t, S):                      # three-hourly reports of the neighbours and of ships: [x, y, height, visibility km, low cloud base above sea level km, humidity %, hours from the image]
    d = D.datetime.strptime(t, '%Y%m%d%H%M'); out = []; h0 = d.replace(minute=0) - D.timedelta(hours=d.hour % 3); C = sorted((h0, h0 + D.timedelta(hours=3)), key=lambda h: abs(h - d)); C = [h for h in C if h <= D.datetime.now(D.timezone.utc).replace(tzinfo=None) - D.timedelta(minutes=20)]
    for h in C:
        R = [l.split() for l in api(f'url/gts_cht_syn.php?tm={h:%Y%m%d%H}00&lon1=108&lon2=150&lat1=21&lat2=52&help=0', 100)]; R = [q for q in R if len(q) > 20 and q[0] in ('S', 'H', 'B')]
        if sum(q[0] == 'S' for q in R) < 300: continue      # this hour has not come in yet
        for q in R:
            v, ch, ta, td = int(q[10]), int(q[15]), int(q[8]), int(q[9]); x, y = map(float, ll2xy(int(q[4]) / 100, int(q[3]) / 100))
            if OX0 < x < OX1 and OY0 < y < OY1: z = height(S, x, y); out.append((x, y, z, VVC.get(v, v / 10 if 0 < v <= 50 else v - 50 if 55 < v < 90 else np.nan), z + CHC[ch] if 0 <= ch < 9 else np.nan, float(RHUM(ta / 10 - 273.15, td / 10 - 273.15)) if min(ta, td) > 1900 else np.nan, abs((h - d).total_seconds()) / 3600))
        return out
    return out
def between(P, v, noise, A, k0, ks, p, Q, B, err=True):      # best estimate at the places Q (x, y, height) from readings v at P, and how far a reading there may be from it
    # v follows A @ k (k near k0, give or take ks) plus a part that is alike nearby: spread s and reach L (km) and Z (km of height), once broad and once local: p = s1 L1 Z1 s2 L2 Z2
    def alike(a, b): d = np.hypot(a[:, None, 0] - b[None, :, 0], a[:, None, 1] - b[None, :, 1]); z = np.abs(a[:, None, 2] - b[None, :, 2]); return p[0] ** 2 * np.exp(-d / p[1] - z / p[2]) + p[3] ** 2 * np.exp(-d / p[4] - z / p[5])
    P, A, Q, B, k0, ks = (np.asarray(q, 'f4') for q in (P, A, Q, B, k0, ks)); C = np.linalg.inv(alike(P, P).astype('f8') + np.diag(np.asarray(noise, 'f8') ** 2) + (A * ks ** 2) @ A.T).astype('f4'); a = C @ (np.asarray(v, 'f4') - A @ k0); m, e = [], []; q2 = a * a / np.diag(C)      # q2: each reading against the estimate from all others, as a multiple of the usual miss, squared
    for i in range(0, len(Q), 30000):
        U, b = Q[i:i + 30000], B[i:i + 30000]; c = alike(U, P) + (b * ks ** 2) @ A.T; m.append(b @ k0 + c @ a)
        if err: w = np.exp(-((U[:, None, 0] - P[None, :, 0]) ** 2 + (U[:, None, 1] - P[None, :, 1]) ** 2) / (2 * 45. ** 2)); e.append(np.sqrt(np.maximum(p[0] ** 2 + p[3] ** 2 + ((b * ks) ** 2).sum(1) - ((c @ C) * c).sum(1) + np.median(noise) ** 2, 0) * (w @ q2 + 2 * q2.mean()) / (w.sum(1) + 2)))      # wider where the readings around disagree, as in patchy fog
        else: e.append(b[:, 0] * 0)
    return np.concatenate(m), np.concatenate(e)

# ---------- the two map areas: East Asia at 2 km, Korea at 0.5 km (its 2 km grid is a cut-out of the big one)
OX0, OX1, OY0, OY1, OD = -1720, 2000, -1900, 1700, 2.; ONX, ONY = 1860, 1800; IX0, IY1, INX, INY, ID = -500, 472, 2560, 2304, .5
def grid(x0, y1, nx, ny, d): x = x0 + (np.arange(nx) + .5) * d; y = y1 - (np.arange(ny) + .5) * d; return np.meshgrid(x, y)
OXX, OYY = grid(OX0, OY1, ONX, ONY, OD); OLA, OLO = xy2ll(OXX, OYY); CUT = np.s_[int((OY1 - IY1) / OD):int((OY1 - IY1) / OD) + INY // 4, int((IX0 - OX0) / OD):int((IX0 - OX0) / OD) + INX // 4]
def view(lat, lon):                   # satellite angle: shift of a cloud per km of height, cosine of the zenith angle
    la, dl = np.radians(lat), np.radians(128.2 - lon); cg = np.cos(la) * np.cos(dl); vz = np.arctan(np.sin(np.arccos(cg)) / (cg - 6378.137 / 42164.)); az = np.arctan2(np.sin(dl), -np.sin(la) * np.cos(dl)) - n_ * (np.radians(lon) - l0); return (-np.tan(vz) * np.sin(az)).astype('f4'), (-np.tan(vz) * np.cos(az)).astype('f4'), np.cos(vz).astype('f4')
OSX, OSY, OCV = view(OLA, OLO)
def unshift(q, H, sx, sy, d):         # put clouds back from where the satellite sees them to where they are
    j, i = np.meshgrid(np.arange(q.shape[0], dtype='f4'), np.arange(q.shape[1], dtype='f4'), indexing='ij'); return cv2.remap(q.astype('f4'), (i + H * sx / d).astype('f4'), (j - H * sy / d).astype('f4'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
def static(d):
    z = zipfile.ZipFile(d); im = lambda n: np.asarray(Image.open(io.BytesIO(z.read(n))).convert('RGB'), 'f4'); hgt = lambda c: np.where(c < 7, 0, 2.75 * (np.maximum(c - 14, 0) / 241) ** 2); S = {}
    g = cv2.resize(im('o_ground.webp'), (ONX, ONY), interpolation=cv2.INTER_LINEAR); S['oalb'] = ((g[..., 1] / 255) ** (1 / .86)) ** 1.9; c = im('o_terrain.webp')[..., 0]; S['oh'] = cv2.resize(hgt(c).astype('f4'), (ONX, ONY)); S['osea'] = cv2.resize((c < 7).astype('f4'), (ONX, ONY)) > .5
    c = im('terrain.webp')[..., 0]; S['ih'] = hgt(c).astype('f4'); S['isea'] = c < 7; S['ired'] = 255 * (im('ground.webp')[..., 0] / 255) ** (1 / .86)
    c = im('clear.webp')[..., 0]; S['bn'], S['bd'], S['en'] = (up(q, (ONY, ONX)) for q in (c[:900] * .3 + 230, c[900:1800] * .3 + 230, c[1800:] / 40 - 4)); return S      # usual clear-sky infrared temperature by night and day, and night IR105 minus SW038

KO = np.s_[400:1300, 410:1310]        # KMA's Korea area on the East Asia grid
KG = *grid(IX0, IY1, 320, 288, 4.), (288, 320); WG = *grid(OX0, OY1, 186, 180, 20.), (180, 186); INS = np.s_[307:595, 305:625]      # Korea at 4 km, East Asia at 20 km; where the first lies on East Asia at 4 km
# how alike readings are: spread, reach (km) and reach in height (km) of a broad and of a local part. Fitted by hiding stations, December 2026
P_H, P_V, P_B = (.09, 45., .35, .10, 14., .25), (.28, 90., 1.4, .23, 17., .19), (.27, 70., 2., .15, 28., .5)
GROW = lambda r: -np.log(1.03 - np.clip(r, 5, 100) / 100)      # haze thickens as the air gets damp
def pick(q, x, y, d, x0=OX0, y0=OY1): return q[np.clip(((y0 - np.asarray(y)) // d).astype(int), 0, q.shape[0] - 1), np.clip(((np.asarray(x) - x0) // d).astype(int), 0, q.shape[1] - 1)]
def close(m, P, r, G_, s, w0=.15):    # right at a station its own reading counts
    x, y, sh = G_; n, w = np.zeros(sh, 'f4'), np.full(sh, w0, 'f4')
    for (a, b, *_), q in zip(P, r): g = np.exp(-((x - a) ** 2 + (y - b) ** 2) / (2 * s * s)); n += g * q; w += g
    return m + n / w, 1 - w0 / w
def nearby(t, S, P, M, RR, only=None):      # humidity and visibility everywhere near the ground, with the expected error of the visibility. only = places [x, y, height] for a test
    Y = synop(t, S); V0 = sight(t, S); low = lambda h, k, n: G(cv2.erode(h, np.ones((k, k), 'u1')), n); z0 = dn(low(dn(S['ih'], 2), 5, 2), 4); zw = dn(low(S['oh'], 5, 3), 10); g2 = [(KG, z0), (WG, zw)]      # valley floors: that is where people, stations and fog are
    Q = np.concatenate([np.c_[g[0].ravel(), g[1].ravel(), z.ravel()] for g, z in g2]); n = z0.size; ok = lambda v: v is not None and v == v
    H = np.array([(*q[:3], q[3], .05) for q in damp(t)] + [(q[1], q[2], q[6], q[7], .06) for q in M if ok(q[7])] + [(*y[:3], y[5], .07 + .02 * y[6]) for y in Y if ok(y[5])], 'f8'); om = lambda q: np.concatenate([on(P['rh'], *(v[None].astype('f4') for v in xy2ll(q[i:i + 20000, 0], q[i:i + 20000, 1])))[0] for i in range(0, len(q), 20000)])
    rh = lambda q: np.clip(om(q) + 100 * between(H[:, :3], (H[:, 3] - om(H)) / 100, H[:, 4], np.c_[np.ones(len(H)), H[:, 2]], [0, 0], [.1, .3], P_H, q, np.c_[np.ones(len(q)), q[:, 2]], False)[0], 5, 100) if len(H) > 5 else om(q)
    fg = np.zeros((ONY, ONX), 'f4'); q = np.minimum(np.arange(900), 899 - np.arange(900)); fg[KO] = fogmap(t) * np.clip(np.minimum.outer(q, q) / 30, 0, 1); fq = np.r_[dn(fg, 2)[INS].ravel(), dn(fg, 10).ravel()]; f4 = G(fg, 1)
    if only is not None: Q = np.asarray(only, 'f8'); fq = pick(f4, Q[:, 0], Q[:, 1], OD)
    rq = rh(Q)
    W = [(*q[:3], q[3], .38) for q in V0]; far = lambda x, y, d: all(abs(q[0] - x) > d or abs(q[1] - y) > d for q in V0)
    for q in M:                       # airports stop at 10 km: beyond, the forecast model's value counts a little
        if ok(q[5]): m = float(on(P['vis'], *(np.array([[v]], 'f4') for v in xy2ll(q[1], q[2])))[0, 0]); W.append((q[1], q[2], q[6], q[5], .45) if q[5] < 9.8 else (q[1], q[2], q[6], clearair(m, q[7]), 1. - .4 * (q[7] < 55)))
    W = np.array(W + [(*y[:3], y[3], .5 + .1 * y[6]) for y in Y if ok(y[3]) and far(y[0], y[1], 5)], 'f8').reshape(-1, 5)
    if not len(W): W = np.array([(0, 0, 0, 20, 2.)])
    b = 3.912 / np.clip(W[:, 3], .05, 80); rn = BETA(pick(RR[1], W[:, 0], W[:, 1], 4), pick(RR[3], W[:, 0], W[:, 1], 20)) if RR else b * 0; W[:, 4] += .5 * sst(.3, .9, rn / b); rw = rh(W); v = np.log(np.maximum(b - rn, .052))      # the page draws the rain from the radar, so its share is taken out here
    q = ~((W[:, 3] < 1) & (rw < 70) & (rn < .05)); W, v, rw = W[q], v[q], rw[q]      # fog in dry air: a dirty or blocked sensor
    look_ = lambda r, f: np.c_[np.ones(len(r)), GROW(r), f * sst(90, 98, r)]; m, e = between(W[:, :3], v, W[:, 4], look_(rw, pick(f4, W[:, 0], W[:, 1], OD)), [-2.35, .8, 1.6], [1.2, .25, .8], P_V, Q, look_(rq, fq)); out = {}
    if only is not None: return m, e
    for (g, z), k, i in zip(g2, 'kw', (np.s_[:n], np.s_[n:])):
        q = m[i].reshape(g[2]); s = W[:, 4] < .5; d, x0, y0 = (4, IX0, IY1) if k == 'k' else (20, OX0, OY1); inn = s & (W[:, 0] > g[0].min()) & (W[:, 0] < g[0].max()) & (W[:, 1] > g[1].min()) & (W[:, 1] < g[1].max()); q, c = close(q, W[inn], (v - pick(q, W[:, 0], W[:, 1], d, x0, y0))[inn], g, 3.5 if k == 'k' else 9); out[k] = (np.clip(q, -2.95, 4.4), z, np.minimum(e[i].reshape(g[2]), 2.) * (1 - .6 * c))
    r4 = up(rq[n:].reshape(WG[2]), (900, 930)); e_ = np.minimum(np.arange(288), 287 - np.arange(288)), np.minimum(np.arange(320), 319 - np.arange(320)); w = np.clip(np.minimum.outer(*e_) / 8, 0, 1); r4[INS] = r4[INS] * (1 - w) + rq[:n].reshape(KG[2]) * w
    return dict(rh=r4, Y=Y, n=[len(V0), len(H), len(Y)], at=[q[:2] for q in V0], **out)
def lowbase(B, z, gx, gy, N, C, M):   # low cloud base: the first guess from satellite and air, corrected to ceilometers, airports and synoptic reports. Also how near a ceilometer is (0..1), and the expected error
    ob = [(x, y, el, b, .2 / math.sqrt(min(max(w, .3), 1))) for x, y, b, w, el in C if w > 0]; far = lambda x, y: all(abs(q[0] - x) > 5 or abs(q[1] - y) > 5 for q in C); ob += [(q[1], q[2], q[6], q[3] + .24, .5) for q in M if q[3] == q[3] and q[3] < 2.8 and far(q[1], q[2])] + [(*y[:3], y[4], .8 + .1 * y[6]) for y in N['Y'] if y[4] == y[4] and y[4] < 2.8 and far(y[0], y[1])]
    if not ob: return B, np.zeros_like(B), np.full_like(B, .45)      # airports name their lowest wisp of cloud: 0.24 km below what a ceilometer sees most of the time
    ob = np.array(ob); d, x0, y0 = gx[0, 1] - gx[0, 0], gx[0, 0] - (gx[0, 1] - gx[0, 0]) / 2, gy[0, 0] + (gx[0, 1] - gx[0, 0]) / 2; lcl = lambda r: .021 * (100 - r); feat = lambda r, z_, b: np.c_[np.ones(len(z_)), lcl(r), z_, b - z_]; rg = cv2.resize(N['rh'], None, fx=4 / d, fy=4 / d, interpolation=cv2.INTER_LINEAR) if d != 4 else N['rh']; rg = rg if rg.shape == B.shape else rg[int((OY1 - y0) / d):, int((x0 - OX0) / d):][:B.shape[0], :B.shape[1]]
    m, e = between(ob[:, :3], ob[:, 3] - ob[:, 2], ob[:, 4], feat(pick(N['rh'], ob[:, 0], ob[:, 1], 4), ob[:, 2], pick(B, ob[:, 0], ob[:, 1], d, x0, y0)), [.25, .36, -.56, .79], [.6, .4, .4, .4], P_B, np.c_[gx.ravel(), gy.ravel(), z.ravel()], feat(rg.ravel(), z.ravel(), B.ravel())); Bn = m.reshape(B.shape) + z; s = ob[:, 4] < .45; inn = s & (ob[:, 0] > gx.min()) & (ob[:, 0] < gx.max()) & (ob[:, 1] > gy.min()) & (ob[:, 1] < gy.max())
    Bn, c = close(Bn, ob[inn], (ob[:, 3] - pick(Bn, ob[:, 0], ob[:, 1], d, x0, y0))[inn], (gx, gy, B.shape), 5.); den = np.zeros_like(B)
    for x, y, b, w, el in C: den += w * np.exp(-((gx - x) ** 2 + (gy - y) ** 2) / (2 * 13 ** 2))
    ca = den / (den + .25); return np.clip(Bn, z + .06 - .04 * ca, np.maximum(3., z + .4)).astype('f4'), ca.astype('f4'), (e.reshape(B.shape) * (1 - .6 * c)).astype('f4')
def wide(K):                          # KMA's products on the East Asia grid: weight (fades out at the edge of the Korea area), height class from and to, type
    w = np.zeros((ONY, ONX), 'f4'); a, b = w.copy(), w.copy(); ty = np.zeros(w.shape, 'u1')
    if K: q = np.minimum(np.arange(900), 899 - np.arange(900)); w[KO] = np.clip(np.minimum.outer(q, q) / 30, 0, 1) * ~K[3]; a[KO], b[KO], ty[KO] = K[:3]
    return w, a, b, ty
# how KMA's cloud types look: lumps in a low deck, cells and fibres in an upper deck, its depth in km, and whether it is one deep cloud down to the low deck
LOOK = {k: np.array(v, 'f4') for k, v in dict(L=[.5, .5, .5, .9, .5, .5, .3, 1., .6, .12, .5], C=[.5, 0, .1, .9, 1., .08, .4, .6, .5, .3, 0], A=[.3, 1., .6, .2, .1, .25, 0, 0, 0, 0, 0], Z=[1., 1.1, 1.5, 2., .55, 1.6, 2., .6, .6, .6, 1.], D=[0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0]).items()}
def look(ty, w, z, tau):              # the same for every pixel; height and thickness decide where the type is not known
    k = w * ((ty > 0) & (ty < 10)); a = .9 * sst(6., 8.5, z); q = {n: v[ty] * k for n, v in LOOK.items()}; q['L'] += .5 * (1 - k); q['A'] += a * (1 - k); q['C'] += .3 * (1 - a) * (1 - k); q['Z'] += np.clip(.5 + .12 * tau, .5, 2) * (1 - k); return q
flat = lambda m: .35 + .65 * sst(.22, .28, m)      # with a low sun the types are unsure and a veil looks even: fewer cells
def heaped(z, c, unk):                # 0..1: the coldest heads of a low deck (cold air over a warm sea) are not a cloud layer of their own: little higher than the deck around them, which covers most of the surroundings (photo of 26 Dec 2026: clear sky above the deck over the Yellow Sea)
    l = c * (z < 3.4) * (z > .8); h = c * (z >= 3.4); sl, sh = G(l, 10), G(h, 10); m = ncv(z * l, l, 10); return np.where(unk, sst(.45, .65, sl / (sl + sh + .02)) * sst(.15, .3, sl) * (1 - sst(4.6, 5.2, z)) * (1 - sst(2.4, 3., z - m)), 0).astype('f4')
def clearair(m, rh): return float(np.clip(max(m, 45 - 30 * sst(45, 75, rh) + 20 * (1 - sst(38, 55, rh))) if rh == rh else m, 10, 65))      # km, where an airport only says "10 km or more": far in dry air. 27 Dec 2026: 43 % and hills 13 to 23 km away as clear in photos as 50 to 85 km of visibility
def tops(z, w, lv, q, s1, s2, s3):    # height field of a deck: a local percentile, fine where there is enough cloud, smoother where there is little. Also how sure it is
    p, w0 = pct_win(np.where(w > .02, z / np.maximum(w, .02), 0), w + 1e-5, lv, q, s1); k = np.minimum(w0, .3); a, b = ncv(p, k, s2), ncv(p, k, s3); m = np.clip(G(k, s2) * 12 - .2, 0, 1); return a * m + b * (1 - m), np.clip(G(k, s3) * 12, 0, 1)
def veil(t, cx, ry, mu, v, tv, ty, wk, SK=None):  # optical thickness of thin high cloud from the 1.38 um channel, where water vapour hides the ground and low cloud: a veil over a whole region cannot be mistaken for the ground
    try: r = sample('nr013', t, cx, ry) / np.maximum(mu, .1)
    except Exception as e_: print('no 1.38 um image:', str(e_)[:80]); return np.zeros_like(mu)
    low = (ty > 6) & (ty < 10) & (wk > .5) & (v > .3) & (mu > .15); k = float(np.clip(np.median(r[low] / v[low]), .02, .2)) if low.sum() > 3000 else .06      # how much of a bright low cloud shines through today's air
    q = np.maximum(r - .012 - 1.4 * k * np.maximum(v - .3, 0), 0) * np.where(low, .5, 1) * np.where((ty == 0) & (wk > .5), sst(.01, .03, r), 1)
    if SK is not None:                # faint streaks that move, above the local background: seen from Yadang station on 25 Dec 2026 as clear cirrus-like bands at 0.03, and lost below the fixed limit before
        m = np.zeros_like(r); m[CUT] = SK; bg, _ = pct_win(np.clip(r, 0, .03), np.ones_like(r), np.arange(0, .0301, .0015), .70, 14); q = np.maximum(q, np.maximum(r - np.clip(bg, .002, .012) - .0025 - 1.2 * k * np.maximum(v - .22, 0), 0) * m)
    ty[(q > .085) & ((ty == 4) | (ty == 5)) & (mu > .15) & (q > .22 * v)] = 2      # so bright at 1.38 um means above most of the water vapour: a high veil, not the middle cloud that KMA's type says
    return (np.minimum(36 * q * mu * OCV, 12) * sst(.10, .17, mu)).astype('f4')      # 36 = 4 / .11: single scattering by ice crystals; agrees with KMA's own optical thickness of thin cirrus on six days in Dec 2026
def warm(P, dem):                     # air temperature near the ground on the East Asia grid, and how far it can be trusted (1 = AWS stations close by)
    x, y = OXX[::4, ::4] + 3, OYY[::4, ::4] - 3; num, den = np.zeros(x.shape, 'f4'), np.zeros(x.shape, 'f4')
    for a, b, z, q in AIR: w = np.exp(-((x - a) ** 2 + (y - b) ** 2) / (2 * 18 ** 2)); num += w * (q + 6.5 * z); den += w
    c = den / (den + .3); m = on(P['t2'], OLA, OLO); return us4(num / np.maximum(den, 1e-6)) * us4(c) + m * (1 - us4(c)) - 6.5 * dem * us4(c), us4(c)
us4 = lambda q: up(q, (ONY, ONX))
def thick(R, m):                      # optical thickness from brightness. With a low sun thick cloud looks darker than theory (its sides throw shadows), a thin even veil does not
    f = FMU(m); k = np.maximum(sst(6, 16, inv(np.clip(R, 0, .955), m)), sst(.22, .28, m)); return np.minimum(inv(np.clip(R * (1 + (f - 1) * k), 0, .955), m), 90)
def dawn(tau, R, m, cv, tir, hi, B, wet=0):      # with a low sun, thickness of a veil: the mean (of the logarithms) of what single scattering makes of its brightness and of what the infrared says. Edges that face the sun shine far too bright, so no more than about 4. Radar rain and very cold tops keep the usual way (KMA's type is unsure here: it took such an edge for rain cloud). Tested on photos of 25 Dec 2026, sun 11 degrees high
    w = (1 - sst(.22, .28, m)) * hi * sst(232, 242, B) * (1 - np.clip(wet, 0, 1)); a = np.maximum(36 * R * m * cv, .3); return np.exp(np.log(np.maximum(tau, .03)) * (1 - w) + .5 * np.log(a * np.clip(tir, .1, 3.5)) * w) * (tau + w > .02)
def icetop(P, ci, B, Bc, clear, cv):  # height of a thin ice cloud, km: how much colder it makes the infrared for its thickness gives its temperature. Averaged over about 20 km, and the ground next to it serves as its background
    w = G(clear.astype('f4'), 6); Bl = np.where(w > .05, G(np.where(clear, B, 0), 6) / np.maximum(w, .05), Bc); L0 = L105(Bl); e = 1 - np.exp(-np.minimum(ci, 3) / (2 * cv)); g = ((ci > .1) & (ci < 2.5)).astype('f4'); num, den = G(g * e * (L0 - L105(B)), 6), G(g * e * e, 6)
    Lc = np.maximum(L0 - num / np.maximum(den, 1e-5), L105(np.float32(205))); nu = 1e4 / 10.4; Tc = 1.4387752 * nu / np.log(1.191042e-5 * nu ** 3 / Lc + 1); h = np.full(B.shape, ZG[-1], 'f4'); on_ = np.ones(B.shape, bool)
    for k in range(1, len(ZG)):      # first level from the ground up, above the lowest 2 km, that is as cold
        if ZG[k] < 2.5: continue
        a = us4(on(P['T'][..., k], OLA[::4, ::4], OLO[::4, ::4])); hit = on_ & (a <= Tc); h[hit] = ZG[k]; on_ &= ~hit
    return np.clip(np.where(den > 3e-4, h, 8.), 3.6, 9.), den > 3e-4
def outer(t, S, P, M, off, K, RR, C, N, MO=None):  # East Asia, 2 km. off = how far sea and land have drifted from the usual clear-sky temperature
    mu = sun(t, OLA, OLO); mus = np.maximum(mu, .07); day = bool((mu[CUT] > .05).mean() > .02) or bool((mu > .1).mean() > .05); sea, hk, alb = S['osea'], S['oh'], S['oalb']; hs = lambda q, k: dn(q, k); us = lambda q: up(q, (ONY, ONX)); demS = G(hk, 6)
    cx, ry = fdpix(OLA, OLO, 2); B = sample('ir105', t, cx, ry); wv = sst(.06, .14, mu); tv = np.zeros_like(B); Rs = np.zeros_like(B)
    # clear-sky temperature: the usual one for this place plus the drift seen in clear spots nearby, separately for sea and land
    wd = sst(-.05, .35, mu); clim = S['bn'] * (1 - wd) + S['bd'] * wd; d4 = hs(B - clim, 4); sm = hs(sea, 4); Q = []; new = []; mo = np.zeros_like(B)
    if MO is not None: mo[CUT] = MO      # what moves in the loop is cloud, not ground
    for w, o0, lim in (((sm > .9).astype('f4'), off[0], 5), ((sm < .1).astype('f4'), off[1], 11)):
        w = w * (1 - hs(mo, 4)); p, w0 = pct_win(d4, w + 1e-6, np.arange(o0 - 34, o0 + 16, 2.), .12, 9); ok = ((p > o0 - lim) & (p < o0 + 12) & (w0 > .03)).astype('f4') * np.minimum(w0, .3); Q.append(us((G(p * ok, 5) + .02 * o0) / (G(ok, 5) + .02))); g = ok * w > .1; new.append(o0 + float(np.clip(np.median(p[g]) - o0, -.4, .4)) if g.sum() > 500 else o0)
    Bc = clim + np.where(sea, *Q); ta, kt = warm(P, hk); kv = sst(6.5, 9., ta - Bc) * kt * (~sea); Bc = np.maximum(Bc + (ta - 2.3 - Bc) * kv, B)      # a deck over a whole region was taken for ground: clear ground in Korea is 2.3 K colder than the air on average and hardly ever more than 6 K (11 times in Dec 2026)
    if day:
        c1, q1 = fdpix(OLA, OLO, 1); r = sample('vi005', t, c1, q1, cv2.INTER_LINEAR, 2) / mus; ray = (1 - np.exp(-.135 * (1 / mus + 1 / OCV))) * 1.15 / (4 * (mus + OCV)); r = r - ray * .9; r0 = r; base = np.where(sea, .035, .03 + alb * 1.05); d = hs(r - base, 4); open_ = hs((Bc - B < 6) * (1 - mo), 4); dr, w0 = pct_win(d, hs(mu > .05, 4) * open_ + 1e-4, np.arange(-.12, .30, .02), .88, 9); w0 = np.clip(w0 * 8, 0, 1); dr = np.clip(G(dr * w0, 5) / (G(w0, 5) + .05), -.10, .10)
        Rs = np.clip(base + np.minimum(us(dr), .05 + .05 * sst(.22, .28, mu)), 0, .85); Rc = np.clip((r - Rs) / (1 - np.minimum(Rs, .6)), 0, .96); Rc = np.clip(Rc - .035 - .05 * (~sea), 0, None); tv = thick(Rc, mus)
    # height of an opaque cloud from its temperature
    zb = np.full(B.shape, 1., 'f4'); lo_ = on(P['T'][..., 3], OLA, OLO); done = B >= lo_; run = lo_
    for k in range(4, len(ZG)): T1 = np.minimum(run, on(P['T'][..., k], OLA, OLO)); hit = ~done & (B >= T1); zb = np.where(hit, ZG[k - 1] + .25 * (run - B) / np.maximum(run - T1, .05), zb); done |= hit; run = T1
    zb = np.maximum(np.where(done, zb, 16.5), demS + .4)
    # KMA's own cloud top height sets the level (its picture gives classes, the temperature places the cloud inside its class), and its mask removes false cloud
    wk, ka, kb, ty = wide(K); ty = np.where((mo > .5) & (ty == 0), 10, ty).astype(ty.dtype); zk = np.where(kb > 0, np.clip(zb, ka + .2 * (kb - ka), kb - .2 * (kb - ka)), zb); zb = np.where(wk > 0, np.maximum(zb + (zk - zb) * wk, demS + .2), zb); kc = (ty > 0).astype('u1'); gone = wk * (1 - np.clip(1.3 * G(cv2.dilate(kc, np.ones((3, 3), 'u1')), 1.), 0, 1))
    k = sst(8, 25, Bc - B); Bk = Bc * (1 - k) + us(G(hs(Bc, 4), 5)) * k; ti = .30 * np.maximum(Bk - B - np.where(sea, 5, 9) * (1 - k) * (1 - .6 * mo) - 6 * k, 0) ** 1.1; ice = np.zeros_like(B)
    if (mu < 0).any():                # at night low water cloud shows in the difference between two infrared channels
        s38 = sample('sw038', t, cx, ry); li = np.clip((B - s38 - S['en'] - 1.2 + .8 * grain(B.shape, 3)) / 2.6, 0, 1) * (zb < 3.6) * (B > 243); li = G(cv2.medianBlur(li.astype('f4'), 3), .7); rel = np.exp(np.clip((G(B, 5) - B) * .45, -.9, .9)); ti = np.where(mu < -.02, np.maximum(ti, li * (4 + 8 * li) * rel), ti); ice = np.where(mu < -.02, np.clip((s38 - B + S['en'] - .5) / 1.5, 0, 1), 0)
    # cloud as warm as the ground is seen by its movement alone. A moving field has gaps: where it is uneven, only the parts colder than their surroundings are filled. The sea is known well enough to ask for some cold there, and cirrus is measured above
    g5 = G(B, 5); tx = np.sqrt(np.maximum(G((B - g5) ** 2, 5), 0)); w_ = sst(.3, .9, tx); fill = sst(.3, .8, mo) * (1 - w_ + w_ * sst(-.4, .7, (g5 - B) / np.maximum(tx, .3))) * np.where(sea, sst(1, 3, Bc - B), 1) * (ty != 1) * (ty != 2) * (1 - sst(.22, .28, mu)); ti = np.maximum(ti, 5 * fill * np.exp(np.clip((g5 - B) * .45, -.9, .9)) * (mu < 0)); tv = np.maximum(tv, 1.5 * fill * (mu > 0))
    tau = wv * tv + (1 - wv) * ti; snow = np.clip((alb - .14) / .18, 0, 1) * (~sea); tau = tau * (1 - snow) + snow * tau * np.maximum(np.clip((Bc - B - 6) / 8, 0, 1), mo)
    tau = tau * (1 - gone * np.where((alb > .16) & ~sea, 1., 1 - .5 * sst(4, 10, tau)))
    ci = veil(t, cx, ry, mu, r, tv, ty, wk, streaks(t)) if day else np.zeros_like(B); tau0 = tau; tau = np.maximum(tau, ci); sure = sst(.06, .18, ci); own = sure * (tau0 < 2.5 * ci + .5) * ~((ty > 0) & (ty < 7) & (wk > .5))
    if day and (own > .3).any(): zi, ok_ = icetop(P, ci, B, Bc, (ci < .03) & (tau0 < .25), OCV); zi = G(zi, 3); zb = np.where((own > .3) & ok_, zi, zb).astype('f4')
    zb = np.where((wk < .5) & (ci > .25) & (own <= .3), np.maximum(zb, 7.), zb)
    z0 = 3.4 + .5 * np.clip(demS - .8, 0, 1) + .05 * np.clip(33 - OLA, 0, 8); hi = np.maximum(np.clip((zb - z0) / 1., 0, 1), ice * (1 - wk)); hk_ = np.where(ty == 10, np.clip((zb - 2.9) / .8, 0, 1), (ty > 0) & (ty < 7)).astype('f4'); same = heaped(zb, kc * wk * (tau > .3), ty == 10); hk_, hi = hk_ * (1 - same), hi * (1 - same); hi = np.maximum((hi + (hk_ - hi) * wk * kc) * ((tau > .2) | (Bc - B > 9) & (mu > .05) & (mu < .28)), sure * (tau < 2.5 * ci + .5)); whi = np.clip(G(cv2.medianBlur(hi.astype('f4'), 3), 1.2 - .5 * wk[900, 900]), 0, 1); hh = (hi > .6) & ((tau > .25) | (ci > .1) | (Bc - B > 9) & (mu > .05) & (mu < .28))
    # water or ice at the cloud top: ice is dark at 1.6 micrometres and water is bright. What bright water and thick ice look like is measured in the same image
    q16 = np.zeros_like(B); c16 = q16
    if day:
        try:
            ra = sample('nr016', t, cx, ry) / mus / np.maximum(r0, .05); big = (tv > 10) & (mu > .15); ref = lambda m, d, a, b: float(np.clip(np.median(ra[m]), a, b)) if m.sum() > 2000 else d
            rw, ri = ref(big & (zb < 2.5) & (B > 262), .86, .7, 1.), ref(big & (zb > 8.5) & (B < 235), .43, .3, .52); q16 = np.clip((ra - ri - .04) / (rw - ri - .08), 0, 1); c16 = sst(3, 8, tv) * sst(.12, .22, mu) * sst(6., 7.2, zb)      # only a cold top is surely ice, so there the water light comes from lower cloud
        except Exception as e_: print('no 1.6 um image:', str(e_)[:80])
    lk = look(ty, wk, zb, tau); lk['C'] = lk['C'] * np.where(mu > .05, flat(mu), 1); lk['A'] = np.maximum(lk['A'], .9 * own); lk['C'] = lk['C'] * (1 - own); lk['Z'] = lk['Z'] * (1 - own) + .7 * own; U, cu = tops(hs(zb * hh, 2), hs(hh, 2), np.arange(2.8, 17.3, .4), .42, 2.5, 2., 9); U = 6. + (U - 6.) * cu + .1 + .3 * ncv(hs(lk['A'], 2), hs(hh, 2) + 1e-3, 3)
    if (own > .3).any(): w = G(hs(own, 2), 3); kz = np.clip(w * 10 - .1, 0, 1) * np.clip(1.6 * w / (G(hs(np.maximum(whi, own), 2), 3) + .01) - .3, 0, 1); U = U + (ncv(hs(np.where(own > .3, zb, 0), 2) / np.maximum(hs((own > .3).astype('f4'), 2), .01), hs((own > .3).astype('f4'), 2) + 1e-4, 3) + .2 - U) * kz      # a small streak sets the height of its own surroundings
    if day:                           # the same low sun rule as over Korea
        a_, b_, z_ = OLA[::4, ::4], OLO[::4, ::4], np.clip(U[::2, ::2] - .5, ZG[0], ZG[-1]); TU = sum(on(P['T'][..., k], a_, b_) * np.clip(1 - np.abs(z_ - ZG[k]) / .25, 0, 1) for k in range(len(ZG)))
        e_ = np.clip((L105(Bc) - L105(B)) / np.maximum(L105(Bc) - L105(us4(TU)), 3), 0, .985); n_ = dawn(tau, Rc, mus, OCV, -np.log(1 - e_) * OCV * 2., np.maximum(whi, sst(6, 9, Bc - B) * kc), B, np.clip(us(RR[1]) * 5, 0, 1) if RR else 0); tau = np.where(mu > .05, n_, tau)
    tl = np.maximum(tau * (1 - whi), 0); wet = np.zeros_like(B)
    if RR:                            # where the radar sees rain or snow the cloud above is deep, whatever its top looks like (radar moved to where the satellite sees that cloud)
        wet = np.clip(unshift(sst(.12, .8, G(us(RR[1]), 1.5)), -us(U), OSX, OSY, OD), 0, 1); lk['D'] = np.maximum(lk['D'], wet); lk['C'] = np.maximum(lk['C'], .35 * wet)
    qa = us(hidden(C, OXX[::2, ::2] + 1, OYY[::2, ::2] - 1, grain((900, 930), 11))) if C else np.zeros_like(B); th_ = qa * whi * (wv * np.minimum(.6 * tau, 8) + (1 - wv) * 6); tl = np.maximum(tl, th_)
    # low-cloud base: dew-point height plus 0.4 km (within 0.24 km of 128 ceilometer readings on 22 Dec 2026), pulled to airport reports
    gx, gy = OXX[::2, ::2] + 1, OYY[::2, ::2] - 1; l_ = on(P['lcl'], OLA, OLO); bg = hs(np.clip(l_ + .4 * sst(.25, .7, l_), .35, 2.4), 2); Bs = bg.copy(); num = np.zeros_like(bg); den = np.full_like(bg, .5)
    for q in M:
        if q[3] == q[3]: w = np.exp(-((gx - q[1]) ** 2 + (gy - q[2]) ** 2) / (2 * 110 ** 2)); i, j = int(np.clip((q[1] - OX0) / 4, 0, bg.shape[1] - 1)), int(np.clip((OY1 - q[2]) / 4, 0, bg.shape[0] - 1)); num += w * (np.clip(q[3], .2, 2.6) - bg[j, i]); den += w
    Bf = np.maximum(np.clip(bg + num / den, .25, 2.6), hs(demS, 2) + .25).astype('f4'); tl2 = hs(tl, 2); t90, _ = pct_win(np.minimum(tl2, 80), (tl2 > .6).astype('f4') + 1e-3, np.array([.6, 1, 1.5, 2, 3, 4, 6, 8, 11, 15, 20, 27, 36, 50, 70]), .12, 8); t90 = G(np.maximum(t90, 2.5), 4); D_ = .28 + .17 * np.sqrt(t90)
    wl = ((tl2 > 4) & (hs(whi, 2) < .3)).astype('f4'); s_, ws = pct_win(np.where(wl > 0, hs(zb, 2), 0), wl + 1e-5, np.arange(1., 4.2, .25), .33, 8); conf = np.clip(ws * 5, 0, 1); lw = kc * (1 - hk_) * (tau > .3)
    def deck(b, ca): q = ncv(np.where(conf > .05, s_, b + D_), conf + .02, 6); q = G(np.clip(q, b + .75 * D_, b + 1.7 * D_), 3); return kdeck(hs(zb * lw, 2), hs(lw, 2), hs(wk, 2), b, q, hs(demS, 2), 2.5, 1.5, ca) if K else (b, q)
    B0 = deck(Bf, 0.)[0]; Bs, ca, eb = lowbase(B0, hs(demS, 2), gx, gy, N, C, M); Bs, St = deck(Bs, 1.); Bs, St = flatten(Bs, St, t90, ca)
    # one deep cloud fills both decks: each gets its share of the depth
    S2, B2 = us(St), us(Bs); U2 = us(U); sl = np.clip((S2 - B2) / np.maximum(U2 - B2, .5), .12, .6); q = lk['D'] * sl + (1 - lk['D']) * q16 * c16; tl = tau * (1 - whi * (1 - q)); th = np.minimum(tau * whi * (1 - q), 30); add = np.maximum(th_ - tl, 0); tl = tl + add; th = np.maximum(th - wv * add, .3 * th)
    pw, lw_ = whi * ((tau > .3) | (ci > .1)) + 1e-3, (1 - whi * (1 - q)) * (tau > .3) + 1e-3; dp = np.clip(ncv(lk['D'], pw, 2.), 0, 1); UB = np.clip((U2 - ncv(lk['Z'], pw, 2.5)) * (1 - dp) + (S2 - .25) * dp, B2 + .1, U2 - .5); fu = lambda q: unshift(q, U2, OSX, OSY, OD); fl = lambda q: unshift(q, S2, OSX, OSY, OD)
    v = fl(code(tl)); vh = fu(code(th)); tn = lambda H: cv2.remap(ty, (np.arange(ONX, dtype='f4')[None] + H * OSX / OD).astype('f4'), (np.arange(ONY, dtype='f4')[:, None] - H * OSY / OD).astype('f4'), cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE); t_h, t_l = tn(U2), tn(S2); T_ = np.where((t_h > 0) & (vh > .08) & ((t_h < 7) | (t_h == 10)), t_h, np.where(t_l > 0, t_l, 0)).astype('u1')
    return dict(v=np.clip(v, 0, 1), vh=np.clip(vh, 0, 1), B=Bs, Bf=Bf, B0=B0, eb=eb, S=np.maximum(hs(fl(S2), 2), Bs + .25), U=hs(fu(U2), 2), t9=np.maximum(code(t90), .3), mu=mu, BT=B, Bc=Bc, zb=zb, tau=tau, whi=whi, day=day, wv=wv, off=new,
                L=hs(fl(ncv(lk['L'], lw_, 2.5)), 2), C=hs(fu(ncv(lk['C'], pw, 2.5)), 2), A=hs(fu(ncv(lk['A'], pw, 2.5)), 2), UB=hs(fu(UB), 2), ty=ty, T_=T_, wet=wet, mo=mo, fill=fill, wk=wk, kc=kc, lw=(kc * (1 - hk_) * (tau > .3)).astype('f4'), q16=q16, c16=c16, U0=U, qa=qa, ci=ci, own=own)

PHI = (np.array([.02, .05, .1, .2, .3, .4, .5, .6, .7, .8, .9, .95, .98]), np.array([2.054, 1.645, 1.282, .842, .524, .253, 0, -.253, -.524, -.842, -1.282, -1.645, -2.054]))
def hidden(C, gx, gy, n):             # low cloud that high cloud hides: 0..1, its cover from the ceilometers, its pattern made up
    num, den = np.zeros(gx.shape, 'f4'), np.full(gx.shape, 1e-3, 'f4')
    n = n.copy()
    for x, y, b, w, _ in C: r2 = (gx - x) ** 2 + (gy - y) ** 2; g = np.exp(-r2 / (2 * 22 ** 2)); num += g * w; den += g; n += np.exp(-r2 / (2 * 7 ** 2)) * np.clip(5 * w - 2, -2.2, 2.2)      # right over a station the sky is what the station saw
    c = num / den; th = np.interp(c, *PHI); return (sst(th - .5, th + .5, n) * np.clip(c * 12, 0, 1) * np.clip(den * 1.6 - .15, 0, 1)).astype('f4')
def kdeck(z, n, wk, Bs, St, dem, s1, s2, ca=0.):      # low deck from KMA's cloud top height: its top, and the base kept under it
    q, c = tops(z, n, np.arange(0., 4.6, .2), .42, s1, s2, 4 * s1); c = c * wk; q = np.clip(q, dem + .3, 4.4); b = np.maximum(np.minimum(Bs, q - .25 - .12 * np.maximum(q - .5, 0)), dem + .1); b = Bs + (b - Bs) * c * (1 - ca); q = np.maximum(St + (q - St) * c, b + .25); return b.astype('f4'), q.astype('f4')
ILA4, ILO4 = OLA[CUT], OLO[CUT]; ISX, ISY, ICV = OSX[CUT], OSY[CUT], OCV[CUT]; IG4 = OXX[CUT], OYY[CUT]
def spread(val, x, y, sig, w0, bg=0.):
    num = np.full(IG4[0].shape, w0 * bg, 'f4'); den = np.full(IG4[0].shape, w0, 'f4')
    for v, a, b in zip(val, x, y): w = np.exp(-((IG4[0] - a) ** 2 + (IG4[1] - b) ** 2) / (2 * sig ** 2)); num += w * v; den += w
    return num / den, den - w0
def inner(t, S, P, M, O, K, C, N):      # Korea, 0.5 km from the red channel, heights and layers on the 2 km grid
    full = (INY, INX); u = lambda q: up(q, full); d4 = lambda q: dn(q, 4); mu4 = O['mu'][CUT]; mu = u(mu4); mus = np.maximum(mu, .07); m4 = np.maximum(mu4, .07); sea = S['isea']; red = S['ired']; sea4 = d4(sea) > .5; dem4 = d4(S['ih']); demS = G(dem4, 4)
    x, y = IX0 + (np.arange(INX) + .5) * ID, IY1 - (np.arange(INY) + .5) * ID; la, lo = xy2ll(*np.meshgrid(x, y)); cx, ry = fdpix(la, lo, .5); del la, lo; rho = sample('vi006', t, cx, ry) / mus; del cx, ry
    B, Bc, zb, to = (O[k][CUT] for k in ('BT', 'Bc', 'zb', 'tau')); ci = O['ci'][CUT]; cl = (to > .35) | (Bc - B > np.where(sea4, 4, 7)) | (ci > .06) | (O['mo'][CUT] > .4); clr = cv2.erode((~cl & (mu4 > .09)).astype('u1'), np.ones((3, 3))); clr = cv2.resize(clr, (INX, INY), interpolation=cv2.INTER_NEAREST).astype(bool)
    # clear ground: ground picture to reflectance by medians over clear pixels, then a smooth local correction
    rs = np.where(sea, .055, .055 + (red / 255) ** 1.7 * .55).astype('f4'); bins = np.arange(0, 256, 8)
    for m in (sea, ~sea):
        k = np.digitize(red[clr & m], bins); v = rho[clr & m]; med = np.array([np.median(v[k == b]) if (k == b).sum() > 300 else np.nan for b in range(1, len(bins) + 1)]); ok = np.isfinite(med)
        if ok.sum() > 2: rs[m] = np.interp(red[m], (bins + 4)[ok], med[ok])
    w = (clr & (rho < rs + .12)).astype('f4'); w4 = d4(w); g = (w4 > .3).astype('f4'); q = ncv(d4(np.where(w > 0, rho - rs, 0)) / np.maximum(w4, 1e-3) * g, g, 12); rs = rs + u(q * np.clip(G(g, 12) * 4, 0, 1)); top = np.where(sea, .055, .055 + (red / 255) ** 1.7 * .55) + .08; rs = np.where((mu < .28) & (red < 130), np.minimum(rs, top + (rs - top) * sst(.22, .28, mu)), rs).astype('f4')      # with a low sun a veil over everything must not pass for bright ground (bright pixels of the ground picture can be snow: left alone)
    Rc = np.clip((rho - rs) / (1 - np.minimum(rs, .6)), 0, .96); gate = np.clip(G(cv2.dilate(cl.astype('u1'), np.ones((3, 3))).astype('f4'), .7), 0, 1); strong = np.clip((Rc - .10) / .10, 0, 1) * (u(d4(rs)) <= .35); Rc = np.clip(Rc * np.clip(u(gate) + strong, 0, 1) - .012, 0, None); tau = np.maximum(thick(Rc, mus), 1.5 * u(O['fill'][CUT])); t4 = d4(tau)
    # upper cloud: thickness from infrared emission, the rest of the brightness goes up or down by the evidence for low cloud
    c = cl | (t4 > .5); hi = cv2.medianBlur(((zb >= 3.2) & c).astype('u1'), 3).astype('f4'); low = ((zb < 3.2) & c).astype('f4'); kc, wk = O['kc'][CUT], O['wk'][CUT]; ty = O['ty'][CUT]; gone = u(wk * (1 - np.clip(1.3 * G(cv2.dilate(kc, np.ones((3, 3), 'u1')), 1.), 0, 1))); tau = tau * (1 - gone * (1 - .5 * sst(4, 10, tau))); t4 = d4(tau); hi = np.where(wk > .5, ((ty > 0) & (ty < 7)) | ((ty == 10) & (zb > 3.3)), hi).astype('f4') * c; hi = np.maximum(hi, sst(.06, .18, ci) * (t4 < 2.5 * ci + 1)); low = c * (1 - hi); whi = np.clip(G(hi, .8), 0, 1); U = up(O['U0'], (ONY, ONX))[CUT]; TU = np.zeros_like(B)
    for k in range(len(ZG)): T = on(P['T'][..., k], ILA4, ILO4); TU += T * np.clip(1 - np.abs(np.clip(U - .5, ZG[0], ZG[-1]) - ZG[k]) / .25, 0, 1)
    eps = np.clip((L105(Bc) - L105(B)) / np.maximum(L105(Bc) - L105(TU), 3), 0, .985); tir = -np.log(1 - eps) * ICV * 2.; cov = np.maximum(whi, sst(6, 9, Bc - B) * kc); tau = dawn(tau, Rc, mu, u(ICV), u(tir), u(cov), u(B), u(O['wet'][CUT])).astype('f4'); t4 = d4(tau); tU = whi * np.minimum(np.minimum(tir, 8.), 1.3 * t4 + .35)
    st = [q for q in M if -620 < q[1] < 900 and -800 < q[2] < 590]; X, Y = [q[1] for q in st], [q[2] for q in st]; lb = np.array([q[3] for q in st]); has = np.isfinite(lb)
    lowst, near = spread(np.r_[has.astype(float), [c[3] for c in C]], X + [c[0] for c in C], Y + [c[1] for c in C], 25, .25); near = near / (near + .25); lowev = G(low * (1 - hi), 7) / (G(1 - hi, 7) + .08); Pl = G(np.clip(np.where(near > .6, .3 * lowev + .95 * lowst, lowev) * 2.2 - .25, 0, 1), 3); stn = np.where(near > .6, lowst / np.maximum(near, .1), 0)
    res = np.maximum(t4 - tU, 0); r_0 = G(10 - 9.5 * np.clip(stn * 1.3, 0, 1), 6); q = Pl * np.clip((res - r_0) / 3., 0, 1); lk = look(ty, wk, zb, t4); lk['C'] = lk['C'] * np.where(mu4 > .05, flat(mu4), 1); own = O['own'][CUT]; lk['A'] = np.maximum(lk['A'], .9 * own); lk['C'] = lk['C'] * (1 - own); lk['Z'] = lk['Z'] * (1 - own) + .7 * own; lk['D'], lk['C'] = np.maximum(lk['D'], O['wet'][CUT]), np.maximum(lk['C'], .35 * O['wet'][CUT]); S0, B0 = up(O['S'], (ONY, ONX))[CUT], up(O['B'], (ONY, ONX))[CUT]; q = q + (O['q16'][CUT] - q) * O['c16'][CUT] * sst(2, 6, t4); q = q * (1 - lk['D']) + lk['D'] * np.clip((S0 - B0) / np.maximum(U - B0, .5), .12, .6)      # low cloud under high cloud: from the water light at 1.6 um where the top is ice, else from the surroundings
    tU = np.where(lk['D'] > .5, whi * np.minimum(tU, (1 - q) * t4), tU); res = np.maximum(t4 - tU, 0); tU = np.minimum(tU + whi * (1 - q) * res * .85, 30); share = 1 - whi * (1 - q); tU5 = u(tU)
    detail = np.clip(tau / np.maximum(u(G(t4, 1.2)), .3), .12, 3.); th = tU5 * (1 + (detail - 1) * u(whi * (1 - share))); tl = np.maximum(tau - tU5 * .9, 0) * np.clip(u(share), 0, 1); tl4 = d4(tl)
    keep = np.clip((G(whi, 7) - .22) / .16, 0, 1); keep = np.maximum(keep, wk * np.clip((G(whi, 3.5) - .35) / .2, 0, 1)); lost = u(whi * (1 - keep)); th = th * u(keep); tl = np.where(lost > .05, np.maximum(tl, tau * np.clip(lost * 1.5, 0, 1)), tl); add = np.maximum(u(O['qa'][CUT] * whi) * np.minimum(.6 * tau, 8) - tl, 0); tl = tl + add; th = np.maximum(th - add, .3 * th); tl4 = d4(tl)
    e_ = np.maximum(rho - rs, 0); g_ = G(e_, 6); th = np.maximum(th, u(ci) * (1 + (np.clip(e_ / np.maximum(g_, .02), .25, 2.5) - 1) * u(own)))      # the streaks themselves are finer than the 2 km of the 1.38 um channel: their pattern from the 0.5 km picture
    # low deck: base from airports and the air's own dew point, top from thickness and infrared
    Bs = up(O['Bf'], (ONY, ONX))[CUT]
    if has.any(): r = np.array([np.clip(b, .2, 2.8) - Bs[int(np.clip((IY1 - y_) / 2, 0, INY // 4 - 1)), int(np.clip((x_ - IX0) / 2, 0, INX // 4 - 1))] for b, x_, y_ in zip(lb[has], np.array(X)[has], np.array(Y)[has])]); Bs = Bs + spread(r, np.array(X)[has], np.array(Y)[has], 60, .4)[0]
    t90, _ = pct_win(np.minimum(tl4, 80), (tl4 > .6).astype('f4') + 1e-3, np.array([.6, 1, 1.5, 2, 3, 4, 6, 8, 11, 15, 20, 27, 36, 50, 70]), .12, 9); t90 = G(np.maximum(t90, 2.5), 4); D_ = .28 + .17 * np.sqrt(t90)
    wl = ((zb > .4) & (zb < 3.4) & (tl4 > 4)).astype('f4'); s_, ws = pct_win(np.where(wl > 0, zb, 0), wl + 1e-5, np.arange(.4, 3.8, .2), .25, 9); conf = np.clip(ws * 6, 0, 1); lw = O['lw'][CUT]
    def deck(b, ca): q = ncv(np.where(conf > .05, s_, b + D_), conf + .02, 6); q = G(np.clip(q, b + .75 * D_, b + 1.7 * D_), 3); return kdeck(zb * lw, lw, wk, b, q, demS, 4, 2., ca) if K else (b, q)
    Bs, ca, eb = lowbase(deck(Bs, 0.)[0], demS, *IG4, N, C, M); Bs, St = deck(Bs, 1.); Bs, St = flatten(Bs, St, t90, ca)
    # lumps: from the cloud type, and from how much the brightness really changes within 4 km
    v, vh = code(tl), code(th); mv = G(v, 6); L4 = d4(np.clip((np.sqrt(np.maximum(G((v - G(v, 3)) ** 2, 6), 0)) / (mv + .08) - .05) / .22, 0, 1)); L = np.clip(.45 * lk['L'] + .55 * L4, 0, 1) if (mu4 > .14).mean() > .5 else lk['L']
    pw, lw_ = whi * ((t4 > .3) | (ci > .1)) + 1e-3, d4(v) + 1e-3; dp = np.clip(ncv(lk['D'], pw, 2.), 0, 1); UB = np.clip((U - ncv(lk['Z'], pw, 2.5)) * (1 - dp) + (St - .25) * dp, Bs + .1, U - .5); fu = lambda q: unshift(q, U, ISX, ISY, OD); fl = lambda q: unshift(q, St, ISX, ISY, OD)
    v = v + .22 * (v - G(v, 1.1)); vh = vh + .3 * (vh - G(vh, 1.2)); sx, sy = u(ISX), u(ISY); v = unshift(v, u(St), sx, sy, ID); vh = unshift(vh, u(U), sx, sy, ID); t9 = code(t90)
    return dict(v=np.clip(v, 0, 1), vh=np.clip(vh, 0, 1), B=Bs, eb=eb, S=np.maximum(fl(St), Bs + .2), U=fu(U), t9=np.maximum(t9, .3), rho=rho, L=fl(ncv(L, lw_, 2.)), C=fu(ncv(lk['C'], pw, 2.5)), A=fu(ncv(lk['A'], pw, 2.5)), UB=fu(UB))


# ---------- one frame: six pictures and a small record
def save(q, quality=90, lossless=False): b = io.BytesIO(); Image.fromarray(np.clip(np.round(q), 0, 255).astype('u1')).convert('RGB').save(b, 'WEBP', quality=quality, method=5, lossless=lossless); return base64.b64encode(b.getvalue()).decode()
def grain(shape, seed=7):             # fixed noise with structure from 1 to 12 km, mean 0 and spread 1
    r = np.random.default_rng(seed); q = sum(cv2.resize(cv2.GaussianBlur(r.standard_normal((shape[0] // k + 8, shape[1] // k + 8)).astype('f4'), (0, 0), 1.2), (shape[1], shape[0]), interpolation=cv2.INTER_CUBIC) * w for k, w in ((2, .5), (4, .8), (8, 1.), (16, 1.))); return (q - q.mean()) / q.std()
def flatten(b, s, t, ca):             # water cloud holds more water the deeper it is, so a thin deck must be shallow: depth grows as thickness to the power 0.6, and cells that rain or snow are left deeper. The excess is taken from the top, and from the base where no ceilometer is near (photos of 27 Dec 2026: broken stratocumulus 0.3 to 0.4 km deep, 1.3 to 1.7 km above the sea)
    d = np.maximum(.15 * t ** .6 * (1 + .6 * sst(8, 25, t)), .22); e = np.maximum(s - b - d, 0); return b + .4 * (1 - ca) * e, s - (1 - .4 * (1 - ca)) * e
def frame(t, S, off):                 # c = Korea layers, w = East Asia layers, f = heights, g = looks, r = rain, h = haze at the valley floor, height of that floor and expected errors, m = photo, v = airport visibility without rain [x, y, km], sv and sb = where visibility and cloud base are measured, k = what went in
    P = profile(t); M = metar(t); K = kma(t); RR = radar(t, P); stations(t); C = asos(t, S); N = nearby(t, S, P, M, RR); MO = loop(t, sun(t, OLA[CUT], OLO[CUT])); O = outer(t, S, P, M, off, K, RR, C, N, MO); mu4 = O['mu'][CUT]; I = inner(t, S, P, M, O, K, C, N) if (mu4 > .055).mean() > .01 else None; s = 1.25
    if I:                             # near sunrise and sunset the Korea layers lean on the infrared ones; both are brought to one level
        # the wide layers come from another channel: bring their thickness to that of the Korea layers, so that no seam shows
        de = lambda q: (np.exp(np.log1p(180.) * q) - 1) / 2; ta, tb = G(dn(de(np.clip(I['v'], 0, 1)), 4) + dn(de(np.clip(I['vh'], 0, 1)), 4), 2.5), G((de(O['v']) + de(O['vh']))[CUT], 2.5); d = (mu4 > .16) & (tb > .8)
        if d.sum() > 2e4: p_ = np.linspace(2, 99.5, 40); qa, qb = np.percentile(ta[d], p_), np.maximum.accumulate(np.percentile(tb[d], p_) + np.arange(40) * 1e-4); T_ = de(O['v']) + de(O['vh']); r_ = 1 + (np.clip(np.interp(T_, qb, qa / np.maximum(qb, .1)), .55, 1.3) - 1) * O['wv'] * sst(.12, .2, O['mu']); O['v'], O['vh'] = code(de(O['v']) * r_), code(de(O['vh']) * r_)
        a, b, d = np.maximum(dn(I['v'], 4), dn(I['vh'], 4)), np.maximum(O['v'], O['vh'])[CUT], mu4 > .14
        if d.sum() > 2000: s = float(np.clip(a[d].mean() / max(b[d].mean(), 1e-3), 1, 1.4))
    v, vh = np.clip(O['v'] * s, 0, 1), np.clip(O['vh'] * s, 0, 1); cub = lambda q: np.clip(cv2.resize(q[CUT], (INX, INY), interpolation=cv2.INTER_CUBIC), 0, 1); lo, hi = cub(v), cub(vh)
    if (mu4 < .13).any(): g = grain((INY, INX)); w = 1 - sst(.055, .13, up(mu4, (INY, INX))); lo = np.clip(lo * (1 + .20 * g * w) - .05 * w * np.maximum(g, 0) * (lo < .5), 0, 1); hi = np.clip(hi * (1 + .07 * g * w), 0, 1)      # infrared alone is smooth: break up its edges
    if I: w = 1 - sst(.055, .13, up(mu4, (INY, INX))); lo, hi = (np.clip(a * (1 - w) + np.maximum(a, b) * w, 0, 1) for a, b in ((I['v'], lo), (I['vh'], hi)))
    R = {'c': save(np.vstack([lo, hi]) * 255, 80), 'w': save(np.vstack([v, vh]) * 255, 76)}
    j, i = CUT[0].start // 2, CUT[1].start // 2; k = (('B', 50), ('S', 50), ('U', 15), ('t9', 255)); ar = lambda q, n: cv2.resize(q.astype('f4'), n, interpolation=cv2.INTER_AREA); F = np.zeros((1152, 506), 'f4')
    F[:, :320] = np.vstack([ar(I[q] if I else O[q][j:j + INY // 8, i:i + INX // 8], (320, 288)) * z for q, z in k]); F[:720, 320:] = np.vstack([ar(O[q], (186, 180)) * z for q, z in k]); R['f'] = save(F, 100, True); sn = RR[2:] if RR else (np.zeros((288, 320)), np.zeros((180, 186))); q4 = lambda q: q[j:j + INY // 8, i:i + INX // 8]
    T_ = np.where(O['T_'] == 0, 0, O['T_'] * 20); E = np.zeros((1728, 506), 'f4'); E[:, :320] = np.vstack([ar(I[q] if I else q4(O[q]), (320, 288)) * z for q, z in (('L', 255), ('C', 255), ('A', 255), ('UB', 15))] + [sn[0] * 255, T_[CUT][::2, ::2]]); E[:1080, 320:] = np.vstack([ar(O[q], (186, 180)) * z for q, z in (('L', 255), ('C', 255), ('A', 255), ('UB', 15))] + [sn[1] * 255, T_[5::10, 5::10]]); R['g'] = save(E, 100, True)
    if RR: q = np.zeros((2052, 1280), 'f4'); rc = lambda x: np.where(x > .02, 255 * np.log2(1 + 8 * x) / np.log2(1281), 0); q[:1152] = rc(RR[0]); q[1152:, :930] = rc(RR[1]); R['r'] = save(q, 100, True)
    F = np.zeros((1152, 506), 'f4'); E = [ar(I['eb'], (320, 288)) if I else q4(O['eb']), ar(O['eb'], (186, 180))]
    for x, n, q, e in ((np.s_[:, :320], 288, N['k'], E[0]), (np.s_[:, 320:], 180, N['w'], E[1])): F[x][:4 * n] = np.vstack([(q[0] + 3) * 25, q[1] * 100, q[2] * 100, e * 200])
    R['h'] = save(F, 100, True); flat = lambda L: [int(round(v)) for q in L if IX0 < q[0] < IX0 + 1280 and IY1 - 1152 < q[1] < IY1 for v in q[:2]]; R['sv'], R['sb'] = flat(N['at'] + [q[1:3] for q in M if q[5] < 9.8]), flat([q for q in C]); R['k'] = [int(K is not None), int(RR is not None), len(C), *N['n']]
    # the satellite's own picture for the compare view: red channel by day, infrared by night, with a thin coastline
    g = ar(np.clip(I['rho'], 0, 1), (1280, 1152)) ** (1 / 1.75) if I and (mu4 > .1).mean() > .5 else np.clip((292 - cv2.resize(O['BT'][CUT], (1280, 1152), interpolation=cv2.INTER_CUBIC)) / 75, 0, 1) ** .9
    e_ = ar(cv2.morphologyEx((~S['isea']).astype('u1'), cv2.MORPH_GRADIENT, np.ones((3, 3), 'u1')), (1280, 1152)); w = np.clip(e_ * .8, 0, .65)[..., None]; R['m'] = save(g[..., None] * 255 * (1 - w) + np.array([255, 205, 70]) * w, 78)
    V = []
    for q in M:                       # visibility: the airport's own below 10 km, the forecast model's above (airports stop at 10 km)
        la, lo_ = xy2ll(q[1], q[2]); m = float(on(P['vis'], np.array([[la]]), np.array([[lo_]]))[0, 0]); v_ = q[5] if q[5] < 9.8 else clearair(m, q[7]); a, b = int((q[1] - OX0) // 4), int((OY1 - q[2]) // 4)
        if RR and 0 <= a < 930 and 0 <= b < 900 and q[5] < 9.8: r_ = float(np.mean(RR[1][max(b - 1, 0):b + 2, max(a - 1, 0):a + 2])); s_ = float(sn[1][min(b // 5, 179), min(a // 5, 185)]); v_ = 3.912 / max(3.912 / max(v_, .1) - float(BETA(r_, s_)), .12)      # the page takes the rain from the radar, so its share is taken out here
        V.append([round(q[1]), round(q[2]), round(min(v_, 65.), 1)])
    return {'t': t, 'day': int((mu4 > .1).mean() > .5), 'v': V, **R}, [round(q, 2) for q in O['off']], [sum(q[3] == q[3] for q in M), len(M)]
def doc(fn):                          # the list of frames {'f': {time: id}, 'x': ids to delete, 'o': drift}, wherever it sits in the saved answer
    x = open(fn, encoding='utf-8').read() if fn and os.path.exists(fn) else ''; dec = json.JSONDecoder()
    for m in re.finditer(r'\{', x):
        try: d, _ = dec.raw_decode(x[m.start():])
        except ValueError: continue
        d = d if 'f' in d or 'frames' in d else d.get('data', {}) if isinstance(d.get('data'), dict) else {}
        if isinstance(d.get('f'), dict): return d
        if isinstance(d.get('frames'), list): return {'f': {q['t']: q.get('a', []) for q in d['frames']}, 'x': [], 'o': d['frames'][-1].get('o', [0, 0]) if d['frames'] else [0, 0], 'old': 1}
    return {'f': {}, 'x': [], 'o': [0, 0]}
hours = lambda t: (D.datetime.strptime(t, '%Y%m%d%H%M') - D.datetime(2026, 1, 1)).total_seconds() / 3600
def thin(T, n=6):                     # the newest n frames, then one for each three hours back to a day and a bit
    T = sorted(T); new, out = T[-n:], {}
    for t in T[:-n]:
        if hours(new[-1]) - hours(t) <= 27: k = round(hours(t) / 3); out[k] = min(out.get(k, t), t, key=lambda z: abs(hours(z) - 3 * k))
    return sorted(out.values()) + new
def main():
    a = argparse.ArgumentParser(); a.add_argument('--static', default='static.bin'); a.add_argument('--out', default='.'); a.add_argument('--doc'); a.add_argument('--time'); a.add_argument('--key'); a = a.parse_args(); os.makedirs(a.out, exist_ok=True); D0 = doc(a.doc); f = D0['f']; HUB.update({k: v for k, v in (D0.get('q') or {}).items() if k in HUB}); room(); t0 = time.time()
    if a.key and os.path.exists(a.key): q = open(a.key, encoding='utf-8', errors='ignore').read().strip(); m = re.search(r'authKey=([\w-]{8,})', q) or re.fullmatch(r'([\w-]{8,})', q); KEY[0] = m.group(1) if m else ''
    if not KEY[0]: print('no KMA key: cloud base and visibility from airports only')
    if a.time: T = a.time.split(',')
    else: q = D.datetime.strptime(latest(), '%Y%m%d%H%M'); T = [(q - D.timedelta(hours=h)).strftime('%Y%m%d%H%M') for h in (0, 1, 2, 3, 6, 9)]; T = [t for i, t in enumerate(T) if all(abs(hours(t) - h) > (.05 if i == 0 else .7) for h in map(hours, f))]
    if not T: print('NOTHING NEW'); return
    S = static(a.static); off = D0.get('o') or [0, 0]; done = []; na = 0; nk = []
    for t in T:                       # the newest first. No new one is begun after 4 minutes: the next run makes what is still missing
        if done and time.time() - t0 > 240: print(t, 'left for the next run', flush=True); continue
        try: r, o_, n = frame(t, S, off); off = off if done else o_; json.dump(r, open(f'{a.out}/g_{t}.json', 'w'), separators=(',', ':')); na, nk = (na, nk) if done else (r['k'][2], r['k'][2:]); done.append(t); print(f'{t} UTC made, {"day" if r["day"] else "night"}, cloud base from {n[0]} of {n[1]} airports and {r["k"][2]} ASOS stations, visibility from {r["k"][3]}, humidity from {r["k"][4]}, {time.time() - t0:.0f} s', flush=True)
        except Exception as e: print(t, 'skipped:', str(e)[:150], flush=True)       # an image can be missing for one time
    if not done: raise SystemExit('no frame could be made')
    done.sort(); keep = thin([*f, *done]); drop = [t for t in f if t not in keep]; new = [t for t in done if t in keep]; ids = [i for t in drop for i in (f[t] if isinstance(f[t], list) else [f[t]])]
    c = {'f': {**{t: f'ID{i + 1}' for i, t in enumerate(new)}, **{t: {'__delete__': True} for t in drop}}, 'x': ids, 'o': off, 'a': na, 'n': nk, 'hub': int(bool(KEY[0])), 'q': HUB, 'updated': D.datetime.now(D.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')}
    print('UPLOAD', *(f'\n{os.path.abspath(a.out)}/g_{t}.json' for t in new)); print('MERGE', json.dumps(c, separators=(',', ':'))); print('DELETE NOW', *(D0.get('x') or [])); print(f'{NET[0]} requests, {NET[1] / 1e6:.0f} MB; KMA API Hub today {HUB["c"]} calls, {HUB["b"] / 1e6:.1f} MB of {CAP / 1e6:.0f}')
if __name__ == '__main__': main()
