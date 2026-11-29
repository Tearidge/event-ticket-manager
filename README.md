# Etkin — Etkinlik ve Bilet Yönetimi

JavaScript, React, Express ve MongoDB ile geliştirilen iş başvurusu projesi.

## Durum

MVP tamamlandı: auth, etkinlik yönetimi, atomik rezervasyon/iptal, kalıcı bildirimler
ve responsive React arayüzü. Canlı yayın ve gerçek ödeme kapsam dışıdır.

Doğrulanan sonuçlar:

- Gerçek MongoDB 8 replica set üzerinde **27 birim + 15 API entegrasyon testi geçti**.
- Chrome masaüstü ve mobil emülasyonunda **10 uçtan uca test geçti**.
- Lockfile ile temiz kurulum ve üretim derlemesi doğrulandı.
- `npm audit`: 0 güvenlik açığı (kurulum sırasında).
- Örnek verili ana sayfa ve mobil detay görsel olarak kontrol edildi; JS hatası ve yatay taşma görülmedi.

Mobil testler Chrome emülasyonudur; fiziksel cihaz, Safari ve Firefox doğrulanmadı.

![Etkin ana sayfa](docs/screenshots/home-desktop.png)

[Mobil ana sayfa görüntüsü](docs/screenshots/home-mobile.png)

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
- Etkinlik arama, sol filtre alanı, detay; admin oluşturma ve düzenleme.
- Bilet türüne göre 1–5 adet rezervasyon; TRY ve kuruş cinsinden tam sayı fiyatlar.
- Atomik kontenjan ve rezervasyon, tekrarlı istek koruması, iptal.
- Rezervasyonlu etkinlikte gerekçeli yayından kaldırma, kalıcı site içi bildirim.
- Etkinlik iptalinde gerekçe yalnız aktif rezervasyon varsa zorunlu; aktif rezervasyonsuz iptal doğrudan yapılır.
- Etkinlik başına tek JPEG/PNG/WebP görseli (en fazla 2 MB); admin formunda yükleme,
  önizleme, değiştirme/kaldırma; kart ve detayda gösterim. MongoDB'de atomik kayıt; ek paket yok.
- `ibe-main/RenkPaleti.txt` referansı: #229799 / #424242 / #48CFCB / #F5F5F5;
  açık gri zemin, beyaz kartlar, turkuaz vurgu ve koyu gri gezinme; hafif kart gölgeleri;
  dolgulu arama kontrolleri. Keşfet bağlantısı kaldırıldı; logo ana sayfaya döner.
- Para alınmış kabul edilir. Gerçek ödeme, iade işlemi veya iade takibi yoktur.
  İptalde kaydedilmiş tutarın iade edileceği bildirilir.

## Doğrulama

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
- Fiyatlandırma genişletme örneği: `server/tests/unit/rules.test.js`.

Servisler Express/Mongoose import etmez; repository, transaction, clock ve fiyatlayıcı
`server/src/composition/create-system.js` içinde dışarıdan verilir.
