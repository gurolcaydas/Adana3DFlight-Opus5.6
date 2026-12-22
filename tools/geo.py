"""Ortak koordinat tanımı. x: doğu(+), z: güney(+), metre. Başlangıç: 37.00N 35.33E"""
LON0, LAT0 = 35.33, 37.00
KX, KY = 89012.0, 110978.0          # 37. enlemde derece başına metre (WGS84)
X0, X1, Z0, Z1 = -12400, 12400, -11000, 8800   # ayrıntılı şehir alanı
R = 96000                            # uzak arazi yarı genişliği
CELL = 40                            # şehir yükseklik ızgarası (m)
TILE = 1000
def lon(x): return LON0 + x / KX
def lat(z): return LAT0 - z / KY

def grade(a):
    """L2A TCI koyudur: hafif gamma ve doygunluk (uint8 -> uint8)."""
    import numpy as np
    v = np.arange(256) / 255.0
    a = np.clip(np.clip(v * .98, 0, 1) ** .86 * 255, 0, 255).astype(np.uint8)[a].astype(np.int16)
    g = a.mean(2, keepdims=True).astype(np.int16)
    return np.clip(g + (a - g) * 11 // 10, 0, 255).astype(np.uint8)
