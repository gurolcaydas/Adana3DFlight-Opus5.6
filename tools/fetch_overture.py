"""Overture Maps verisinden Adana alanını indirir (GeoParquet -> yerel parquet).
Kullanım: python tools/fetch_overture.py <çıktı-klasörü> [sürüm]
"""
import os, sys, time
from urllib.parse import urlparse
import pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq
from pyarrow.fs import S3FileSystem

W, S, E, N = 35.19, 36.92, 35.47, 37.10
out = sys.argv[1]; release = sys.argv[2] if len(sys.argv) > 2 else "2026-12-16.0"
kw = {"anonymous": True, "region": "us-west-2"}
if os.environ.get("HTTPS_PROXY"):
    p = urlparse(os.environ["HTTPS_PROXY"])
    kw["proxy_options"] = {"scheme": p.scheme, "host": p.hostname, "port": p.port}
if os.environ.get("SSL_CERT_FILE"):
    kw["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
fs = S3FileSystem(**kw)
os.makedirs(out, exist_ok=True)
f = (pc.field("bbox", "xmin") < E) & (pc.field("bbox", "xmax") > W) & \
    (pc.field("bbox", "ymin") < N) & (pc.field("bbox", "ymax") > S)
for theme, typ in [("buildings", "building"), ("transportation", "segment"), ("base", "water"),
                   ("base", "land_use"), ("base", "infrastructure"), ("base", "land"), ("places", "place"),
                   ("divisions", "division")]:
    t = time.time()
    d = ds.dataset(f"overturemaps-us-west-2/release/{release}/theme={theme}/type={typ}/", filesystem=fs, format="parquet")
    tab = d.to_table(filter=f)
    pq.write_table(tab, f"{out}/{typ}.parquet")
    print(typ, tab.num_rows, f"{time.time()-t:.0f}s", flush=True)
