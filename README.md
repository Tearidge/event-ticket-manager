# Etkin — Etkinlik ve Bilet Yönetimi

React, Express ve MongoDB ile geliştirilen JavaScript iş başvurusu projesi.
Koltuklu veya adet bazlı rezervasyon, blok fiyatları, 5 dakikalık koltuk tutma,
etkinlik yönetimi, hesap ayarları ve kalıcı site içi bildirim içerir.
Gerçek ödeme/iade, e-posta gönderimi ve canlı yayın kapsam dışıdır.

## Kodu incelemeye nereden başlamalı?

Bir kullanıcı isteğinin izlediği temel yol:

```text
React → API istemcisi → Express → Service → Repository → Mongoose → MongoDB
```

| Sıra | Dosya | Sorumluluk |
|---|---|---|
| 1 | [client/src/app.jsx](client/src/app.jsx) | Sayfa yolları, ana yerleşim ve arayüzde kullanıcı/yönetici erişim ayrımı |
| 2 | [client/src/lib/api.js](client/src/lib/api.js) | Ortak HTTP istemcisi, CSRF ve API hata işleme |
| 3 | [server/src/http/app.js](server/src/http/app.js) | Express endpoint'leri, girdi doğrulama, oturum ve servis çağrıları |
| 4 | [server/src/services/reservations.js](server/src/services/reservations.js) | Örnek iş akışı: rezervasyon, kapasite, iptal ve transaction koordinasyonu |
| 5 | [repositories.js](server/src/infrastructure/mongo/repositories.js) ve [models.js](server/src/infrastructure/mongo/models.js) | MongoDB sorguları, Mongoose şemaları ve indeksler |
| 6 | [server/src/composition/create-system.js](server/src/composition/create-system.js) | MongoDB bağlantısı, model hazırlığı ve repository/servis bağımlılıklarının bağlanması |

Frontend giriş noktası [client/src/main.jsx](client/src/main.jsx), backend giriş noktası
[server/src/index.js](server/src/index.js) dosyasıdır. React ekranları `client/src/features/`,
iş kuralları `server/src/services/` altında bulunur. Repository sözleşmeleri
[contracts/repositories.js](server/src/contracts/repositories.js) içinde JSDoc ile tanımlanır.
[shared/seating.js](shared/seating.js), frontend ve backend'in kullandığı koltuk hesaplamalarını içerir.
Geliştirmede `/api` isteklerini backend'e [Vite proxy ayarı](client/vite.config.js) yönlendirir.

## Kurulum

Node.js 20.18+, Docker Desktop (Linux containers) ve yerel Google Chrome gerekir.

```powershell
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
# Çıktıyı .env içindeki SESSION_SECRET alanına yazın.
# SEED_ADMIN_PASSWORD ve SEED_USER_PASSWORD için en az 10 karakter parola belirleyin.
npm ci
docker compose up -d --wait
npm run seed
npm run dev
```

Arayüz: http://localhost:5173 · API: http://localhost:3001/api/health.
Admin/user girişleri `.env` içindeki `SEED_*` değerleridir; gerçek parolalar repoda yoktur.
Mevcut `.env` dosyasının üzerine yazmayın. macOS/Linux için kopyalama komutu `cp`'dir.
MongoDB, transaction desteği için tek düğümlü replica set kullanır; yalnız loopback'e açıktır.
Docker hazır değilse `docker compose ps` ile healthy durumunu kontrol edin.

Temiz seed sekiz etkinlik oluşturur: **altı koltuklu**, iki koltuk seçimsiz
(Seramikle ilk temas ve Çağdaş bakışlar). Blok fiyatları ve yerleşimler hazırdır.
Eski seed'in boş ve gelecekteki demoları koltukluya dönüştürülür; rezervasyon geçmişi,
aktif tutma veya kapalı/geçmiş etkinlik varsa kayıt korunur ve atlandığı raporlanır.
Mevcut hesaplar/parolalar korunur; demo kapakları eksikse fotoğraf URL'leri tamamlanır.
Mevcut yüklenen görseller korunur. [Görsel kaynakları ve davranış](docs/demo-images.md).
Seed hesabının e-postasını değiştirip seed'i yeniden çalıştırmak,
yapılandırmadaki eski adres için yeni örnek hesap oluşturabilir.

## Beş dakikalık demo

1. User hesabıyla giriş yapın; **Demo: Bloklu spor buluşması** etkinliğini açın.
2. A ve J bloklarından koltuk seçin: A 1000 TL, J 500 TL, diğer bloklar 750 TL'dir.
3. Koltukları tutun, sayfayı yenileyin: 5 dakikalık süre uzamaz. Rezervasyonu tamamlayın.
4. Rezervasyonlarım üzerinden iptal edin; koltuklar açılır, sağ üstte iade bildirimi oluşur.
5. Admin hesabıyla Yönetim bölümünden etkinlik oluşturun/düzenleyin veya iptal edin.
   Aktif rezervasyon varsa iptal gerekçesi zorunludur; kullanıcılara kırmızı iptal bildirimi gider.

