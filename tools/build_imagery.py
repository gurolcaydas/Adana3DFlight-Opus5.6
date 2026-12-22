"""Sentinel-2 (AWS sentinel-cogs) görüntüsü -> data/city.webp ve <geçici>/region.npy (denizi build_data.py boyar)
Kullanım: python tools/build_imagery.py <veri-klasörü> <geçici-klasör>"""
import sys, os, numpy as np, rasterio
from concurrent.futures import ThreadPoolExecutor
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__)); from geo import *
out, tmp = sys.argv[1:3]
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MAX_RETRY="4")
SC = ["XG/2026/7/S2A_36SXG_20260728_0_L2A", "YG/2026/7/S2B_36SYG_20260728_1_L2A",
      "XF/2026/7/S2A_36SXF_20260728_0_L2A", "YF/2026/7/S2B_36SYF_20260728_1_L2A"]
def read(scene, b, w, h):
    url = f"/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/36/S/{scene}/TCI.tif"
    with rasterio.open(url) as s, WarpedVRT(s, crs="EPSG:4326", transform=from_bounds(*b, w, h), width=w, height=h,
                                            resampling=Resampling.cubic, nodata=0) as v:
        return v.read().transpose(1, 2, 0)
def mosaic(x0, x1, z0, z1, w, h):
    b = (lon(x0), lat(z1), lon(x1), lat(z0))
    with ThreadPoolExecutor(4) as ex: ims = list(ex.map(lambda s: read(s, b, w, h), SC))
    # Batı (XG/XF) sahnelerini doğu ile ortak şeritte renk eşle, sonra yumuşak geçişle birleştir
    west, east = ims[0], ims[1]
    for base, extra in ((west, ims[2]), (east, ims[3])):
        hole = (base.max(2) == 0) & (extra.max(2) > 0); base[hole] = extra[hole]
    both = (west.max(2) > 0) & (east.max(2) > 0) & (west.max(2) < 200)
    both[int(h * .62):] = False                       # deniz parıltısı eşlemeyi bozmasın
    for c in range(3):
        a, b = west[..., c][both], east[..., c][both]
        k = b.std() / a.std(); o = b.mean() - k * a.mean()
        west[..., c] = np.clip(np.arange(256) * k + o, 1, 255).astype(np.uint8)[west[..., c]]
    we = (east.max(2) > 0).astype(np.float32)
    x = np.linspace(x0, x1, w, dtype=np.float32)
    ramp = np.clip((x + 5000) / 9000, 0, 1)[None, :] * we
    ramp[west.max(2) <= 1] = 1
    r = (ramp * 256).astype(np.uint16)[..., None]
    return ((west.astype(np.uint16) * (256 - r) + east.astype(np.uint16) * r) >> 8).astype(np.uint8)
for name, box, w, h, q in [("region", (-R, R, -R, R), 4096, 4096, 70), ("city", (X0, X1, Z0, Z1), 4096, 3270, 82)]:
    a = mosaic(*box, w, h); np.save(f"{tmp}/{name}.npy", a)
    Image.fromarray(grade(a)).save(f"{out}/{name}.webp", quality=q, method=4)
    print(name, a.shape, (a.max(2) == 0).mean(), os.path.getsize(f"{out}/{name}.webp"), flush=True)
