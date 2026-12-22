"""Overture + yükseklik verisini oyunun ikili (binary) dosyalarına dönüştürür.
Kullanım: python tools/build_data.py <overture-klasörü> <veri-klasörü> <geçici-klasör>"""
import sys, os, io, json, gzip, struct, math, urllib.request, collections
import numpy as np, shapely, pyarrow.parquet as pq
from shapely.geometry import box, Point
from shapely.ops import substring
from scipy.ndimage import gaussian_filter, map_coordinates, median_filter, label, distance_transform_edt
from scipy.spatial import cKDTree
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from geo import *
src, out, tmp = sys.argv[1:4]
rng = np.random.default_rng(1)
AREA = box(X0, Z0, X1, Z1)
def load(t, cols):
    tab = pq.read_table(f"{src}/{t}.parquet", columns=cols + ["geometry"])
    g = shapely.transform(shapely.from_wkb(tab["geometry"].to_pylist()),
                          lambda c: np.c_[(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY])
    return g, {c: tab[c].to_pylist() for c in cols}
def name(n): return (n or {}).get("primary")
def save(fn, b):
    with open(f"{out}/{fn}", "wb") as f: f.write(gzip.compress(b, 9, mtime=0))
    print(fn, len(b), "->", os.path.getsize(f"{out}/{fn}"), flush=True)

# ---------- yükseklik ----------
def terrarium(z, x0, x1, z0, z1):
    n = 2 ** z
    tx = lambda lo: (lo + 180) / 360 * n
    ty = lambda la: (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * n
    a, b, c, d = int(tx(lon(x0))), int(tx(lon(x1))), int(ty(lat(z0))), int(ty(lat(z1)))
    def one(k):
        f = f"{tmp}/dem_{z}_{k[0]}_{k[1]}.png"
        if not os.path.exists(f):
            open(f, "wb").write(urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{k[0]}/{k[1]}.png").read())
        p = np.asarray(Image.open(f).convert("RGB")).astype(np.float32)
        return k, p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
    M = np.zeros(((d - c + 1) * 256, (b - a + 1) * 256), np.float32)
    with ThreadPoolExecutor(8) as ex:
        for (i, j), p in ex.map(one, [(i, j) for i in range(a, b + 1) for j in range(c, d + 1)]):
            M[(j - c) * 256:(j - c + 1) * 256, (i - a) * 256:(i - a + 1) * 256] = p
    return lambda X, Z: map_coordinates(M, [(ty(lat(Z)) - c) * 256 - .5, (tx(lon(X)) - a) * 256 - .5], order=1, mode="nearest")
demC = terrarium(12, X0 - 200, X1 + 200, Z0 - 200, Z1 + 200)
demR = terrarium(9, -R, R, -R, R)
nx, nz = (X1 - X0) // CELL + 1, (Z1 - Z0) // CELL + 1
gx, gz = np.meshgrid(np.arange(nx) * CELL + X0, np.arange(nz) * CELL + Z0)
H = demC(gx, gz)
H = gaussian_filter(median_filter(H, 5), 1.6)          # SRTM'deki bina gürültüsünü bastır

# ---------- su ----------
wg, wa = load("water", ["class", "names"])
polys = [(g, c) for g, c in zip(wg, wa["class"]) if g.geom_type in ("Polygon", "MultiPolygon") and c not in ("swimming_pool", "ocean", "sea", "bay")]
lines = [(g, c) for g, c in zip(wg, wa["class"]) if g.geom_type.endswith("LineString") and c in ("canal", "river")]
def raster(shapes, w, h, x0, x1, z0, z1, ss=1):
    im = Image.new("L", (w * ss, h * ss), 0); d = ImageDraw.Draw(im)
    fx = lambda c: [((x - x0) / (x1 - x0) * w * ss, (z - z0) / (z1 - z0) * h * ss) for x, z in c]
    for g, val, width in shapes:
        for p in getattr(g, "geoms", [g]):
            if p.is_empty: continue
            if p.geom_type == "Polygon":
                d.polygon(fx(p.exterior.coords), fill=val)
                for r in p.interiors: d.polygon(fx(r.coords), fill=0)
            elif p.geom_type == "LineString":
                d.line(fx(p.coords), fill=val, width=max(1, round(width / (x1 - x0) * w * ss)))
    return im
gridmask = lambda shapes: np.asarray(raster(shapes, nx, nz, X0 - CELL / 2, X1 + CELL / 2, Z0 - CELL / 2, Z1 + CELL / 2, 4).resize((nx, nz), Image.BOX)) / 255
for g, c in polys:                                     # büyük göller tam düz
    if g.area > 3e5 and c in ("reservoir", "lake", "water"):
        m = gridmask([(g, 255, 0)]); core = m > .9
        if core.sum() > 30:
            lv = float(np.median(H[core])); H = np.where(m > .02, lv, H)
            print("göl seviyesi", c, round(g.area / 1e6, 2), "km2", lv)

# ---------- pistler ----------
ig, ia = load("infrastructure", ["class", "names", "subtype"])
air = {"runways": [], "taxiways": [], "aprons": []}
RW = [("Şakirpaşa", (35.26804, 36.97481), (35.29277, 36.98946)), ("İncirlik", (35.41231, 36.99378), (35.43961, 37.01034))]
for nm, a, b in RW:
    ax, az, bx, bz = (a[0] - LON0) * KX, (LAT0 - a[1]) * KY, (b[0] - LON0) * KX, (LAT0 - b[1]) * KY
    L = math.hypot(bx - ax, bz - az); ux, uz = (bx - ax) / L, (bz - az) / L
    s = (gx - ax) * ux + (gz - az) * uz; t = np.abs(-(gx - ax) * uz + (gz - az) * ux)
    sel = (s > 0) & (s < L) & (t < 60); k, c0 = np.polyfit(s[sel], H[sel], 1); k = np.clip(k, -.008, .008)
    c0 = H[sel].mean() - k * s[sel].mean()
    d = np.maximum(t - 130, np.maximum(-s - 150, s - L - 150)); w = np.clip(1 - d / 350, 0, 1); w = w * w * (3 - 2 * w)
    H = H * (1 - w) + (c0 + k * np.clip(s, -400, L + 400)) * w
    air["runways"].append(dict(name=nm, a=[round(ax, 1), round(az, 1)], b=[round(bx, 1), round(bz, 1)], width=45))
    print("pist", nm, round(L), "m eğim", k)
for g, c in zip(ig, ia["class"]):
    if c == "taxiway" and g.geom_type == "LineString": air["taxiways"].append([[round(v, 1) for v in p] for p in g.simplify(1).coords])
    if c == "apron" and g.geom_type == "Polygon": air["aprons"].append([[round(v, 1) for v in p] for p in g.simplify(1.5).exterior.coords[:-1]])
def ground(x, z): return map_coordinates(H, [(np.asarray(z) - Z0) / CELL, (np.asarray(x) - X0) / CELL], order=1, mode="nearest")

# ---------- uzak arazi ----------
nr = 385; rs = 2 * R / (nr - 1)
rx, rz = np.meshgrid(np.arange(nr) * rs - R, np.arange(nr) * rs - R)
HR = np.maximum(gaussian_filter(demR(rx, rz), .5), 0)
save("terrain.bin", np.round(H * 10).astype("<i2").tobytes() + np.round(HR * 4).clip(0, 32767).astype("<i2").tobytes())

# Deniz: uydu görüntüsündeki güneş parıltısı yerine derinliğe göre renk
if os.path.exists(f"{tmp}/region.npy"):
    im = grade(np.load(f"{tmp}/region.npy")); h, w = im.shape[:2]
    small = demR(*np.meshgrid(np.linspace(-R, R, 1024), np.linspace(-R, R, 1024)))
    lab, _ = label(small < .3); sea1 = lab == lab[1000, 300]                # Akdeniz'e bağlı en büyük alan
    dist = distance_transform_edt(sea1) * 2 * R / 1024                      # kıyıdan uzaklık (m)
    up = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.BILINEAR))
    m = np.clip(up(gaussian_filter(sea1.astype(np.float32), .8)) * 2 - .7, 0, 1)[..., None]
    dp = np.clip(up(dist) / 14000, 0, 1)[..., None] ** .55
    sea = np.array([58, 128, 134], np.float32) * (1 - dp) + np.array([14, 48, 78], np.float32) * dp
    Image.fromarray((im * (1 - m) + sea * m).astype(np.uint8)).save(f"{out}/region.webp", quality=70, method=4)

# ---------- binalar ----------
bg, ba = load("building", ["id", "height", "num_floors", "class", "names", "is_underground"])
# heights.json: uydu stereo çiftinden ölçülen yükseklikler (h), haritada olmayan yüksek bloklar ve elle modellenen oteller (add)
FIX = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "heights.json")))
add = np.array([shapely.Polygon([((a - LON0) * KX, (LAT0 - b) * KY) for a, b in e["p"]]) for e in FIX["add"]])
gone = set(FIX["drop"]); nadd = len(add); bg = np.concatenate([bg, add])
for c, v in (("id", None), ("height", None), ("num_floors", None), ("class", None), ("names", None), ("is_underground", False)): ba[c] = list(ba[c]) + [v] * nadd
for k, e in enumerate(FIX["add"]): ba["height"][k - nadd] = e["h"]
# heights_shadow.json: Sentinel-2 kış gölgelerinden ölçülen yükseklikler (batı ve kuzey), kayıtlı değer yoksa kullanılır
SHD = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "heights_shadow.json")))
ba["height"] = [FIX["h"].get(i) or h or (None if f else SHD.get(i)) for i, h, f in zip(ba["id"], ba["height"], ba["num_floors"])]
area = shapely.area(bg); cen = shapely.get_coordinates(shapely.centroid(bg)); N = len(bg)
known = np.array([h if h else (f * 3.1 + 1 if f else np.nan) for h, f in zip(ba["height"], ba["num_floors"])], float)
cls = np.array([c or "" for c in ba["class"]])
# Bilinen kat sayısı az: semt karakteri + yakındaki bilinen yapılar + taban alanından tahmin.
ZONES = [(35.285, 37.045, 10.5), (35.31, 37.045, 10.5), (35.265, 37.045, 10), (35.30, 37.030, 9.5), (35.32, 37.035, 8), (35.27, 37.030, 9), (35.245, 37.035, 9),
         (35.315, 37.000, 8.5), (35.325, 36.997, 8.5), (35.325, 37.008, 7.5), (35.30, 37.008, 6), (35.31, 37.015, 7), (35.28, 37.010, 5), (35.25, 37.008, 5),
         (35.327, 36.985, 4), (35.32, 36.975, 3), (35.30, 36.975, 2.6), (35.26, 36.99, 2.8), (35.29, 36.995, 3.4), (35.33, 36.96, 2.3), (35.35, 36.97, 2.3),
         (35.345, 36.985, 3.4), (35.36, 36.99, 3), (35.37, 37.00, 2.8), (35.39, 36.98, 2.3), (35.36, 37.012, 3), (35.41, 37.04, 4), (35.43, 37.035, 3), (35.39, 37.06, 5.5),
         (35.36, 37.055, 5), (35.22, 36.985, 2.5), (35.22, 37.03, 4), (35.21, 37.07, 2), (35.44, 36.95, 2), (35.25, 36.94, 1.6), (35.40, 36.94, 1.6), (35.46, 37.08, 2)]
