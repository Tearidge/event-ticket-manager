# API

Base URL: `/api`. JSON gövdeleri, aynı origin cookie oturumu. Başarılı okumalar 200,
oluşturma 201, çıkış 204. Hatalar `{error:{code,message,fields?}}` biçiminde.

Kayıt kimlikleri mevcut API sözleşmesinde 24 hexadecimal karakterli ObjectId
metinleridir; biçimde büyük/küçük harf kabul edilir. Geçersiz biçim HTTP katmanında
400 VALIDATION_ERROR ve fields ile reddedilir; biçimi geçerli fakat bulunamayan kayıt
404 NOT_FOUND döndürür. Repository string kimlik sözleşmesi keyfi biçim desteği değildir.
Hata durumunu HTTP katmanı uygulama kodundan eşler; servis ve Mongo hatası HTTP durumu taşımaz.

Durumlar: 400 doğrulama, 401 giriş gerekli/hatalı giriş, 403 yetki/CSRF,
404 bulunamadı veya kullanıcıya ait değil, 409 iş kuralı çakışması, 429 giriş sınırı.
Beklenmeyen hatalarda 500; stack, parola veya DB ayrıntısı gönderilmez.

## Oturum

Önce `GET /auth/csrf` ile token ve cookie alın. Değişiklik yapan her istekte
`x-csrf-token` gönderin. Giriş/kayıt session ID ve token'ı yeniler; yanıttaki
`csrfToken` bundan sonraki isteklerde kullanılmalıdır. POST logout sonrası yeniden token alın.
Browser Origin değeri `APP_ORIGIN` ile eşleşmelidir. HttpOnly cookie JS tarafından okunmaz.

| Metot/yol | Erişim | Girdi/sonuç |
|---|---|---|
| GET `/health` | Herkes | `{status:"ok"}` |
| GET `/auth/csrf` | Herkes | `{token}` ve session cookie |
| POST `/auth/register` | Herkes | `{name,email,password}` → `{user,csrfToken}` |
| POST `/auth/login` | Herkes | `{email,password}` → `{user,csrfToken}` |
| POST `/auth/logout` | Oturum | 204 |
| GET `/auth/me` | Herkes | `{user}`; anonimse null |
| PATCH `/auth/profile` | Oturum | `{name,email,currentPassword?}` → `{user,csrfToken?}` |
| PATCH `/auth/password` | Oturum | `{currentPassword,newPassword,confirmPassword}` → `{user,csrfToken}` |

Rol girdisi kabul edilmez. Kayıt rolü user'dır. Parola 10–128 karakter; admin seed ile oluşturulur.

Profilde ad 2–80 karakterdir; e-posta normalize edilir. E-posta değişiyorsa mevcut şifre
zorunludur; yalnız ad değişiyorsa gerekmez. Şifre değişikliğinde mevcut şifre doğrulanır,
yeni şifre 10–128 karakter ve tekrarıyla aynı olmalıdır. Gövdede belirtilenler dışındaki
alanlar (id, role, passwordHash, authVersion dahil) reddedilir. Yalnız oturum sahibi güncellenir.
Yanıttaki user yalnız `{id,name,email,role}` içerir.

E-posta/şifre değişikliği kullanıcı oturum sürümünü artırır. İşlem yapan oturumun cookie'si
ve CSRF token'ı yenilenir; diğer oturumlar sonraki API isteğinde anonim olur. `/auth/me`
null, korumalı uçlar 401 döndürür. Ad değişikliğinde token ve diğer oturumlar korunur.
Bu iki uç girişle aynı IP tabanlı 20 istek/15 dakika sınırını paylaşır; CSRF ve Origin
kuralları aynıdır. E2E sunucusu yoğun test girişleri için ayrı sınır kullanır.

Hatalar: `CURRENT_PASSWORD_REQUIRED` / `CURRENT_PASSWORD_INVALID` (400),
`VALIDATION_ERROR` (400; şifre tekrarı hatasında confirmPassword alanı),
`EMAIL_EXISTS` (409), eşzamanlı hesap değişikliğinde `ACCOUNT_CHANGED` (409; güncel
bilgilerle yeniden deneyin), `UNAUTHENTICATED` (401). Hatalı mevcut şifre oturumu kapatmaz.
E-posta doğrulama veya e-postayla şifre sıfırlama servisi yoktur.

## Etkinlikler

