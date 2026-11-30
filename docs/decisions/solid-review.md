# SOLID incelemesi: davranışı koruyan sınırlar

Güncel yerel kod, repository sözleşmeleri ve mimari kararlar incelendi. Çalışma dizini ve
üst dizinlerinde ek AGENTS.md talimatı bulunmadı. Yeni bağımlılık, sınıf, DI container,
event bus veya gelecekte kullanılmak üzere sözleşme eklenmedi.

## Doğrulanan ve düzeltilen bulgular

1. **İş hataları HTTP durumunu taşıyordu.** AppError artık yalnız code, message ve
   isteğe bağlı fields taşır; fail de aynı sözleşmededir. HTTP durum eşlemesi
   `server/src/http/error-status.js` içindedir. Mongo adaptörü sürücü hatalarını mevcut
   uygulama kodlarına çevirir; HTTP durumu seçmez. Önceki kodlar, metinler, fields ve
   durumlar korunur. Bilinmeyen AppError kodu eskisi gibi 400; beklenmeyen hata 500'dür.
   JSON ayrıştırma ve boyut hataları HTTP katmanında kalır. Böylece HTTP durum tercihi
   değişikliği servisleri veya Mongo adaptörünü değiştirmez.
2. **Parola uzunluğu yalnız HTTP'de korunuyordu.** `services/password-policy.js` ortak
   10–128 karakter politikasını kayıt ve parola değiştirme servislerinde uygular;
   hash/depolama işleminden önce reddeder. HTTP aynı sınırları ve önceki Zod yanıtlarını
   korur. Mevcut şifre doğrulaması, CAS ve oturum sürümü davranışı korunmuştur.
   Giriş servisi bu yeni parola politikasını çağırmaz. HTTP girişinin önceden var olan
   10–128 biçim sınırı uyumluluk için ayrı tutulmuştur; gelecekte yeni parola politikası
   değişirse girişe kendiliğinden yansımaz. Doğrudan servis çağrısında eski kısa parola
   hâlâ doğrulanabilir. Politika Express, Zod ve hash adaptörünü bilmez.
3. **Update içindeki şablon okuması transaction dışındaki reader'ı kullanıyordu.**
   `events.materialize` gerekli reader'ı alır; update `repos.templates` geçirir.
   Create mevcut dış reader ile devam eder. Aynı şablon seçilmişse etkinliğe kaydedilmiş
   seatingPlan snapshot'ı kullanılır ve reader çağrılmaz. Transaction yeniden denenirse
   yeni okuma o denemenin repository/session'ı üzerinden yapılır.
4. **Koltuk görünümü rezervasyon yaşam döngüsünü de yönetiyordu.** Tek
   `use-seated-booking.js` hook'u API, polling/odak yenilemesi, saat farkı, süre sonu,
   seçim, hold revision ve idempotency anahtarını yönetir. Görünüm blok gezinmesini,
   biçimlendirmeyi ve erişilebilir HTML'yi tutar. Timer/listener temizliği ve istek sıra
   kontrolü taşınırken korunmuştur. GET/yenileme süreyi uzatmaz; HOLD_CHANGED seçim
   onayını kaldırır; başarısız ağ cevabından sonra anahtar korunur. UI/CSS değişmedi.

## Değerlendirilip korunan tercihler

**Rezervasyon türleri (OCP):** quantity/assigned ayrımı rezervasyon oluşturma dalında,
idempotency içerik karşılaştırmasında, etkinlik materialize adımında ve iptalde koltuk
tahsislerini bırakma koşulunda bulunur. İptalin kontenjan geri verme kısmı zaten ortak
lineItems üzerinden çalışır. Etkinlik toplu iptali de tür kayıt sistemini çoğaltmadan
ortak transaction içinde rezervasyon/tutma/tahsisleri kapatır.

İki tür için strateji kaydı/dispatch sözleşmesi eklemek mevcut transaction içindeki
işlemleri dağıtacak, okuma sırasını izlemeyi zorlaştıracak ve yeni türün HTTP/veri modeli
etkilerini ortadan kaldırmayacaktı. Bu yüzden dallar korundu; yeni türün mevcut servisi
değiştirmeden eklenebileceği iddia edilmez. Gerçek üçüncü türde önce oluşturma, iptal,
snapshot, idempotency, API doğrulaması ve stok tutarlılığı birlikte analiz edilmeli;
yalnız türe özgü hazırlama/ayırma/bırakma fonksiyonları ayrılmalı, transaction, sahiplik,
tekrar istek kontrolü ve bildirim koordinasyonu ortak kalmalıdır. Fiyatlandırma fonksiyonu
mevcut, gerekçeli bir değişim noktasıdır ve dışarıdan verilmeye devam eder.

**Kimlik biçimi:** 24 hexadecimal karakterli ObjectId, mevcut public API'nin bilinçli
kimlik sözleşmesi olarak korundu. Büyük/küçük harf biçim doğrulamasında kabul edilir.
Repository JSDoc'undaki string, her string biçiminin destekleneceği anlamına gelmez;
mevcut Mongo adaptörü geçerli ObjectId bekler. HTTP bunu çağrı öncesi doğrular.
Biçimsiz kimlik 400 VALIDATION_ERROR, geçerli ama bulunamayan kimlik 404 NOT_FOUND
olarak kalır. İleride başka kimlik biçimi isteyen adaptör, API uyumluluğu/sürümleme ve
eski kimlikleri taşıma kararı gerektirir; sırf bağımsızlık iddiası için doğrulama kaldırılmadı.

## Regresyon kapsamı ve sınırlar

- Hata uyumluluk testi önceki 39 kodun HTTP durumunu ve message/fields aktarımını
  gerçek HTTP middleware üzerinden kontrol eder; servis hatasında status bulunmaz.
- Doğrudan servis testleri kayıt/değişiklikte 9/129 karakteri reddeder, 10/128'i kabul
  eder; geçersiz girdide hash/yazma/sürüm değişmediğini ve girişin ayrı kaldığını doğrular.
- Şablon testleri transaction reader'ı, dış create reader'ı ve snapshot tekrar kullanımını
  farklı verilerle ayırt eder. Mongo entegrasyonları transaction rollback ve mevcut
  envanter/oturum/idempotency kurallarını kontrol eder.
- Geçersiz URL ve işlem kimlikleriyle 400/fields, geçerli ama eksik kimlikle 404 test edilir.
- Masaüstü/mobil Chrome akışları yenilemede sürenin uzamamasını, farklı blokları,
  sekmeler arası revision çatışmasını; yeni testler bir saat sapmış istemci saatini,
  ters sırada dönen GET yanıtlarını ve commit sonrası kaybolan ağ cevabıyla tekrarı kapsar.

Bu testler davranışın korunmasına kanıt sağlar; tek başına SOLID uyumunu kanıtlamaz.
Tasarım gerekçesi, değişiklik nedenlerinin ayrılması ve HTTP/iş kuralı/kalıcılık/görünüm
bağımlılıklarının daraltılmasıdır. Fiziksel mobil cihaz, Safari/Firefox, üretim yükü ve
dağıtık ağ kesintileri bu incelemede doğrulanmadı; ağ senaryoları kontrollü tarayıcı
istekleriyle sınırlıdır. Veri göçü veya uygulama veritabanında sıfırlama yapılmadı.
