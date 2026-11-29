# Etkin — Etkinlik ve Bilet Yönetimi

JavaScript, React, Express ve MongoDB ile geliştirilen iş başvurusu projesi.

## Durum

Auth, etkinlik yönetimi, atomik rezervasyon/iptal ve kalıcı bildirimlere blok bazlı
koltuk seçimi, 5 dakikalık tutma, Spor kategorisi ve hesap ayarları eklendi. Yeni arayüz masaüstü ve
mobilde doğrulandı. Canlı yayın ve gerçek ödeme kapsam dışıdır.

Doğrulanan sonuçlar:

- Gerçek MongoDB 8 replica set üzerinde **44 birim + 40 API entegrasyon testi geçti**.
- Chrome masaüstü/mobil emülasyonunda hesap ayarları, arama ve koltuklu akış dahil **22 uçtan uca test geçti**.
- Lockfile ile temiz kurulum ve üretim derlemesi doğrulandı.
- `npm audit`: 0 güvenlik açığı (kurulum sırasında).
- Örnek verili ana sayfa ve mobil detay görsel olarak kontrol edildi; JS hatası ve yatay taşma görülmedi.

Mobil testler Chrome emülasyonudur; fiziksel cihaz, Safari ve Firefox doğrulanmadı.

![Etkin ana sayfa](docs/screenshots/home-desktop.png)

[Mobil ana sayfa görüntüsü](docs/screenshots/home-mobile.png)

[Blok ve koltuk seçimi](docs/screenshots/seating-desktop.png) · [Mobil koltuk seçimi](docs/screenshots/seating-mobile.png)

[Hesap ayarları](docs/screenshots/account-desktop.png) · [Mobil hesap ayarları](docs/screenshots/account-mobile.png)

[Etkinlik detayı](docs/screenshots/detail-desktop.png) · [Mobil etkinlik detayı](docs/screenshots/detail-mobile.png)

Detay ekranı görüntüleri örnek etkinlik metniyle hazırlanmıştır.

## Yerel hazırlık

Node.js 20.18+ ve Docker Desktop (Linux containers) gerekir.

PowerShell:

```powershell
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
# Üretilen değeri .env içindeki SESSION_SECRET alanına yazın.
# SEED_ADMIN_PASSWORD ve SEED_USER_PASSWORD alanlarına en az 10 karakter yerel parola yazın.
npm ci
docker compose up -d --wait
npm run seed
npm run dev
```

macOS/Linux üzerinde dosya kopyalama komutu `cp .env.example .env` olarak değişir.
`.env` zaten varsa üzerine yazmayın. Repo kopyası yerel/parolalı `.env` içermez.
Seed tekrar çalıştırıldığında mevcut hesap, parola veya etkinlikleri değiştirmez.
Admin/user e-posta ve parolaları kendi `.env` dosyanızdaki `SEED_*` değerleridir.

Arayüz: http://localhost:5173. API: http://localhost:3001/api/health.
MongoDB yalnızca loopback üzerinde erişilebilen tek düğümlü replica set'tir;
yerel geliştirme içindir, internete açılmamalıdır.

Docker komutu yeni kurulum sonrası bulunamıyorsa terminali yeniden açın ve Docker
Desktop'ın Linux containers modunda çalıştığını kontrol edin. İlk başlatmada MongoDB
imajının indirilmesi zaman alabilir. `docker compose ps` ile healthy durumunu doğrulayın.

Üretim derlemesini yerelde denemek için `npm run build`, ardından `npm start` çalıştırın;
`.env` içindeki `APP_ORIGIN` değerini `http://localhost:3001` yapın ve uygulamayı bu
adresten açın. `npm run dev` için tekrar `http://localhost:5173` kullanın. `NODE_ENV`
yerel HTTP kullanımında development kalır; production secure cookie HTTPS gerektirir.

## Onaylanan kapsam

- User/admin, kayıt, giriş, çıkış; yönetici yalnız seed ile oluşturulur.
- Hesabım ekranında ad/e-posta düzenleme ve şifre değiştirme. E-posta/şifre değişikliği
  mevcut şifreyle doğrulanır; yeni şifre tekrarı zorunludur. Diğer oturumlar kapanır,
  kullanılan oturum ve CSRF token yenilenir. Ad değişikliği oturumları kapatmaz.
- Etkinlik arama, sol filtre alanı, detay; admin oluşturma ve düzenleme.
- `ibe-main/etkinlik-melike-sahin.html` referansına göre etkinlik detayı: koyu görsel
  başlık, sabit bölüm menüsü, detay kartı, afiş ve hızlı bilet paneli. Biletini al/Biletler
  mevcut adet veya blok/koltuk seçimine kaydırır. Mobilde tek sütun düzen kullanılır.
  Kurallar mevcut katılım/iptal davranışını açıklar; örnek puan, yorum ve kadro eklenmez.
- `ibe-main` referansından alınan fotoğraflı arama alanı: başlık, çapraz bant, ortalanmış
  arama kutusu. Popüler başlığı ve yanındaki kısayol düğmeleri kaldırıldı.
  Soldaki kategori/tarih filtreleriyle birlikte çalışır.
