# Adana 3D Uçuş

Three.js ile tarayıcıda çalışan, üyeliksiz uçuş simülatörü. Şehir gerçek veriden kurulur: yaklaşık 165 bin bina, 58 bin yol parçası, Seyhan Nehri ve baraj gölü, Toroslar'dan Akdeniz'e uzanan arazi.

- **Uçaklar (12):** Cessna 172, M-18 Dromader (ilaçlama), Airbus A320, C-47 Dakota; tarihî Vecihi K-VI, Fokker Dr.I, Spitfire Mk IX, P-51D Mustang; savaş jetleri F-104, F-4E Phantom II, F-16, KAAN. Silah yoktur.
- **Zaman:** gündüz, gün batımı, gece; duraklatınca saat elle seçilir
- **Hava:** açık, bulutlu, sisli, yağmurlu; hafif veya kuvvetli rüzgâr
- **Canlı şehir:** trafik, trenler, Seyhan'da ve baraj gölünde tekneler, havada başka uçaklar
- **Tekrar ve fotoğraf:** son dört dakikayı sinematik kameralarla izle, video kaydet, fotoğraf çek
- **Dinamik:** Kolay (kendini düzeltir) / Gerçekçi (perdövites, flap, iniş takımı, sert iniş)
- **Başlangıç:** havada, Şakirpaşa pisti, İncirlik pisti veya Varda Köprüsü. Haritadan (M) istediğin noktaya geçebilirsin.

## Seyhan Turu

Nehir boyunca süreli kapı parkuru; menüden, duraklatma ekranından veya `?tour` ile başlar. Kaçan kapı 5 saniye ekler, kaza son kapıya döndürür, R baştan başlatır. En iyi süre uçak ve uçuş moduna göre yalnızca tarayıcıda saklanır. Savaş jetleri ve A320 daha geniş virajlı bir parkur uçar. Serbest uçuş değişmedi.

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
| ← / → | yatış | N | gündüz, gün batımı, gece |
| W / S | gaz | M | harita, ışınlanma |
| A / D | pedal | X | duman / ilaçlama |
| Boşluk | fren | R | yeniden başla |
| F, G | flap, iniş takımı | Esc | duraklat, ayarlar |
| T | uçuşu tekrar izle | O | fotoğraf modu |

Telefonda ekran kumandası, bilgisayarda oyun kolu da çalışır. Adres seçenekleri: `?plane=f16&time=dusk&weather=rain&wind=strong&mode=real&start=varda&q=high`; `hour=6.5` saati doğrudan verir.

## Kod

| Dosya | Görev |
|---|---|
| `src/physics.js`, `src/specs.js` | uçuş dinamiği ve uçak verileri (Three.js'ten bağımsız) |
| `src/world.js`, `src/shaders.js`, `src/worker.js` | şehir, arazi, ışık; geometri arka planda kurulur |
| `src/detail.js` | uçağın yakınındaki balkon, klima, güneş enerjisi, park etmiş araçlar |
| `src/weather.js` | güneşin yeri, gökyüzü renkleri, hava durumu, rüzgâr |
| `src/life.js`, `src/varda.js` | trafik, tren, tekne ve uçaklar; Varda Köprüsü ve vadisi |
| `src/tour.js`, `src/gates.js` | Seyhan Turu: kurallar ve süreler, halkaların çizimi |
| `src/replay.js` | uçuş kaydı, tekrar kameraları, fotoğraf ve video |
| `src/post.js` | HDR, parlama (bloom) ve ton eşleme |
| `src/ucak.js`, `src/planes.js`, `data/ucak/` | uçak modelleri: yükleme, menteşeler, boya, pervane, art yakıcı |
| `src/landmarks.js`, `src/cockpit.js` | simge yapılar ve kokpit |
| `src/hud.js`, `src/input.js`, `src/audio.js`, `src/main.js` | göstergeler, kumanda, ses, akış |
| `tools/` | veriyi yeniden üreten betikler |

Test: `npm test` (fizik), `npm run test:browser` (Playwright).

Veriyi yenilemek (`data/*.bin` dosyaları gzip'li ikili veridir):

```
python3 -m venv .venv && .venv/bin/pip install pyarrow shapely numpy scipy pillow rasterio
.venv/bin/python tools/fetch_overture.py /tmp/ov
.venv/bin/python tools/build_imagery.py data /tmp
.venv/bin/python tools/build_data.py /tmp/ov data /tmp
.venv/bin/python tools/build_varda.py /tmp/ov_varda data /tmp   # Hacıkırı çevresinin Overture verisi
```

## Gerçeklik sınırları

- Bina tabanları gerçek. Yüksekliklerin 910'u haritada kayıtlı; merkezde (35.316-35.364 D, 36.961-37.009 K) yaklaşık 12 bin bina uydu stereo çiftinden ölçüldü, haritada olmayan yaklaşık 190 yüksek blok aynı yolla eklendi. Batı ve kuzeyde (Çukurova dahil) 17 bin binanın yüksekliği Sentinel-2 kış görüntülerindeki gölge boyundan **hesaplandı** (`tools/heights_shadow.json`): bilinen binalarla karşılaştırınca ortalama hata 7-8 m, sık kule kümelerinde yükseklik düşük çıkabilir. Kalanı semt, taban alanı ve komşu binalardan **tahmin** edilir.
- `tools/heights.json`: ölçülen yükseklikler, eklenen bloklar, elle modellenen Hilton ve Sheraton. Ölçümde Maxar Open Data (17 Ekim 2022, CC BY-NC 4.0) kullanıldı; görüntünün kendisi depoda yok. **Ticari kullanımdan önce bu lisansı denetleyin.**
- Cepheler, balkonlar, çatıdaki güneş enerjisi sistemleri ve park etmiş araçlar temsilidir; ağaçların bir kısmı uydu görüntüsündeki yeşilliğe göre yerleştirilir. Sabancı Merkez Camii, Taşköprü, Büyük Saat, Yeni Adana Stadyumu, Adana Garı, Merkez Park ve Varda Köprüsü ayrıca modellenmiştir. Varda vadisi, arazi verisinde görünmediği için köprünün bilinen 98 m yüksekliğine göre oyulmuştur. Trafik, tekne, tren ve diğer uçaklar canlı veri değildir.
- Uçakların ölçü, ağırlık ve motor gücü gerçeğe yakındır; aerodinamik katsayılar, boyamalar ve kuyruk numaraları temsilidir. Hazır modeli bulunmayan Vecihi K-VI, Albatros B.II'den; KAAN, F-22'den uyarlanmıştır. KAAN'ın ağırlığı açık kaynak tahminidir.
- Seyrüsefer veya uçuş eğitimi için kullanılamaz.

## Kaynaklar

- Bina, yol, su, alan: © OpenStreetMap katkıcıları, Microsoft; [Overture Maps](https://overturemaps.org) 2026-12-16.0 sürümü ([ODbL](https://opendatacommons.org/licenses/odbl/))
- Görüntü: değiştirilmiş Copernicus Sentinel-2 verisi, 28 Temmuz 2026; gölge ölçümü için kış ve yaz görüntüleri
- Yükseklik: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (SRTM ve diğerleri)
- Uçak modelleri: [FlightGear](https://www.flightgear.org) uçaklarından uyarlandı, **GPL sürüm 2**. Yapanlar ve değişiklikler: [`data/ucak/KAYNAK.md`](data/ucak/KAYNAK.md)
- [three.js](https://threejs.org) (MIT), [earcut](https://github.com/mapbox/earcut) (ISC), [Archivo](https://github.com/Omnibus-Type/Archivo) (OFL)
