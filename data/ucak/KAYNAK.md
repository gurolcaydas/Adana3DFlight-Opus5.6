# Uçak modellerinin kaynağı ve lisansı

Bu klasördeki uçak modelleri ve kaplamalar ile `tools/ucak/` içindeki dönüştürücü **GNU GPL sürüm 2** ile lisanslıdır (`COPYING`). Modeller [FlightGear](https://www.flightgear.org) projesinin uçaklarından uyarlanmıştır. Özgün dosyalar: [FGAddon](https://sourceforge.net/p/flightgear/fgaddon/HEAD/tree/trunk/Aircraft/) ve (Cessna için) [FGData](https://sourceforge.net/p/flightgear/fgdata/).

| Dosya | Özgün uçak | Yapanlar |
|---|---|---|
| `c172` | `c172p` | FlightGear c172p ekibi |
| `zirai` | `Dromader` | Pavel Cueto, Fernando Espinosa |
| `a320` | `A320-family` | Josh Davidson, Jonathan Redpath, merspieler, Matthew Maring, Thorsten Herrmann, Semir Gebran |
| `c47` | `Douglas-Dc3` | Emmanuel Baranger, PAF Team |
| `vecihi` | `Albatros-BII` | Emmanuel Baranger, Lester Boffo |
| `fokker` | `fkdr1` | Erik Hofman, Michael Selig, Ron Jensen |
| `spitfire` | `spitfireIX` | Detlef Faber |
| `mustang` | `p51d` | Jim Wilson, Hal V. Engel, Jon Berndt, onox |
| `f104` | `Lockheed-NF104A` | Emmanuel Baranger |
| `f4` | `McDonnell-F-4-Phantom` | Emmanuel Baranger, Paolo Amoroso, Manuel Ace |
| `f16` | `f16` | Erik Hofman, Nikolai V. Chr. ve f16 ekibi |
| `kaan` | `Lockheed-Martin-FA-22A-Raptor` | Fabrizio Fracaroli |

Pilot modelleri ve KAAN'ın lüleleri de yukarıdaki uçaklardan alındı.

## Yapılan değişiklikler (Aralık 2026)

- Modeller sıkıştırılmış ikili biçime çevrildi, iç ayrıntıların ve etiketlerin bir bölümü çıkarıldı, kaplamalar WebP yapıldı.
- C172, Dromader, A320, C-47, Spitfire, F-104, F-4 ve Vecihi'nin işaretleri Türk işaretleriyle değiştirildi. Kuyruk numaraları temsilidir.
- **Vecihi K-VI** gerçek bir K-VI modeli değildir: benzer yapıdaki Albatros B.II'nin kanat açıklığı küçültülüp yeniden boyanmış hâlidir.
- **KAAN** gerçek bir KAAN modeli değildir: benzer gövdeli F-22 modeli KAAN ölçülerine uzatıldı, yassı lüleler yuvarlak lülelerle değiştirildi, kokpit kemeri eklendi ve yeniden boyandı.

Yeniden üretmek için (Python, numpy, pillow):

```
python3 tools/ucak/indir.py /tmp/fgd                # c172p dosyaları ayrıca FGData'dan: Aircraft/c172p/Models
python3 -I tools/ucak/ek.py /tmp/fgd/kaan-ek.ac /tmp/fgd/Lockheed-Martin-FA-22A-Raptor/Models/Lockheed-Martin-FA-22A-Raptor.ac
python3 -I tools/ucak/conv.py /tmp/fgd data/ucak
```
