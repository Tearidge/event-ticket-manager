# API

Base URL: `/api`. JSON gövdeleri, aynı origin cookie oturumu. Başarılı okumalar 200,
oluşturma 201, çıkış 204. Hatalar `{error:{code,message,fields?}}` biçiminde.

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

Rol girdisi kabul edilmez. Kayıt rolü user'dır. Parola 10–128 karakter; admin seed ile oluşturulur.

## Etkinlikler

| Metot/yol | Erişim | Davranış |
|---|---|---|
| GET `/events` | Herkes | Yalnız aktif ve gelecekteki etkinlikler |
| GET `/events/:id` | Herkes | Aktif etkinlik; iptal/kaldırma sonrası 404 |
| GET `/events/:id/image` | Herkes/admin | Aktif etkinliğin görseli; kapalı etkinliklerde yalnız admin |
| GET `/admin/events` | Admin | Tüm durumlar |
| GET `/admin/events/:id` | Admin | Durum ve kaldırma gerekçesi dahil |
| POST `/admin/events` | Admin | Etkinlik oluştur |
| PATCH `/admin/events/:id` | Admin | Tüm düzenlenebilir form alanlarını gönder |
| DELETE `/admin/events/:id` | Admin | `{reason?}`; geçmiş varsa gerekçe zorunlu |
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

Kategori: Müzik, Teknoloji, Sanat, Sahne, Atölye. 1–2 bilet türü. Düzenlerken mevcut
biletin `id` alanını da gönderin. Rezervasyon geçmişi varsa tarih/tür/ad/fiyat kilitlidir.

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

## Rezervasyonlar ve bildirimler

| Metot/yol | Erişim | Girdi/sonuç |
|---|---|---|
| POST `/reservations` | User/admin | `{eventId,ticketTypeId,quantity}` → rezervasyon |
| GET `/me/reservations` | User/admin | Yalnız kendi kayıtları |
| POST `/reservations/:id/cancel` | Sahibi | İptal edilmiş/güncel rezervasyon |
| GET `/me/notifications?page=1` | Sahibi | `{items,unread,page,pages}`, sayfa boyutu 20 |
| POST `/me/notifications/:id/read` | Sahibi | Okundu işaretli bildirim |

Rezervasyon oluştururken `idempotency-key` header'ı zorunlu: 16–80 karakter,
harf/rakam/tire (UUID uygundur). Aynı kullanıcı+anahtar+gövde mevcut kaydı döndürür;
farklı gövde `IDEMPOTENCY_CONFLICT`. Başarısız ağ isteğinde aynı anahtar korunmalıdır.
Adet 1–5. Kontenjan yetersizse `INSUFFICIENT_CAPACITY`; etkinlik kapalıysa
`EVENT_INACTIVE`, başlamışsa `EVENT_STARTED`.

Fiyat istemciden alınmaz. Snapshot toplam iptal bildiriminde kullanılır. İade
bildirimi bir para işleminin gerçekleştiğine dair teknik kayıt değildir; gerçek ödeme,
iade sağlayıcısı ve iade durum takibi onaylanan MVP dışında tutulmuştur.
