"""Varda Köprüsü (Hacıkırı) çevresi: 6 x 6 km ayrıntılı arazi, uydu görüntüsü, çam ağaçları ve demiryolu.
Kullanım: python tools/build_varda.py <overture-klasörü> <veri-klasörü> <geçici-klasör>
Önce tools/fetch_overture.py içindeki sınırlarla değil, 34.94 37.215 35.02 37.275 kutusuyla indirilmiş veri gerekir."""
import sys, os, gzip, math, struct, urllib.request
import numpy as np, shapely, pyarrow.parquet as pq, rasterio
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from geo import *
src, out, tmp = sys.argv[1:4]
CX, CZ, HALF, STEP = -31437, -27004, 3000, 12.5          # merkez köprünün ortası
N = int(2 * HALF / STEP) + 1; rng = np.random.default_rng(4)
def dem(z, X, Z):
    n = 2 ** z; tx = lambda lo: (lo + 180) / 360 * n; ty = lambda la: (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * n
    a, b, c, d = int(tx(lon(X.min()))), int(tx(lon(X.max()))), int(ty(lat(Z.min()))), int(ty(lat(Z.max())))
    M = np.zeros(((d - c + 1) * 256, (b - a + 1) * 256), np.float32)
    for i in range(a, b + 1):
        for j in range(c, d + 1):
            f = f"{tmp}/dem_{z}_{i}_{j}.png"
            if not os.path.exists(f): open(f, "wb").write(urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{i}/{j}.png").read())
            p = np.asarray(Image.open(f).convert("RGB")).astype(np.float32); M[(j - c) * 256:(j - c + 1) * 256, (i - a) * 256:(i - a + 1) * 256] = p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
    return map_coordinates(M, [(ty(lat(Z)) - c) * 256 - .5, (tx(lon(X)) - a) * 256 - .5], order=1, mode="nearest")
ax = np.arange(N) * STEP - HALF; gx, gz = np.meshgrid(ax + CX, ax + CZ); H = gaussian_filter(dem(12, gx, gz), 1.4)
at = lambda x, z: map_coordinates(H, [(np.atleast_1d(z) - CZ + HALF) / STEP, (np.atleast_1d(x) - CX + HALF) / STEP], order=1, mode="nearest")

# ---------- demiryolu: köprüden geçen ana hat ----------
seg = pq.read_table(f"{src}/segment.parquet").to_pylist()
L = [shapely.transform(shapely.from_wkb(b["geometry"]), lambda c: np.c_[(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY]) for b in seg if b["subtype"] == "rail" and (b["names"] or {}).get("primary")]
main = shapely.line_merge(shapely.union_all(L)); main = max(getattr(main, "geoms", [main]), key=lambda g: -g.distance(shapely.Point(CX, CZ)))
q = shapely.get_coordinates(shapely.segmentize(main.intersection(shapely.box(CX - 2600, CZ - 2600, CX + 2600, CZ + 2600)), 12)); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
y = gaussian_filter1d(at(q[:, 0], q[:, 1]), 22, mode="nearest"); BR = (np.abs(q[:, 1] - CZ) < 90) & (np.abs(q[:, 0] - CX) < 60); i0, i1 = np.where(BR)[0][[0, -1]]
# SRTM boğazı örtük verir. Köprü 98 m yüksekliktedir: tabliye iki yamacın düzeyinde, taban onun 98 m altında olmalı
lvl = float(at(CX, CZ - 190)[0] + at(CX, CZ + 190)[0]) / 2 + 2; sl = 0.012
want = lvl + (CZ - q[:, 1]) * sl; w = np.clip(1 - np.maximum(np.maximum(i0 - np.arange(len(q)), np.arange(len(q)) - i1), 0) / 45, 0, 1); w = w * w * (3 - 2 * w); y = y * (1 - w) + want * w
dx, dz = gx - CX, gz - CZ; floor = lvl - 98 + np.where(dx < 0, -dx * .22, -dx * .03); zc = np.where(dx < 0, -dx * .02, dx * .05); V = floor + np.maximum(np.abs(dz - zc) - 7, 0) * (1.12 + .25 * np.sin(dx * .021) * (np.abs(dx) > 40)); k = np.clip((620 - np.abs(dx)) / 250, 0, 1)
H = H * (1 - k) + np.minimum(H, V) * k
d, i = cKDTree(q).query(np.c_[gx.ravel(), gz.ravel()]); d = d.reshape(H.shape); i = i.reshape(H.shape); on = ~((i > i0) & (i < i1)); b = np.clip((55 - d) / 45, 0, 1) * on; b = b * b * (3 - 2 * b); H = H * (1 - b) + (y[i] - .6) * b
print("tabliye", round(float(y[(i0 + i1) // 2]), 1), "taban", round(float(at(CX, CZ)[0]), 1), "hat", len(q))

# ---------- görüntü, ağaç, köy evleri ----------
u = "/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/36/S/XG/2026/7/S2A_36SXG_20260728_0_L2A/TCI.tif"
with rasterio.open(u) as f, WarpedVRT(f, crs="EPSG:4326", transform=from_bounds(lon(CX - HALF), lat(CZ + HALF), lon(CX + HALF), lat(CZ - HALF), 1000, 1000), width=1000, height=1000, resampling=Resampling.cubic) as v: im = grade(v.read().transpose(1, 2, 0))
Image.fromarray(im).save(f"{out}/varda.webp", quality=80, method=6); f = im.astype(np.float32); f = np.stack([gaussian_filter(f[..., c], .8) for c in range(3)], -1); lum = f.mean(2); green = np.clip((f[..., 1] - f[..., 0]) / 18, 0, 1) * np.clip((100 - lum) / 40, 0, 1)
P = np.c_[rng.uniform(-2700, 2700, 260000), rng.uniform(-2700, 2700, 260000)]; r = np.hypot(*P.T); p = green[((P[:, 1] + HALF) / 6).astype(int), ((P[:, 0] + HALF) / 6).astype(int)]
D = cKDTree(q).query(P + [CX, CZ])[0]; T = P[(rng.random(len(P)) < p * np.clip(1.25 - r / 2600, .12, 1)) & (D > 11)][:26000]
B = []
for a in pq.read_table(f"{src}/building.parquet", columns=["geometry"]).to_pylist():
    g = shapely.transform(shapely.from_wkb(a["geometry"]), lambda c: np.c_[(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KY]); c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g))
    if max(abs(g.centroid.x - CX), abs(g.centroid.y - CZ)) > 2800 or len(c) < 5: continue
    e = c[1] - c[0], c[2] - c[1]; l = [np.hypot(*v) for v in e]; m = int(l[1] > l[0]); B.append((g.centroid.x - CX, g.centroid.y - CZ, l[m], l[1 - m], math.atan2(e[m][1], e[m][0]) * 1000))
I = lambda a: np.round(np.asarray(a)).astype("<i2").tobytes()
b = struct.pack("<iiiiiiii", CX, CZ, HALF, N, len(q), i0, i1, len(T)) + struct.pack("<ii", len(B), 0) + I(H * 10) + I(np.c_[(q - [CX, CZ]) * 10, y * 10]) + I(T * 10) + I(np.array(B) * [10, 10, 10, 10, 1])
open(f"{out}/varda.bin", "wb").write(gzip.compress(b, 9, mtime=0)); print("ağaç", len(T), "ev", len(B), os.path.getsize(f"{out}/varda.bin"), os.path.getsize(f"{out}/varda.webp"))
