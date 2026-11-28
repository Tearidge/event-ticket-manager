# Etkin — Etkinlik ve Bilet Yönetimi

JavaScript, React, Express ve MongoDB ile geliştirilen iş başvurusu projesi.

## Durum

Plan onaylandı. Repository ve proje iskeleti hazırlandı; uygulama geliştirmesi devam ediyor.
Henüz uygulama testleri çalıştırılmadı. Canlı yayın ve gerçek ödeme kapsam dışıdır.

## Yerel hazırlık

Node.js 20.18+ ve Docker Desktop (Linux containers) gerekir.

```sh
cp .env.example .env
# .env içindeki SESSION_SECRET ve seed parolalarını değiştirin.
npm ci
docker compose up -d --wait
npm run seed
npm run dev
```

Arayüz: http://localhost:5173. API: http://localhost:3001/api/health.
MongoDB yalnızca loopback üzerinde erişilebilen tek düğümlü replica set'tir;
yerel geliştirme içindir, internete açılmamalıdır.

## Onaylanan kapsam

- User/admin, kayıt, giriş, çıkış; yönetici yalnız seed ile oluşturulur.
- Etkinlik arama, sol filtre alanı, detay; admin oluşturma ve düzenleme.
- Bilet türüne göre 1–5 adet rezervasyon; TRY ve kuruş cinsinden tam sayı fiyatlar.
- Atomik kontenjan ve rezervasyon, tekrarlı istek koruması, iptal.
- Rezervasyonlu etkinlikte gerekçeli yayından kaldırma, kalıcı site içi bildirim.
- Para alınmış kabul edilir. Gerçek ödeme, iade işlemi veya iade takibi yoktur.
  İptalde kaydedilmiş tutarın iade edileceği bildirilir.

Plan ve mimari kararlar geliştirmeyle birlikte `docs/` altında belgelenecektir.