- Koltuklu veya koltuk seçimsiz katılım; TRY ve kuruş cinsinden tam sayı fiyatlar.
- İki bilet seçeneği ve beş bilet sınırları kaldırıldı; adet kontenjanla sınırlıdır.
- Her kategoride kullanılabilen altı blok tabanlı yerleşim şablonu; tribün düzeninde A–J blokları, 500 koltuk.
- Etkinlik kategorisi ve mekânın oturma düzeni bağımsızdır; kategori değişince şablon ve blok fiyatları korunur.
- Etkinliğe özel blok fiyatları/açıklamaları; farklı bloklardan tek rezervasyon.
- 5 dakika tutma, sunucu saatli geri sayım, yenilemede süre koruma, bırakma ve iptalde koltuk iadesi.
- Atomik kontenjan ve rezervasyon, tekrarlı istek koruması, iptal.
- Rezervasyonlu etkinlikte gerekçeli yayından kaldırma, kalıcı site içi bildirim.
- Sağ üstte 36 px kare bildirim düğmesi, okunmamış sayacı ve son beş bildirimin
  açılır önizlemesi. Geniş bildirim bandı kaldırıldı. Etkinlik iptalleri önizlemede ve
  bildirim geçmişinde kırmızı vurgulanır; okunmamış iptal varsa düğme de kırmızıdır.
  Paneli açmak okundu saymaz; tüm bildirimler sayfasında okundu işaretlenebilir.
- Etkinlik iptalinde gerekçe yalnız aktif rezervasyon varsa zorunlu; aktif rezervasyonsuz iptal doğrudan yapılır.
- Etkinlik başına tek JPEG/PNG/WebP görseli (en fazla 2 MB); admin formunda yükleme,
  önizleme, değiştirme/kaldırma; kart ve detayda gösterim. MongoDB'de atomik kayıt; ek paket yok.
- `ibe-main/RenkPaleti.txt` referansı: #229799 / #424242 / #48CFCB / #F5F5F5;
  açık gri zemin, beyaz kartlar ve beyaz, ince üst gezinme (masaüstü 64 px);
  üst bar masaüstü ve mobilde sayfa kaydırılırken ekranın üstünde görünür kalır;
  turkuaz vurgu, hafif kart gölgeleri;
  dolgulu arama kontrolleri. Keşfet bağlantısı kaldırıldı; logo ana sayfaya döner.
- Para alınmış kabul edilir. Gerçek ödeme, iade işlemi veya iade takibi yoktur.
  İptalde kaydedilmiş tutarın iade edileceği bildirilir.

## Doğrulama

Hesap ayarlarını denemek için giriş yapıp üst menüden Hesabım bağlantısını açın.
E-posta veya şifre değiştirince diğer tarayıcıdaki oturum, sonraki API isteğinde kapanır.
Yeni şifre 10–128 karakterdir. E-posta göndererek şifre sıfırlama kapsamda değildir.
Seed hesaplarını e-posta üzerinden bulur; seed hesabının e-postası değiştirilip seed yeniden
çalıştırılırsa yapılandırmadaki eski adres için yeni bir örnek hesap oluşturulabilir.

Koltuklu akışı denemek için Yönetim → Etkinlik oluştur → kategori seç → Katılım biçimi:
Koltuklu → tüm yerleşimler arasından şablon seç adımlarını izleyin. Her bloğun fiyatını girin; etkinlik detayında blok/koltuk
seçip 5 dakika tutun ve rezervasyonu tamamlayın. Spor şablonunda A Blok 1000 TL,
J Blok 500 TL gibi farklı fiyatlar verilebilir. Şablonlar gerçek mekân planı değildir.

```sh
npm run test:unit
npm run test:integration
npm run build
npm run test:e2e
```

Entegrasyon testleri `.env` içindeki `TEST_MONGODB_URI` değerini kullanır ve yalnız
`event_ticket_manager_test` adı/öneki taşıyan veritabanını kabul eder. Test koleksiyonlarını
temizler; uygulama veritabanına bağlamayın. URI yoksa entegrasyon grubu atlanır.
E2E için yerel Google Chrome gerekir; ayrı `event_ticket_manager_test_e2e` veritabanı
ve 3002 portu kullanılır. Önce üretim derlemesini çalıştırın.

## Mimari ve SOLID

- [Mimari, iş kuralları ve somut SOLID uygulamaları](docs/decisions/architecture.md)
- [Koltuk, fiyatlandırma, ödeme ve bildirim etki analizi](docs/decisions/extensibility.md)
- [API uçları, oturum ve hata sözleşmesi](docs/api.md)
- [Şablonlar, blok fiyatları ve geçici tutma modeli](docs/seating.md)
- Fiyatlandırma genişletme örneği: `server/tests/unit/rules.test.js`.

Servisler Express/Mongoose import etmez; repository, transaction, clock ve fiyatlayıcı
`server/src/composition/create-system.js` içinde dışarıdan verilir.