| Metot/yol | Erişim | Davranış |
|---|---|---|
| GET `/events` | Herkes | Yalnız aktif ve gelecekteki etkinlikler |
| GET `/events/:id` | Herkes | Aktif etkinlik; iptal/kaldırma sonrası 404 |
| GET `/events/:id/image` | Herkes/admin | Aktif etkinliğin görseli; kapalı etkinliklerde yalnız admin |
| GET `/admin/events` | Admin | Tüm durumlar |
| GET `/admin/events/:id` | Admin | Durum, gerekçe ve `editRestrictions:{locked,reason,editable}` dahil |
| POST `/admin/events` | Admin | Etkinlik oluştur |
| PATCH `/admin/events/:id` | Admin | Tüm düzenlenebilir form alanlarını gönder |
| DELETE `/admin/events/:id` | Admin | `{reason?}`; geçmiş varsa gerekçe zorunlu; başlamış etkinlik arşivlenir |
| POST `/admin/events/:id/cancel` | Admin | `{reason?}`; yalnız aktif rezervasyon varsa gerekçe zorunlu |
| GET `/admin/events/:id/reservations` | Admin | Rezervasyon kayıtları ve tutarlar |

Liste query: `search` (başlık/mekân, max 100), `category`, `from`, `to`, `page`.
Tarihler offset içeren ISO-8601; `from` dahil, `to` hariçtir. Sayfa boyutu 9,
sonuç `{items,total,page,pages}`. Bilinmeyen query alanları reddedilir.

Etkinlik gövdesi:

```json
{
  "title": "Yazılım buluşması",
  "description": "Yazılım mimarisi ve tasarım kararları üzerine bir etkinlik.",
  "category": "Teknoloji",
  "location": "İstanbul · Buluşma Alanı",
  "startsAt": "2027-06-20T19:00:00+03:00",
  "ticketTypes": [
    { "name": "Genel giriş", "priceMinor": 12550, "capacity": 80 }
  ]
}
```

Kategori: Müzik, Teknoloji, Sanat, Sahne, Atölye, Spor. Koltuk seçimsiz modelde iki seçenek
sınırı yoktur. Her ticketType için isteğe bağlı `description` (en fazla 1000 karakter)
gönderilir. Düzenlerken mevcut biletin `id` alanını da gönderin. Rezervasyon geçmişi veya
aktif tutma varsa tarih/model/yerleşim/tür/ad/fiyat kilitlidir; açıklama değişebilir.

Bilet türü kimlikleri servis katmanında doğrulanır: güncellemedeki her id benzersiz ve
aynı etkinliğin mevcut bir türüne ait olmalıdır. Yeni türler ve yeni etkinlikteki türler
kimliksiz gönderilir; kimliği backend üretir. Hex kimliklerin harfleri normalize edilir;
büyük/küçük harf değiştirerek aynı kimlik tekrar kullanılamaz. `DUPLICATE_TICKET_ID`
(400) tekrar, `INVALID_TICKET_ID` (400) yabancı/uydurulmuş veya oluşturmada gönderilen
kimlik içindir. Hatalı güncelleme hiçbir türü değiştirmez. Önceden bozulmuş mükerrer
kimlikli kayıtta da atomik tahsis sorgusu satış yapmaz (`INSUFFICIENT_CAPACITY`, 409).

Görsel isteğe bağlıdır. Oluşturma/düzenleme gövdesinde `image: {contentType,base64}`
gönderilir; JPEG/PNG/WebP ve en fazla 2 MB dosya desteklenir. MIME/imza, base64 ve
boyut doğrulaması HTTP sınırında yapılır. `image: null` kaldırır, alanı göndermemek
düzenlemede mevcut görseli korur. Etkinlik JSON yanıtları dosya verisi yerine `imageUrl`
döndürür. Görsel byte'ları yalnız image ucundan kendi MIME türüyle ve nosniff ile sunulur.
Etkinlik yazma uçlarında JSON sınırı 3 MB, diğer uçlarda 32 KB'dır.

Aktif rezervasyonsuz etkinlik iptalinde `{}` yeterlidir; geçmişte iptal edilmiş
rezervasyon olması gerekçe gerektirmez. Silmede rezervasyon geçmişi varsa gerekçe
zorunluluğu devam eder. Onay penceresi açıkken yeni rezervasyon gelirse backend
gerekçe ister; arayüz gerekçe alanını aynı pencerede açar.