Rezervasyon geçmişi veya aktif tutma varsa tarih, mekân, model, şablon ve fiyat alanları
kilitlenir; açıklama ve görsel düzenlenebilir. Başlamış/geçmiş etkinlikte **Arşivle**,
biletleri ve satış geçmişini korur; iptal/iade bildirimi üretmez. Başlangıç saati sınırdır.

Kategoriler mekân şablonlarını sınırlandırmaz. Koltuk seçimsiz etkinlikte bilet adı,
açıklama, fiyat ve kontenjan belirlenir. Görsel yükleme JPEG/PNG/WebP ve en fazla 2 MB'dır.
Hesabım ekranında ad/e-posta/şifre değişir; e-posta ve şifre değişikliği mevcut şifreyi
ister, diğer oturumları kapatır. Para alınmış kabul edilir; iptalde iade edileceği bildirilir.
Bildirimler sağ üst panelden veya bildirimler sayfasından tek tek silinebilir; yalnız
bildirim kaldırılır, rezervasyon ve iade geçmişi korunur. Okunmamış sayacı güncellenir.
Rezervasyonlarım kartlarında etkinliğin güncel görseli de gösterilir; görsel yoksa kategori
çizimi kullanılır. Demo planları gerçek mekânların resmi koltuk planları değildir.

## Doğrulama

```sh
npm test
npm run build
npm run test:e2e
```

- `npm test`: birim testlerini ve gerçek MongoDB kullanan API entegrasyon testlerini çalıştırır.
- `npm run build`: frontend üretim derlemesini oluşturur.
- `npm run test:e2e`: Chrome masaüstü ve mobil emülasyonunda uçtan uca akışları test eder.
- İki sekmede değişen tutmanın eski revision ile kesinleştirilmesi, transaction rollback,
  süre sonu, eşzamanlı satış, idempotency, sahiplik ve oturum iptali test edilir.
- Bilet kimlikleri benzersiz ve etkinliğe ait olmalıdır; yeni türlerin kimliğini backend
  üretir. Mükerrer kimlikle kontenjan aşımı gerçek MongoDB regresyon testindedir.

API testleri yalnız `event_ticket_manager_test` adı/öneki taşıyan `TEST_MONGODB_URI`
veritabanını kabul eder ve test verilerini temizler; URI yoksa atlanır. Uygulama DB'sini
bu alana yazmayın. E2E ayrı `event_ticket_manager_test_e2e` DB'si ve 3002 portunu kullanır;
önce build çalıştırılmalıdır. Mobil testler Chrome emülasyonudur; Safari/Firefox doğrulanmadı.

## Mimari kararlar

İş kuralları Express/Mongoose'tan bağımsız servislerdedir. Repository, transaction,
saat ve fiyatlandırma fonksiyonu composition noktasında verilir. Koltuk tutmanın revision'ı
kesinleştirmede transaction içinde doğrulanır; başka sekmede değişmişse `409 HOLD_CHANGED`
döner. Bildirim sahipliği ve bulunamadı davranışı ayrı bildirim servisindedir.
Görsel URL'leri HTTP sunum katmanında üretilir; public liste verilen `clock` ile süzülür.
İptal bildirimlerini saf oluşturucular hazırlar; arayüz rengi açık `type` alanından seçer.
İş hataları HTTP durumu taşımaz; durum eşlemesi HTTP katmanındadır. Ortak parola
politikası kayıt/şifre değiştirme servislerinde de uygulanır. Update şablonu transaction
repository'sinden okur; koltuk rezervasyonu yaşam döngüsü tek custom hook'a ayrılmıştır.
Repository metotlarının parametre/dönüş sözleşmeleri [JSDoc dosyasında](server/src/contracts/repositories.js)
tanımlı ve servis factory'lerine bağlıdır. Ortak iptal/iade metni ayrı bildirim metni modülündedir.

OCP örneği dışarıdan verilen fiyatlandırma fonksiyonudur. Rezervasyon türleri mevcut
serviste quantity/assigned dallarıyla ayrılır; yeni tür eklemenin servisi değiştirmeden
yapılabileceği iddia edilmez. Ödeme/harici bildirim için henüz kullanılmayan desenler eklenmez.

- [Mimari ve somut SOLID uygulamaları](docs/decisions/architecture.md)
- [SOLID incelemesi: düzeltmeler, korunan tercihler ve test sınırları](docs/decisions/solid-review.md)
- [Genişletilebilirlik ve değişiklik etki analizi](docs/decisions/extensibility.md)
- [API sözleşmeleri](docs/api.md) · [Koltuk ve tutarlılık modeli](docs/seating.md)
- [Masaüstü görünümü](docs/screenshots/home-desktop.png) · [Koltuk seçimi](docs/screenshots/seating-desktop.png)
- [Görselli rezervasyon kartı](docs/screenshots/reservations-desktop.png) · [Mobil örnek](docs/screenshots/reservations-mobile.png)

Üretim derlemesini yerelde açmak için `npm run build`, `APP_ORIGIN=http://localhost:3001`
ve `npm start` kullanın. Dev için origin tekrar 5173 olmalıdır. Bu yerel HTTP akışında
NODE_ENV development kalır; production cookie HTTPS gerektirir.