zx = np.array([[(a - LON0) * KX, (LAT0 - b) * KY] for a, b, _ in ZONES]); zf = np.array([z[2] for z in ZONES])
w = 1 / (((cen[:, None] - zx[None]) ** 2).sum(2) + 400 ** 2) ** 1.6
zone = (w * zf).sum(1) / w.sum(1)
isapt = ~np.isnan(known) & (area > 100) & (area < 1500)
kd = cKDTree(cen[isapt]); d, i = kd.query(cen, 8, distance_upper_bound=350)
kf = np.r_[known[isapt] / 3.1, 0][i]; kw = np.where(np.isfinite(d), 1 / (np.where(np.isfinite(d), d, 1e9) + 60) ** 2, 0)
near = (kw * kf).sum(1) / np.maximum(kw.sum(1), 1e-12); nw = np.minimum(np.isfinite(d).sum(1) / 5, 1) * .5
floors = zone * (1 - nw) + near * nw
u = rng.random(N)
F = np.select([area < 45, area < 90, area < 160, area < 800, area < 1500],
              [np.ones(N), np.minimum(1 + 2 * u, floors * .5), np.minimum(floors * (.45 + .4 * u), 6), floors * (.7 + .55 * u), floors * (.55 + .5 * u)], 2 + u)
F = np.maximum(1, np.round(F)); est = F * 3.1 + .8
est = np.where(area > 1500, 7 + 5 * u, est)
fix = {"apartments": np.maximum(est, floors * 3.1 * (.85 + .3 * u)), "house": 3.6 + 3.2 * (u > .5), "detached": 3.6 + 3.2 * (u > .5), "mosque": 8 + np.minimum(np.sqrt(area) * .12, 5),
       "industrial": 7 + 4 * u, "hangar": 9 + 3 * u, "roof": 4.5 + 0 * u, "supermarket": 5 + 2 * u, "school": 11 + 5 * u, "hospital": 14 + 14 * u, "university": 11 + 6 * u,
       "bunker": 4 + 0 * u, "shelter": 3 + 0 * u, "silo": 16 + 6 * u, "greenhouse": 3.5 + 0 * u}
