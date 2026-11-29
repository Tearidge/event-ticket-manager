# Gelecek değişiklikler için etki analizi

Koltuklu rezervasyon ve blok fiyatlandırması uygulandı; aşağıda sonuçları ve gelecekteki
ödeme/bildirim değişikliklerinin etkileri ayrılmıştır.
Her yeni özellikten önce kapsam/iş kuralı belirsizlikleri, değişecek dosyalar, veri
göçü, testler ve alternatifler sunulur. Uygun olmayan soyutlama zorlanmaz; refaktör önerilir.

## Koltuklu rezervasyon — uygulandı

- Eklendi: `services/seating.js`, şablon/tutma/tahsis repository yetenekleri, SVG blok
  planı ve koltuk seçimi. Rezervasyon servisi quantity ve assigned akışlarını açıkça ayırır.
- Korundu: auth, sahiplik, hata zarfı, geçmiş, bildirim ve mevcut adetli rezervasyonlar.
- Sözleşme: tutma `{seatIds}` → 5 dakika geçerli quote ve revision;
  kesinleştirme `{eventId,holdId,holdRevision}`.
  Adetli `{eventId,ticketTypeId,quantity}` devam eder. Hatalar `INVALID_SELECTION`,
  `SEAT_UNAVAILABLE`, `HOLD_EXPIRED`, `HOLD_CHANGED`; kısmi tahsis yoktur.
- Tutarlılık: unique etkinlik+koltuk, transaction ve etkinliğe ortak yazma; son adım
  hatasında rollback, süre dolunca temizlik beklemeden yeniden tahsis.
- Gerçek testler: `server/tests/integration/seating.test.js`, `e2e/flows.spec.js`.
- Ayrıntı ve sınırlar: [Koltuk ve tutma modeli](../seating.md). Gerçek stadyum trafiği
  veya serbest yerleşim editörü istendiğinde yeniden etki analizi gerekir.

## Fiyatlandırma/indirim

Rezervasyon türleri mevcut serviste quantity/assigned dallarıyla ayrılır. Üçüncü tür
eklemek bu servisi ve doğrulamayı değiştirmeyi gerektirir; tür ekleme açısından OCP
iddiası yoktur. Çalışan iki akış sırf desen kullanmak için stratejilere bölünmemiştir.
OCP örneği aşağıdaki dışarıdan verilen fiyatlandırma fonksiyonudur.

- Eklenecek/değişecek: fiyat fonksiyonu; yeni girdi varsa HTTP/form. Statik indirimde
  rezervasyon transaction/kontenjan/kayıt akışı korunur.
- Mevcut sözleşme: `{lines:[{unitPriceMinor,quantity}],currency}` →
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
  payment/refund kayıtları, sağlayıcı adaptörleri. Mevcut 5 dakikalık tutma ödeme
  sonucuyla koordine edilmelidir. Rezervasyon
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

Bu sınırlı örnek yeni bir fiyat girdisi gerektirmeyen değişikliği gösterir; kupon ve
ödeme için aynı değişmezlik iddiasında bulunmaz. Blok kalemleri için aynı genişletme
örneği `server/tests/unit/seating.test.js` içinde de çalıştırılır.
