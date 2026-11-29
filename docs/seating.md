# Bloklar, koltuklar ve 5 dakikalık tutma

## Kullanım

1. `npm run seed` altı yerleşim ve sekiz örnek etkinlik ekler: altısı koltuklu; yalnız
   Seramikle ilk temas ve Çağdaş bakışlar koltuk seçimsizdir. Eski boş, aktif ve gelecekteki
   seed demoları koltukluya dönüşür; kilitli/geçmiş kayıtlar korunarak raporlanır.
   **Demo: Bloklu spor buluşması** için A Blok 1000 TL, J Blok 500 TL, diğer bloklar 750 TL'dir.
2. Admin etkinlik formunda kategori ve **Koltuklu** katılım biçimini seçer.
3. Mekâna uygun şablon tüm yerleşimler arasından seçilir; her bloğa TL fiyatı ve bilet açıklaması girilir.
4. Kullanıcı blok planı veya Blok seç alanıyla bölüme geçer, istediği koltukları seçer.
5. **Koltukları 5 dakika tut** seçimi sunucuda ayırır. Görsel seçim tek başına tutma değildir.
6. Geri sayım içinde **Rezervasyonu tamamla** ile kesinleştirilir. Tutma ayrıca bırakılabilir.

Koltuk seçimsiz etkinlikte bilet adı/açıklaması/fiyat/kontenjan girilir. İki seçenek ve
beş bilet sınırları yoktur; adet pozitif tam sayı olmalı ve kontenjanı aşmamalıdır.
Gerçek ödeme/iade sağlayıcısı eklenmedi; mevcut para alınmış kabulü devam eder.

## Şablonlar

| Örnek kullanım | Şablon | Blok | Koltuk |
|---|---|---|---:|
| Müzik | Bölümlü konser salonu | A–F | 192 |
| Teknoloji | Konferans salonu | A–D | 96 |
| Sanat | Sanat söyleşisi salonu | A–C | 54 |
| Sahne | Tiyatro salonu | A–F | 144 |
| Atölye | Küçük grup atölyesi | A–D | 32 |
| Spor | Tribünlü spor alanı | A–J | 500 |

Tanımlar `server/src/infrastructure/mongo/template-fixtures.js` içindedir. Her blok
kimlik, ad, açıklama, sıra sayısı, sıra başına koltuk ve x/y konumundan oluşur.
`shared/seating.js` bu tanımdan `A-R1-S1` gibi benzersiz koltuk kimlikleri üretir.
Fiyat şablonda değil etkinliktedir. Bunlar gerçek mekânların resmi planları değildir.
Şablonun category alanı yalnız örnek kullanım etiketidir; kategori kısıtı değildir.
Aynı salon şablonu hem konser hem tiyatro veya başka bir kategoride kullanılabilir.
Etkinlik kategorisi değişince seçilen şablon, blok fiyatları ve açıklamalar sıfırlanmaz.
Serbest çizim editörü, gerçek stadyum veri entegrasyonu ve 3D kapsam dışında kalır.

## Veri modeli ve uyumluluk

- `SeatingTemplate`: örnek kullanım etiketi/sürüm/yerleşim; seed yalnız eksik key'leri ekler.
- `Event`: bookingMode (`quantity`/`assigned`), seatingPlan kopyası ve ticketTypes.
  Koltuklu modelde ticketTypes her bloğun fiyat/açıklama/kapasite/satılan adet kaydıdır;
  kapasite bloktaki koltuk sayısından hesaplanır. İstemci keyfi kapasite gönderemez.
- `SeatHold`: kullanıcı/etkinlik, koltuklar, fiyat kalemleri, expiresAt, revision ve durum.
- `SeatAllocation`: etkinlik+koltuk benzersiz; held veya reserved. Kullanıcı ve tutma/
  rezervasyon bağlantısı yalnız backend'de tutulur, genel müsaitlik API'sine sızmaz.
- `Reservation`: koltuklar, lineItems, holdId/holdRevision ve fiyat/açıklama snapshot'ları.

Eski etkinlikler quantity olarak okunur; eski rezervasyonlarda lineItems yoksa önceki
ticketTypeId/quantity üzerinden iptal edilir. Geçmiş kayıtlar silinmez veya yeniden fiyatlanmaz.
Şablon değişikliği mevcut etkinliğin kopyasını etkilemez. Admin düzenlemesi aynı kopyayı kullanır.

## Tutarlılık ve süre