Başlangıç saatine ulaşmış etkinlikte DELETE fiziksel silme veya rezervasyon iptali
yapmaz: `{removed:true,cancelled:false,archived:true}` döner. Durum removed olur;
rezervasyonlar, fiyat/koltuk snapshot'ları, satılan adetler ve reserved tahsisler korunur.
Aktif tutmalar kapatılıp held tahsisler temizlenir; iptal/iade bildirimi üretilmez.
Rezervasyon geçmişi varsa arşiv gerekçesi de zorunludur. İptal ucu, başlamış aktif
etkinlikte EVENT_STARTED döndürmeye devam eder. Gelecekteki silme/iptal kuralları korunur.

Rezervasyon geçmişi (iptal edilmiş kayıt dahil) veya aktif tutma varsa location da
tarih/model/yerleşim/fiyat gibi kilitlidir; değiştirme girişimi `409 EVENT_LOCKED` olur.
Admin detayındaki reason `reservation-history`, `active-hold` veya null'dır; editable
yalnız aktif ve gelecekteki etkinliklerde true'dur. Arayüz bu anlık bilgiyle alanları
devre dışı bırakır; kaydetme anındaki kesin kontrol backend transaction'ındadır.

## Rezervasyonlar ve bildirimler

| Metot/yol | Erişim | Girdi/sonuç |
|---|---|---|
| POST `/reservations` | User/admin | `{eventId,ticketTypeId,quantity}` → rezervasyon |
| GET `/me/reservations` | User/admin | Yalnız kendi kayıtları |
| GET `/me/reservations/:id/image` | Sahibi | Güncel yüklenmiş görsel; etkinlik iptal edilmiş olsa da erişilebilir |
| POST `/reservations/:id/cancel` | Sahibi | İptal edilmiş/güncel rezervasyon |
| GET `/me/notifications?page=1` | Sahibi | `{items,unread,page,pages}`, sayfa boyutu 20 |
| POST `/me/notifications/:id/read` | Sahibi | Okundu işaretli bildirim |
| DELETE `/me/notifications/:id` | Sahibi | Bildirimi siler; 204 |

Rezervasyon oluştururken `idempotency-key` header'ı zorunlu: 16–80 karakter,
harf/rakam/tire (UUID uygundur). Aynı kullanıcı+anahtar+gövde mevcut kaydı döndürür;
farklı gövde `IDEMPOTENCY_CONFLICT`. Başarısız ağ isteğinde aynı anahtar korunmalıdır.
Adet pozitif tam sayı; beş bilet sınırı yoktur. Kontenjan yetersizse `INSUFFICIENT_CAPACITY`; etkinlik kapalıysa
`EVENT_INACTIVE`, başlamışsa `EVENT_STARTED`.

Fiyat istemciden alınmaz. Snapshot toplam iptal bildiriminde kullanılır. İade
bildirimi bir para işleminin gerçekleştiğine dair teknik kayıt değildir; gerçek ödeme,
iade sağlayıcısı ve iade durum takibi onaylanan MVP dışında tutulmuştur.

Bildirim silme mevcut CSRF/Origin ve oturum kurallarını kullanır. Başkasının veya
silinmiş/olmayan bildirim için 404 NOT_FOUND döner; kullanıcı kimliği gövdeden alınmaz.
Okunmuş ve okunmamış bildirim silinebilir. Silme fiziksel ve kalıcıdır; rezervasyon,
iptal/iade geçmişi veya para işlemi değiştirilmez. Liste, okunmamış sayısı ve sayfalama
güncellenir; son sayfa boşalırsa istemci kalan son sayfaya döner. Toplu silme yoktur.

Bildirim yanıtlarında `type` alanı event_cancelled, reservation_cancelled veya general
değerini taşır. Arayüz kategoriyi/rengi bu alandan belirler; dedupKey yalnız tekrar
önleme içindir. Eski türsüz kayıtlar başlangıçta taşınır; metin ve okundu durumu korunur.

Rezervasyon listesinde ayrıca `category` ve `imageUrl` bulunur. Bunlar etkinliğin güncel
görsel/kategori bilgisidir; fiyat/koltuk snapshot'ını değiştirmez. Görsel yoksa imageUrl
null'dır. Yüklenen görselin rezervasyona özel ucu 401/404 sahiplik denetimi ve private,
no-store cache kuralı kullanır. Seed demo URL'leri doğrudan Pexels'ten gelir; sunucu
harici URL indirmez. Kaynaklar ve sınırlar: [Demo görselleri](demo-images.md).
imageUrl adresi HTTP sunum katmanında üretilir; repository'nin imageInfo metadata alanı
HTTP yanıtına eklenmez. Görsel uçları ve sürüm parametresi biçimi korunmuştur.

