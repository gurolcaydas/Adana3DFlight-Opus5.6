# Adana 3D Uçuş

Three.js ile tarayıcıda çalışan, üyeliksiz uçuş simülatörü. Şehir gerçek veriden kurulur: yaklaşık 165 bin bina, 58 bin yol parçası, Seyhan Nehri ve baraj gölü, Toroslar'dan Akdeniz'e uzanan arazi.

- **Uçaklar:** Cessna 172, Zirai 502 (ilaçlama), Airbus A320, F-16
- **Zaman:** gündüz / gece
- **Dinamik:** Kolay (kendini düzeltir) / Gerçekçi (perdövites, flap, iniş takımı, sert iniş)
- **Başlangıç:** havada, Şakirpaşa pisti veya İncirlik pisti. Haritadan (M) istediğin noktaya geçebilirsin.

## Çalıştırma

Derleme adımı yoktur; klasörü herhangi bir statik sunucu yayınlayabilir.

```
python3 -m http.server 8080     # http://localhost:8080
```

GitHub Pages: Settings → Pages → Deploy from a branch → kök klasör (`/`).

## Tuşlar

| Tuş | İşlev | Tuş | İşlev |
|---|---|---|---|
| ↓ / ↑ | burnu kaldır / indir | C | kamera |
| ← / → | yatış | N | gece / gündüz |
| W / S | gaz | M | harita, ışınlanma |
| A / D | pedal | X | duman / ilaçlama |
| Boşluk | fren | R | yeniden başla |
| F, G | flap, iniş takımı | Esc | duraklat, ayarlar |

Telefonda ekran kumandası, bilgisayarda oyun kolu da çalışır. Adres seçenekleri: `?plane=f16&time=night&mode=real&start=incirlik&q=high`.

## Kod

| Dosya | Görev |
|---|---|
| `src/physics.js`, `src/specs.js` | uçuş dinamiği ve uçak verileri (Three.js'ten bağımsız) |
| `src/world.js`, `src/shaders.js`, `src/worker.js` | şehir, arazi, ışık; geometri arka planda kurulur |
| `src/detail.js` | uçağın yakınındaki balkon, klima, güneş enerjisi, park etmiş araçlar |
| `src/post.js` | HDR, parlama (bloom) ve ton eşleme |
| `src/landmarks.js`, `src/planes.js`, `src/cockpit.js` | simge yapılar, uçak modelleri ve kokpit |
| `src/hud.js`, `src/input.js`, `src/audio.js`, `src/main.js` | göstergeler, kumanda, ses, akış |
| `tools/` | veriyi yeniden üreten betikler |

Test: `npm test` (fizik), `npm run test:browser` (Playwright).

Veriyi yenilemek (`data/*.bin` dosyaları gzip'li ikili veridir):

```
python3 -m venv .venv && .venv/bin/pip install pyarrow shapely numpy scipy pillow rasterio
.venv/bin/python tools/fetch_overture.py /tmp/ov
.venv/bin/python tools/build_imagery.py data /tmp
.venv/bin/python tools/build_data.py /tmp/ov data /tmp
```

## Gerçeklik sınırları

- Bina tabanları gerçek. Yüksekliklerin 910'u haritada kayıtlı; merkezde (35.316-35.364 D, 36.961-37.009 K) yaklaşık 12 bin bina uydu stereo çiftinden ölçüldü, haritada olmayan yaklaşık 190 yüksek blok aynı yolla eklendi. Kalanı semt, taban alanı ve komşu binalardan **tahmin** edilir.
- `tools/heights.json`: ölçülen yükseklikler, eklenen bloklar, elle modellenen Hilton ve Sheraton. Ölçümde Maxar Open Data (17 Ekim 2022, CC BY-NC 4.0) kullanıldı; görüntünün kendisi depoda yok. **Ticari kullanımdan önce bu lisansı denetleyin.**
- Cepheler, balkonlar, çatıdaki güneş enerjisi sistemleri ve park etmiş araçlar temsilidir; ağaçların bir kısmı uydu görüntüsündeki yeşilliğe göre yerleştirilir. Sabancı Merkez Camii, Taşköprü, Büyük Saat ve Yeni Adana Stadyumu ayrıca modellenmiştir.
- Seyrüsefer veya uçuş eğitimi için kullanılamaz.

## Kaynaklar

- Bina, yol, su, alan: © OpenStreetMap katkıcıları, Microsoft; [Overture Maps](https://overturemaps.org) 2026-12-16.0 sürümü ([ODbL](https://opendatacommons.org/licenses/odbl/))
- Görüntü: değiştirilmiş Copernicus Sentinel-2 verisi, 28 Temmuz 2026
- Yükseklik: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (SRTM ve diğerleri)
- [three.js](https://threejs.org) (MIT), [earcut](https://github.com/mapbox/earcut) (ISC), [Archivo](https://github.com/Omnibus-Type/Archivo) (OFL)