- Süre sunucu clock'uyla ilk tutmada başlar, en fazla 5 dakikadır; etkinlik başlangıcını aşmaz.
- GET/yenileme ve aynı tutmanın seçim güncellemesi süreyi uzatmaz. Kullanıcı/etkinlik başına
  tek aktif tutma bulunur. Yeni seçimin tamamı alınamazsa önceki tutma aynen korunur.
- Süre dolmuş held kayıtları müsaitlik hesabına katılmaz. Yeni talep aynı koltuklardaki
  süresi dolmuş tahsisleri transaction içinde değiştirir. TTL/arka plan temizliği doğruluk
  mekanizması değildir; fiziksel olarak duran eski tutma kaydı koltuğu meşgul etmez.
- Hold alma, kesinleştirme, bırakma, admin düzenleme ve iptal aynı etkinlik belgesine
  yazar; eşzamanlı çakışmalar transaction retry'sıyla yeniden değerlendirilir.
- Kesinleştirme: tutma sahipliği/süre, blok sayımları, rezervasyon, tahsis ve tutma durumu
  tek transaction'dadır. Herhangi bir hata hepsini geri alır. Harici yan etki yoktur.
- Rezervasyon request key koruması sürer; aynı hold ikinci kez satılamaz.
- Revision 0'dan başlar ve seçim değiştikçe artar; aynı seçim/sıralama değişikliği artırmaz.
  Kesinleştirme beklenen holdRevision'ı transaction içinde kontrol eder. A1 tutma → diğer
  sekmede A2 → eski onay, 409 HOLD_CHANGED döndürür; A2 satılmaz. A1'e geri dönmek de
  eski revision'ı geçerli kılmaz. Başarısız tutma tüm değişiklikleri ve revision artışını geri alır.
  İstemci hata sonrası güncel tutmayı okur, seçimi temizler ve yeni açık onay gerektirir.
  Eski sürümsüz tutma 0 kabul edilir; geçmiş rezervasyonlar korunur. Önceden üretilmiş
  sürümsüz kesinleştirme istekleri kabul edilmez; sayfa yenilenmelidir.
- Kullanıcı iptalinde koltuklar ve blok sayımları bir kez iade edilir. Etkinlik iptali
  aktif tutmaları kapatır, tahsisleri kaldırır, satışları iptal edip iade bildirimi oluşturur.
- Başlangıç saatinden itibaren arşivleme satışları iptal etmez: reserved tahsisler ve
  satılan adetler korunur; yalnız held tahsisler temizlenir. İade bildirimi oluşmaz.
- Yalnız tutma bulunan ve rezervasyon geçmişi olmayan etkinlik silinince tutmalar da kapatılır.
- Rezervasyon geçmişi veya aktif tutma varken tarih/model/yerleşim/bilet adı/fiyat kilitlidir.
  Bilet açıklaması düzenlenebilir; önceki tutma ve rezervasyonun snapshot'ı korunur.

Listelerdeki reserved sayısı kesinleşmiş rezervasyonları gösterir; geçici tutulan
koltuklar ayrı müsaitlik ucunda görünür. Arayüz 10 saniyede bir, odağa dönüşte ve işlem
sonrasında yeniler. Kesin doğrulama her zaman backend transaction'ında yapılır.

## Fiyat sözleşmesi

`calculatePrice({lines:[{unitPriceMinor,quantity}],currency:'TRY'})` →
`{subtotalMinor,discountMinor,totalMinor,currency}`. Tam sayı kuruş; toplam güvenli integer
aralığında kalmalıdır. Aynı rezervasyonda farklı blok fiyatları desteklenir.

Örnek: A Blok iki koltuk × 1000 TL + J Blok bir koltuk × 500 TL = 2500 TL.
`services/seating.js` koltukları blok kalemlerine ayırır, `services/pricing.js` fiyatlar.
Fiyatlayıcıya yeni fonksiyon vererek indirim eklenebilir; süre/tahsis/HTTP kodu değişmez.

## Sınır ve alternatif

Mevcut küçük şablonlar için etkinlik belgesi üzerinden seri yazma basit ve denetlenebilir.
Gerçek stadyum trafiğinde tek belgeye yoğun yazma darboğaz olabilir. O aşamada blok bazında
kilitleme, envanter ayrıştırma ve yük testleri için etki analizi gerekir. Bugün DI container,
event bus, dış koltuk servisi veya yeni paket eklenmedi.
