# Demo görselleri

## Arayüz görünümü

Arama filtreleri, zeminden ayrılan beyaz kart ve hafif gölgeyle sunulur; mobilde açılır.
Kartlardaki Detayları gör kontrolü, Ara düğmesiyle aynı mavi gradyanı kullanır.

## Görsel kaynakları ve davranış

Demo kapakları aşağıdaki Pexels fotoğraflarının HTTPS CDN URL'lerinden yüklenir.
Görseller temsilidir; gerçek mekânı veya belirli bir etkinliğin katılımcılarını gösterdiği
iddia edilmez. [Pexels lisansı](https://www.pexels.com/license/).

| Demo | Fotoğraf kaynağı |
|---|---|
| Şehrin ritmi: caz gecesi | [Saksafon performansı](https://www.pexels.com/photo/man-playing-saxophone-613813/) |
| Yazılımın yarını | [Konferans](https://www.pexels.com/photo/interactive-workshop-in-modern-conference-room-28683737/) |
| Seramikle ilk temas | [Çömlek yapımı](https://www.pexels.com/photo/hands-molding-a-brown-clay-4627307/) |
| Bir kış akşamı | [Tiyatro perdesi](https://www.pexels.com/photo/red-theater-curtain-drapes-on-stage-35962860/) |
| Çağdaş bakışlar | [Sanat galerisi](https://www.pexels.com/photo/photo-of-a-room-full-of-paintings-in-an-art-gallery-14595876/) |
| Akustik buluşmalar | [Akustik gitar](https://www.pexels.com/photo/a-person-playing-the-acoustic-guitar-in-a-performance-with-a-band-10423281/) |
| Tribünde buluşalım | [Stadyum](https://www.pexels.com/photo/modern-stadium-interior-with-soccer-field-34170099/) |
| Demo: Bloklu spor buluşması | [Tribün ve saha](https://www.pexels.com/photo/empty-stadium-seats-overlooking-soccer-field-28824213/) |

URL eşleştirmeleri `server/src/infrastructure/mongo/demo-images.js` içindedir; 1200 px
genişlikte sıkıştırılmış görsel istenir. Seed'in görsel ekleme adımı yalnız eşleşen demo başlığının eksik görselini
tamamlar; yüklenen dosyayı, mevcut URL'yi, bilet fiyatını veya rezervasyonu değiştirmez.
Demo URL'si `Event.image.url` alanındadır; dosya yükleme aynı image alanını değiştirir,
görsel kaldırma null yapar. Seed tekrar çalıştırılırsa demosunun eksik görselini yeniden ekler.
Admin formuna genel URL girme veya backend'in harici dosya indirmesi eklenmemiştir.
CSP yalnız `images.pexels.com` için ek görsel izni verir. URL ulaşılamazsa kategori çizimi
gösterilir; kaynak hizmete/internete erişim gerekir.

Rezervasyon kartı etkinliğin **güncel** kapağını gösterir; rezervasyon anındaki görselin
kopyası tutulmaz. Dosya görselleri sahiplik kontrolü yapan `/api/me/reservations/:id/image`
ucundan gelir; iptal edilmiş etkinlikte de yalnız rezervasyon sahibi bu yoldan erişebilir.
Demo URL'leri zaten public stok görsellerdir. Kaldırılmış veya görselsiz kayıtlar kategori
çizimine döner; fiyat/koltuk snapshot'ları bu görsel değişikliğinden etkilenmez.
