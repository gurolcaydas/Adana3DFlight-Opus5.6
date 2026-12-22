# Devir notu

- **Aç:** https://gurolcaydas.github.io/Adana3DFlight-Opus5.6/ veya `npm start`. Doğrudan tur: `?tour`. Son sürümden önceki oynanabilir sürüm: commit `75589af`.
- **Dayanak:** `Game.md` yöntemi: önce oyna, en zayıf anı bul, nedenini düzelt, aynı başlangıçtan iki farklı girdiyle dene.
- **Beş satır.** Hayal: Adana'nın üstünde, Seyhan'ı alçaktan izleyen pilot. Karar: gazı kısıp kapıya oturmak mı, hızlı girip +5 saniyeyi göze almak mı. İşaret: turuncu halka, uzaklık, yön oku, haritada çizgi, rekora göre fark. Dönüş: kaçan kapı turu durdurmaz, kaza son kapıya döndürür, R veya Enter hemen baştan başlatır. Kanıt: `test/tour.test.js` ve `test/smoke.mjs` içindeki `tourTest`.
- **Bulunan en zayıf an:** kolay modda burnu oynatınca uçak hızını yitiriyordu (Cessna 205'ten 88 km/sa'e, dalarken). Neden: hız, gecikmeli dikey hızı içeren toplamdan her adımda yeniden okunuyordu. Aynı üç saniyelik dalışta artık hızlanıyor.
- **İlk dene:** Cessna 172, Kolay, Seyhan Turu. Bilinen kaçırma: 2. kapının yanından geç (+5 saniye, tur sürer). Doğru tekrar: Enter, 12 kapı; tam gazla altın.
- **Bilinenler:** savaş jetlerinde altın, viraj öncesi gaz kısmayı ister. Gerçekçi modda tur gerçek oyuncuyla denenmedi, madalya süreleri kolay moda göre. Sesler kulakla dinlenmedi. Kare süresi gerçek telefonda ölçülmedi.
- **Ücretli üretim:** 0 dolar.
- **Sıradaki en iyi deneme:** oyunu ilk kez gören biri, açıklama almadan turu bitirebiliyor mu?