## Bloklu etkinlik ve koltuk tutma

| Metot/yol | Erişim | Girdi/sonuç |
|---|---|---|
| GET `/seating-templates` | Herkes | Kategoriden bağımsız tüm yerleşim şablonları ve blok tanımları |
| GET `/events/:id/seats` | Herkes | `{serverNow,hold,seats:[{id,status}]}` |
| PUT `/events/:id/hold` | Giriş gerekli | `{seatIds:["A-R1-S1","J-R1-S1"]}` → tutma ve quote |
| DELETE `/events/:id/hold` | Giriş gerekli | Yalnız kendi aktif tutmasını bırakır |
| POST `/reservations` | Giriş gerekli | Koltuklu modelde `{eventId,holdId,holdRevision}`; request key zorunlu |

Koltuklu etkinlik gövdesinde `bookingMode:'assigned'`, `templateId` ve
`blockPrices:[{blockId,priceMinor,description}]` gönderilir; `ticketTypes` gönderilmez.
Her şablon bloğunun fiyatı tam olarak bir kez verilmelidir. Kapasite sunucuda hesaplanır.
Etkinliğin category alanıyla şablon arasında eşleşme koşulu yoktur; aynı şablon farklı
kategorilerde kullanılabilir. Şablondaki category örnek kullanım metadatasıdır.
Koltuk seçimsiz modelde `bookingMode:'quantity'` ve ticketTypes kullanılır; eski istemcilerde
bookingMode alanı yoksa quantity kabul edilir. Yanıttaki seatingPlan etkinlik kopyasıdır;
liste yanıtları büyük planı taşımaz, detay yanıtı taşır.

Tutma süresi sunucu saatine göre 5 dakika (en fazla etkinlik başlangıcına kadar).
Aynı kullanıcı/etkinliğin aktif seçimini güncellemek veya GET ile okumak süreyi uzatmaz.
Müsaitlikte status: `reserved`, `held` veya `mine`; listelenmeyen koltuklar müsaittir.
Sahip olunmayan tutmanın kimliği/kullanıcısı döndürülmez. hold yalnız kendi aktif tutmasıdır.
Çıktıda seatIds/seats, lineItems, fiyat özeti, expiresAt, revision ve serverNow bulunur.
Revision başlangıçta 0'dır; seçim her değiştiğinde artar. Aynı seçimi tekrar tutmak
revision'ı artırmaz. Kesinleştirmede kullanıcının gördüğü `revision`, `holdRevision`
olarak gönderilmelidir; eksik/negatif/kesirli değerler 400 ile reddedilir. Transaction
içinde sürüm uyuşmazsa `409 HOLD_CHANGED` döner, hiçbir rezervasyon/tahsis/kontenjan
değişikliği yapılmaz. İstemci seçimi yenileyip tekrar onaylatmalıdır; otomatik tekrar yoktur.
Idempotency eşleştirmesi holdId ve holdRevision'ı birlikte kullanır. Başarılı rezervasyon
aynı anahtar ve sürümle tekrar alınabilir; farklı sürüm `IDEMPOTENCY_CONFLICT` üretir.
Eski sürümsüz tutmalar 0 kabul edilir; eski açık istemciler yeni alan için yenilenmelidir.
Bu değişiklikten önce kesinleştirilmiş, holdRevision içermeyen rezervasyonların geçmişi
korunur; yeni sürümlü istekle eski anahtarı yeniden kullanmak 409 üretir. Sonuç geçmişten
kontrol edilmelidir; istemci bu durumda otomatik yeni rezervasyon oluşturmaz.

Hatalar: `INVALID_SELECTION`, `SEAT_UNAVAILABLE` (409), `HOLD_REQUIRED` (409),
`HOLD_EXPIRED` (409), `HOLD_CHANGED` (409), `INVALID_BLOCK_PRICES`, `EVENT_LOCKED` (409).
Hata çoklu koltuk seçimini kısmen uygulamaz. Rezervasyon yanıtı lineItems ve seats
snapshot'larını içerir. Ayrıntı: [Koltuk modeli ve tutarlılık](seating.md).