for c, v in fix.items(): est = np.where(cls == c, v, est)
height = np.where(np.isnan(known), est, known).clip(2.6, 120)
print("yükseklik: bilinen", int((~np.isnan(known)).sum()), "tahmini", int(np.isnan(known).sum()), "medyan", np.median(height), "p95", np.percentile(height, 95))
MOSQUE = (35.33406659882496, 36.9917050879616); CLOCK = (35.33017729314731, 36.98386528721187)
sp = [((a - LON0) * KX, (LAT0 - b) * KY, r) for (a, b), r in ((MOSQUE, 60), (CLOCK, 8))]
type_ = np.select([cls == "mosque", np.isin(cls, ["industrial", "hangar", "supermarket", "retail", "silo", "greenhouse", "roof", "bunker", "shelter"]) | (area > 1500)], [2, 1], 0)
big = set(FIX["big"]); type_ = np.where([i in big for i in ba["id"]], 3, type_)   # 3: otel, hastane, kamu ya da iş merkezi cephesi
type_[-nadd:] = [e["t"] for e in FIX["add"]]
seeds = {len(bg) - nadd + k: e["s"] for k, e in enumerate(FIX["add"]) if "s" in e}   # aynı binanın parçaları aynı renkte
runway_zone = shapely.union_all([shapely.LineString([r["a"], r["b"]]).buffer(60, cap_style="flat") for r in air["runways"]])
bad = shapely.intersects(bg, runway_zone)
tiles = collections.defaultdict(list); mosques = []
ntx, ntz = math.ceil((X1 - X0) / TILE), math.ceil((Z1 - Z0) / TILE)
sg = shapely.simplify(bg, .45)
order = np.argsort(-(np.sqrt(area) * height))
cnt = 0
for k in order:
    cx, cz = cen[k]
    if area[k] < 16 or bad[k] or ba["id"][k] in gone or ba["is_underground"][k] or not (X0 < cx < X1 and Z0 < cz < Z1): continue
    if any(math.hypot(cx - a, cz - b) < r for a, b, r in sp): continue
    for p in getattr(sg[k], "geoms", [sg[k]]):
        if p.geom_type != "Polygon" or p.is_empty: continue
        c = np.asarray(shapely.geometry.polygon.orient(p, 1).exterior.coords)[:-1]
        if len(c) > 250: c = np.asarray(p.simplify(3).exterior.coords)[:-1]
        if len(c) < 3 or len(c) > 250: continue
        t = (int((cx - X0) // TILE), int((cz - Z0) // TILE))
        o = np.array([X0 + (t[0] + .5) * TILE, Z0 + (t[1] + .5) * TILE])
        v = np.round((c - o) * 10); 
        if np.abs(v).max() > 32000: continue
        tiles[t].append(struct.pack("<BBBB", len(c), int(round(min(height[k], 127) * 2)), type_[k], seeds.get(k, int(rng.integers(256)))) + v.astype("<i2").tobytes()); cnt += 1
    if type_[k] == 2: mosques.append((cx, cz, math.sqrt(area[k]), height[k]))
head, body, off = [], b"", 0
parts = []
for tz in range(ntz):
    for tx in range(ntx):
        b = b"".join(tiles.get((tx, tz), [])); head.append((len(tiles.get((tx, tz), [])), off)); parts.append(b); off += len(b)
print("bina", cnt, "cami", len(mosques))
save("buildings.bin", struct.pack("<HH", ntx, ntz) + b"".join(struct.pack("<II", *h) for h in head) + b"".join(parts))

# ---------- yollar ----------
W = dict(motorway=(0, 11.5), trunk=(1, 10.5), primary=(2, 9.5), secondary=(3, 8), tertiary=(4, 7), unclassified=(5, 5.5), residential=(5, 5.5), living_street=(5, 5),
         service=(6, 3.8), pedestrian=(6, 4), track=(6, 3), standard_gauge=(7, 3.4), subway=(7, 7))
rg, ra = load("segment", ["class", "subtype", "road_flags", "rail_flags", "names"])
rparts, nr_, glow, rtree_pts = [], 0, [], []
for g, c, fl, rf, st in zip(rg, ra["class"], ra["road_flags"], ra["rail_flags"], ra["subtype"]):
    if st == "rail" and c == "unknown": c = "standard_gauge"  # yenilenen Mersin, Adana, Osmaniye hattı
    if c not in W or g.geom_type != "LineString": continue
    k, wd = W[c]; br, tun = [], []
    for f in (fl or []) + (rf or []):
        if "is_bridge" in (f["values"] or []): br.append(f.get("between") or [0, 1])
        if "is_tunnel" in (f["values"] or []): tun.append(f.get("between") or [0, 1])
    if tun: continue
    cuts = sorted({0., 1., *[v for b in br for v in b]}); L = g.length
    for a, b in zip(cuts, cuts[1:]):
        if (b - a) * L < 1: continue
        s = substring(g, a, b, normalized=True); isb = any(x <= (a + b) / 2 <= y for x, y in br)
        s = s.intersection(AREA)
        for q in getattr(s, "geoms", [s]):
            if q.geom_type != "LineString" or q.is_empty: continue
            pts = np.asarray(q.simplify(.6).coords)
            for e in range(0, len(pts) - 1, 250):
                pp = pts[e:e + 251]
                if len(pp) < 2: continue
                rparts.append(struct.pack("<BBBB", k, int(isb), int(wd * 10), len(pp)) + np.round(pp * 2).astype("<i2").tobytes()); nr_ += 1
            if k < 7: glow.append((q, [150, 200, 190, 150, 115, 70, 26][k], [22, 20, 18, 14, 12, 9, 6][k]))
print("yol", nr_)
save("roads.bin", struct.pack("<I", nr_) + b"".join(rparts))

# ---------- maske dokusu: R su, G gece ışığı, B yerleşim ----------
mw, mh = 4096, 3270
wm = raster([(g, 255, 0) for g, _ in polys] + [(g, 255, 14 if c == "river" else 10) for g, c in lines if not (c == "river" and g.length < 50)], mw, mh, X0, X1, Z0, Z1, 2).resize((mw, mh), Image.BOX)
gl = raster(sorted(glow, key=lambda t: t[1]), mw, mh, X0, X1, Z0, Z1)
g1 = np.asarray(gl.filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32); g2 = np.asarray(gl.filter(ImageFilter.GaussianBlur(5))).astype(np.float32)
bm = Image.new("L", (mw, mh)); 
hist, _, _ = np.histogram2d(cen[:, 1], cen[:, 0], bins=(mh // 8, mw // 8), range=((Z0, Z1), (X0, X1)), weights=np.minimum(area, 600) * np.minimum(height, 40))
urb = gaussian_filter(hist, 1.5); urb = np.asarray(Image.fromarray(np.clip(urb / np.percentile(urb, 97) * 255, 0, 255).astype(np.uint8)).resize((mw, mh), Image.BICUBIC))
G = np.clip(g1 * .75 + g2 * .9 + urb * .08, 0, 255).astype(np.uint8)
Image.merge("RGB", [wm, Image.fromarray(G), Image.fromarray(urb)]).save(f"{out}/mask.webp", quality=80, method=4)
print("mask", os.path.getsize(f"{out}/mask.webp"))

# ---------- ağaçlar ----------
lg, la = load("land", ["class"]); ug, ua = load("land_use", ["class", "names"])
trees = [(p.x, p.y, 1 if rng.random() < .35 else 0) for p, c in zip(lg, la["class"]) if c == "tree" and p.geom_type == "Point"]
def fill(g, dens, ty, cap=2500, grid=0):
    if g.geom_type not in ("Polygon", "MultiPolygon"): return
    g = g.intersection(AREA)
    if g.is_empty: return
    x0, z0, x1, z1 = g.bounds
    if grid:
        gr = max(grid, math.sqrt(g.area / cap)); X, Z = np.meshgrid(np.arange(x0, x1, gr), np.arange(z0, z1, gr)); P = np.c_[X.ravel(), Z.ravel()] + rng.normal(0, .5, (X.size, 2))
    else:
        n = int(min(g.area * dens, cap) * ((x1 - x0) * (z1 - z0)) / max(g.area, 1)); n = min(n, 40000)
        P = np.c_[rng.uniform(x0, x1, n), rng.uniform(z0, z1, n)]
    P = P[shapely.contains_xy(g, P[:, 0], P[:, 1])]
    for a, b in P: trees.append((a, b, int(rng.choice(ty))))
for g, c in zip(lg, la["class"]):
    if c in ("forest", "wood"): fill(g, 1 / 220, [2, 2, 0], 2500)
for g, c in zip(ug, ua["class"]):
    if c == "park": fill(g, 1 / 260, [0, 0, 1, 2], 1500)
    elif c == "cemetery": fill(g, 1 / 200, [2], 900)
    elif c == "orchard": fill(g, 0, [3], 900, 9)
    elif c in ("university", "hospital", "school"): fill(g, 1 / 700, [0, 2, 1], 900)
# Bahçe ve sokak ağaçları: uydu görüntüsünün yeşil olduğu şehir içi noktalara, bulvarların iki yanına
if os.path.exists(f"{tmp}/city.npy"):
    im = np.load(f"{tmp}/city.npy").astype(np.float32); ih, iw = im.shape[:2]
    green = gaussian_filter((im[..., 1] - im[..., 0]) / (im.sum(2) + 1), 1); dark = 1 - np.clip(im.mean(2) / 160, 0, 1)
    P = np.c_[rng.uniform(X0, X1, 1500000), rng.uniform(Z0, Z1, 1500000)]
    px = lambda a, w, h: a[((P[:, 1] - Z0) / (Z1 - Z0) * h).astype(int).clip(0, h - 1), ((P[:, 0] - X0) / (X1 - X0) * w).astype(int).clip(0, w - 1)]
    gr = np.clip(px(green, iw, ih) * 16 + .28, 0, 1) * (.35 + .65 * px(dark, iw, ih)); town = np.clip(px(urb, mw, mh) / 90., 0, 1)
    P = P[rng.random(len(P)) < np.minimum(gr * town * 4 + .2 * (town > .12), .5)]
    rtree = shapely.STRtree(rg); q = shapely.points(P); on = np.unique(rtree.query(q, "dwithin", distance=5.5)[0]); P = np.delete(P, on, 0)
    trees += [(a, b, int(t)) for (a, b), t in zip(P, rng.choice([0, 0, 0, 0, 3, 3, 2, 1], len(P)))]; print("bahçe ağacı", len(P))
    n0 = len(trees)
    for g, c in zip(rg, ra["class"]):
        if c not in ("primary", "secondary", "tertiary") or g.geom_type != "LineString": continue
        w = W[c][1] + 3.2; palm = rng.random() < .45; L = g.length
        for s in np.arange(6, L - 6, 13 if palm else 11):
            a, b = g.interpolate(s), g.interpolate(min(s + 2, L)); l = math.hypot(b.x - a.x, b.y - a.y) or 1
            for sd in (-1, 1):
                if rng.random() < .62: trees.append((a.x - (b.y - a.y) / l * w * sd, a.y + (b.x - a.x) / l * w * sd, 1 if palm else 0))
    c = np.array([t[:2] for t in trees[n0:]]); on = set(np.unique(rtree.query(shapely.points(c), "dwithin", distance=4.6)[0]) + n0)   # karşı şeride düşenler
    trees = [t for i, t in enumerate(trees) if i not in on]; print("cadde ağacı", len(trees) - n0)
T = np.array(trees); keep = (np.abs(T[:, 0]) < X1 - 50) & (T[:, 1] > Z0 + 50) & (T[:, 1] < Z1 - 50)
btree = shapely.STRtree(bg); pts = shapely.points(T[:, :2]); hit = np.unique(btree.query(pts, "within")[0]); keep[hit] = False
keep &= ~shapely.contains_xy(runway_zone.buffer(80), T[:, 0], T[:, 1])
wa_ = np.asarray(wm); keep &= wa_[((T[:, 1].clip(Z0, Z1 - 1) - Z0) / (Z1 - Z0) * mh).astype(int), ((T[:, 0].clip(X0, X1 - 1) - X0) / (X1 - X0) * mw).astype(int)] < 60
T = T[keep]; print("ağaç", len(T))
T = T[rng.permutation(len(T))]                          # uzakta ilk N ağaç çizilir
save("trees.bin", np.c_[T[:, 0] * 2, T[:, 1] * 2, T[:, 2]].round().astype("<i2").tobytes())

# ---------- örtü haritası: R çim/park, G tarla/bahçe, B toprak/moloz ----------
def cover(cl): return raster([(g, 255, 0) for t, a in ((ug, ua["class"]), (lg, la["class"])) for g, c in zip(t, a) if c in cl and g.geom_type in ("Polygon", "MultiPolygon")], 4096, 3270, X0, X1, Z0, Z1).filter(ImageFilter.GaussianBlur(.8))
Image.merge("RGB", [cover({"park", "cemetery", "grass", "garden", "pitch", "golf_course", "recreation_ground", "village_green", "university", "stadium"}), cover({"farmland", "orchard", "vineyard", "farm", "greenhouse_horticulture"}), cover({"construction", "brownfield", "landfill", "quarry", "bare_rock", "sand"})]).save(f"{out}/cover.webp", quality=60, method=4)
print("örtü", os.path.getsize(f"{out}/cover.webp"), collections.Counter(ua["class"]).most_common(14))

# ---------- isimler ----------
dg, da = load("divisions" if os.path.exists(f"{src}/divisions.parquet") else "division", ["subtype", "names"])
hoods, seen = [], set()
for g, n, s in zip(dg, da["names"], da["subtype"]):
    nm = (name(n) or "").replace(" Mahallesi", "").strip()
    if not nm or nm in seen or not AREA.contains(g.centroid) or nm in ("Adana", "Yeni", "Seyhan"): continue
    seen.add(nm); hoods.append([nm, round(g.centroid.x), round(g.centroid.y)])
pt = lambda a, b: [round((a - LON0) * KX), round((LAT0 - b) * KY)]
stad = [g for g, n in zip(ug, ua["names"]) if name(n) == "Yeni Adana Stadyumu"][0]
mr = np.asarray(stad.minimum_rotated_rectangle.exterior.coords)
e = mr[1:3] - mr[0:2]; l = np.hypot(*e.T); q = e[int(l.argmax())]
river = shapely.union_all([g for g, c in polys if c in ("river", "water") and g.area > 5e4])
tk = [(g, name(n)) for g, n in zip(rg, ra["names"]) if n and "Taş" in (name(n) or "") and "öprü" in name(n)]
print("Taşköprü adayları", [(n, [round(v) for v in g.bounds], round(g.length)) for g, n in tk][:8])
dams = [[[round(v, 1) for v in p] for p in g.simplify(2).exterior.coords[:-1]] for g, c in zip(ig, ia["class"]) if c == "dam" and g.geom_type == "Polygon"]
lm = [["Sabancı Merkez Camii", *pt(*MOSQUE)], ["Büyük Saat", *pt(*CLOCK)], ["Yeni Adana Stadyumu", round(stad.centroid.x), round(stad.centroid.y)],
      ["Seyhan Barajı", *pt(35.3365, 37.0382)], ["Merkez Park", 420, 447], ["Çukurova Üniversitesi", *pt(35.3591, 37.0512)], ["Taşköprü", *pt(35.3347, 36.9862)],
      ["Şakirpaşa Pisti", *pt(35.2804, 36.9821)], ["İncirlik Pisti", *pt(35.4260, 37.0021)], ["Sevgi Adası", *pt(35.3246, 37.0463)], ["M1 Adana", *pt(35.2423, 37.0179)], ["Ulu Cami", *pt(35.3309, 36.9849)],
      ["Adana Garı", *pt(35.31913, 37.0037)], ["Adana Kule", *pt(35.30273, 37.04763)], ["Varda Köprüsü", -31437, -27004]]
# Merkez Park: yürüyüş yolları ve havuzlar (Adana Garı ve Mimar Sinan Açık Hava Tiyatrosu landmarks.js'te elle modellenir)
ug, ua = load("land_use", ["class"]); park = max((g for g, c in zip(ug, ua["class"]) if c == "park"), key=lambda g: g.area); pk = park.buffer(3)
river = shapely.union_all([g for g, c in zip(wg, wa["class"]) if c in ("river", "water") and g.geom_type != "LineString" and g.area > 2e5])
sg, sa = load("segment", ["class"]); paths = []
for g, c in zip(sg, sa["class"]):
    if c not in ("footway", "path", "pedestrian", "cycleway", "steps") or not g.intersects(pk): continue
    g = g.intersection(pk).difference(river)
    for ln in getattr(g, "geoms", [g]):
        if ln.geom_type == "LineString" and ln.length > 15: paths.append([int(c in ("pedestrian", "cycleway"))] + [[round(x, 1), round(z, 1)] for x, z in shapely.get_coordinates(ln.simplify(.4))])
ponds = [[[round(x, 1), round(z, 1)] for x, z in g.exterior.coords[:-1]] for g in wg if g.geom_type == "Polygon" and g.area < 4000 and g.within(park.buffer(20))]
print("park", len(paths), "yol", len(ponds), "havuz")
json.dump(dict(park=dict(paths=paths, ponds=ponds), hoods=hoods, landmarks=lm, airports=air, dams=dams, mosques=[[round(v, 1) for v in m] for m in mosques],
               stadium=dict(x=stad.centroid.x, z=stad.centroid.y, l=float(l.max()), w=float(l.min()), rot=math.atan2(q[1], q[0]))),
          open(f"{out}/world.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("semt", len(hoods), "world.json", os.path.getsize(f"{out}/world.json"))
