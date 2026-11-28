# Gelecek değişiklikler için etki analizi

Bu belge bir uygulama taahhüdü değildir; aşağıdaki özellikler MVP'ye eklenmemiştir.
Her yeni özellikten önce kapsam/iş kuralı belirsizlikleri, değişecek dosyalar, veri
göçü, testler ve alternatifler sunulur. Uygun olmayan soyutlama zorlanmaz; refaktör önerilir.

## Koltuklu rezervasyon

- Eklenecek/değişecek: koltuk planı, seçim ekranı, koltuk tahsisi repository'si,
  reservations servisi ve girdi doğrulaması. Bugünkü adet mantığı yeni modele göre refaktör edilir.
- Korunacak: auth, sahiplik kontrolü, hata zarfı, geçmiş ve mevcut adetli akış.
- Gelecekteki sözleşme: adetli `{ticketTypeId, quantity}` veya koltuklu `{seatIds}` seçimi;
  çıktı seçilen/tahsis edilen yerler ve fiyatlanacak adettir. `INVALID_SELECTION`,
  `SEAT_UNAVAILABLE`, `INSUFFICIENT_CAPACITY`; hatada kısmi tahsis yoktur.
- Veri/tutarlılık: etkinliğe model, rezervasyona seatIds; etkinlik+koltuk için tekil tahsis.
  Çok koltuklu işlem atomik olur. Geçici tutma süresi ayrıca kararlaştırılır.
- API: rezervasyon gövdesi model ayrımıyla genişler, müsaitlik uçları eklenir.
- Test: mevcut adet testleri; aynı koltuğa tek başarı, çoklu tahsiste tam rollback,
  iptal sonrası tekrar tahsis. Bugün koltuk interface'i veya envanter stratejisi yoktur.

## Fiyatlandırma/indirim

- Eklenecek/değişecek: fiyat fonksiyonu; yeni girdi varsa HTTP/form. Statik indirimde
  rezervasyon transaction/kontenjan/kayıt akışı korunur.
- Mevcut sözleşme: `{unitPriceMinor,quantity,currency}` →
  `{subtotalMinor,discountMinor,totalMinor,currency}`. Tam sayılar, nonnegative total,
  aynı para birimi. Geçersiz girdi `INVALID_PRICING_INPUT`.
- Veri: fiyat snapshot'ı zaten var; yeni kural kimliği/sürümü eklenebilir.
- Kullanım sınırı olan kupon yalnız fiyat fonksiyonu değildir: atomik kullanım sayacı,
  iptalde kullanım iadesi kararı ve yeni API girdisi gerekir.
- Test: standart fiyatlar, kuruş hassasiyeti, eski rezervasyon tutarının değişmemesi,
  yeni fiyatlayıcı ile aynı rezervasyon akışı. Örnek `server/tests/unit/rules.test.js`.
- Bedel: geniş girdi torbası veya kural motoru yok; kullanıcıya özel fiyat gerektiğinde
  fonksiyon girdisi onaylı refaktörle genişletilir.

## Ödeme ve dış bildirim

- Eklenecek/değişecek: ödeme başlatma, webhook, pending/paid/failed durumları,
  süreli rezervasyon, payment/refund kayıtları, sağlayıcı adaptörleri. Rezervasyon
  yaşam döngüsü değişir; mevcut servis dokunulmadan eklenebileceği iddia edilmez.
- Korunacak: etkinlik yönetimi, auth, fiyatlayıcı, geçmiş; ödemesiz akış testleri.
- Ödeme sözleşmesi: `{reservationId,amountMinor,currency,idempotencyKey}` → işlem
  kimliği ve durum. Reddedilme, geçici hata ve sonucu belirsiz timeout ayrı durumlar.
  Timeout başarısızlık sayılmaz; uzlaştırma gerekir. Webhook imzası doğrulanır.
- Bildirim sözleşmesi: alıcı, şablon, veri, dedup key → sağlayıcı gönderim kimliği ve
  kabul durumu. Kabul teslim demek değildir; geçici hata/geçersiz alıcı ayrılır.
- Tutarlılık: dış çağrılar DB transaction'ına alınmaz; o aşamada outbox, worker ve
  bounded retry önerilir. İade takibi, başarısız ödeme sonrası kapasite iadesi netleştirilir.
- API: ödeme başlatma, imzalı webhook, ödeme/iade durumu uçları; kayıt göçü gerekir.
- Test: çift webhook, tek tahsilat/iade, gecikmiş mesaj, belirsiz sonucun uzlaştırılması,
  bildirim hatasının rezervasyonu bozmaması, eski ödemesiz akışın korunması.
- Bugün: ödeme interface'i, event bus, outbox ve sağlayıcı sınıfları oluşturulmaz.

## Sunum: fiyatlayıcı değiştirme

1. `createReservationService` içindeki fiyatlayıcı çağrısını gösterin.
2. Standart quote sözleşmesini gösterin.
3. Unit testte 1000 kuruş indirimli fonksiyonun aynı servise verildiğini gösterin.
4. Servis, repository veya HTTP akışı değişmeden kaydedilen toplamın değiştiğini çalıştırın:

```sh
npm run test:unit -- -t "yeni fiyatlayıcı"
```

Bu sınırlı örnek yeni bir fiyat girdisi gerektirmeyen değişikliği gösterir; kupon,
koltuk ve ödeme için aynı değişmezlik iddiasında bulunmaz.
