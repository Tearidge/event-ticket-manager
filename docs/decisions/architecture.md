# Mimari ve kararlar

## Kapsam

JavaScript, React, Express ve MongoDB. User/admin, rezervasyon, etkinlik yönetimi,
site içi bildirim, blok bazlı koltuk seçimi ve 5 dakikalık tutma. Gerçek ödeme/iade,
dış bildirim ve yayınlama yok.
Yeni özellikten önce etki analizi ve önemli değişiklikler için kullanıcı onayı gerekir.

## Sorumluluklar ve bağımlılık yönü

`http/app.js` → `services/*` → `contracts/repositories.js` sözleşmeleri.
`infrastructure/mongo/*` bu sözleşmeleri uygular. `composition/create-system.js`
uygulamaları servis factory'lerine dışarıdan verir. Servisler HTTP/Mongoose import etmez.
Sözleşmeler JSDoc, hata kodları ve çalıştırılabilir davranış testleriyle ifade edilir.

AppError code/message/fields taşır; HTTP durumları yalnız `http/error-status.js` içinde
eşlenir. Mongo adaptörünün dönüştürdüğü hatalar da bu sözleşmededir. Ortak parola
politikası kayıt ve şifre değiştirme servislerinde uygulanır. Update şablon okuması
transaction repository'sini kullanır; aynı yerleşimin snapshot'ı korunur.
Koltuk ekranının rezervasyon yaşam döngüsü tek custom hook'tadır; görünüm HTML ve blok
gezinmesini yönetir. [Bulgular, korunan tercihler ve regresyon sınırları](solid-review.md).

`contracts/repositories.js` mevcut metotların parametrelerini, entity/snapshot biçimlerini,
null/false ve hata davranışlarını tanımlar. Auth, etkinlik, rezervasyon, koltuk ve bildirim
factory'leri bu tipleri `@param` üzerinden kullanır; Mongo repository ve transaction
factory'lerinin dönüşleri aynı sözleşmelere bağlanır. Yazma sorguları await edilebilir
metadata döndürdüğü için PromiseLike<WriteResult/DeleteResult> olarak belirtilir; bunlar
güncellenmiş entity veya başarı boolean'ı değildir. Archive sayaçları korur,
releaseHeldForEvent yalnız held kayıtları siler, notifications.remove sahiplik filtresiyle
boolean döndürür. JSDoc runtime doğrulaması eklemez; iş kuralları servislerde kalır.

`services/notification-messages.js` saf eventCancelledNotification ve
reservationCancelledNotification fonksiyonlarıyla alıcı, type, başlık, metin ve dedupKey
üretir; iade cümlesi de buradadır. İş akışları yalnız bu nesneleri transaction içinde
kaydeder. Dil veya anahtar formatı değişikliği iptal servisine taşınmaz; yeni servis/desen yoktur.

Mongo adaptörü imageInfo (yükleme varlığı/tarihi veya kayıtlı harici URL) döndürür.
`http/presenters.js` public ve rezervasyon sahibine özel imageUrl adreslerini ve v
parametresini üretir; mevcut HTTP yanıt biçimi korunur. Repository API rotasını bilmez.
Public listeye now değeri etkinlik servisindeki clock'tan geçirilir; admin listesi
başlangıç saatinden bağımsızdır. Kalıcılık timestamp'leri ayrı metadata olarak kalır.

### SRP

Koltuk seçimsiz tür kimliklerinin benzersizliği ve etkinliğe aidiyeti etkinlik servisinde,
güncelleme transaction'ı içinde doğrulanır. Yeni türler kimliksiz gelir; Mongo adaptörü
kimliği üretir. Bu kural yalnız HTTP doğrulamasına bırakılmaz; doğrudan servis çağrısı
da aynı kontrolü kullanır. Tahsis sorgusu ayrıca eşleşen kimliğin tam bir kez bulunmasını
ister; eski bozuk veride ikinci türün kapasitesiyle ilk türün sayacı artırılamaz.

- `http/validation.js`: API sınırında girdi doğrulama.
- `http/security.js`: cookie dışındaki CSRF, header ve giriş sınırı.
- `services/reservations.js`: rezervasyon iş akışı, sahiplik, fiyat ve iptal.
- `services/events.js`: etkinlik yönetimi ve düzenleme kısıtları.
- `services/seating.js`: koltuk seçimi, blok kalemleri, tutma sahipliği ve süresi.
- `services/notifications.js`: bildirim listeleme, oturum/sahiplik sınırı ve bulunamadı davranışı;
  HTTP yalnız girdi doğrular ve servisi çağırır. Repository okundu işlemini kullanıcı kimliğiyle sınırlar.
- `shared/seating.js`: bloklardan koltuk üretimi; framework veya veritabanı içermez.
- `infrastructure/mongo/repositories.js`: MongoDB sorguları ve transaction adaptörü.
- `infrastructure/auth/passwords.js`: parola hash ve doğrulama.

### OCP

`createReservationService` fiyatlayıcı alır; `pricing.js` standart uygulamadır.
`server/tests/unit/rules.test.js` indirimli bir fonksiyon vererek aynı rezervasyon
akışının farklı fiyatla çalıştığını gösterir. `server/tests/unit/seating.test.js` aynı
sözleşmeyi birden fazla blokla doğrular. Ödeme sağlayıcısı için bugün strateji yoktur.
Rezervasyon türlerinin quantity/assigned ayrımı aynı serviste koşulludur; yeni tür eklemek
servisi değiştirmeyi gerektirir. Tür genişletmede OCP iddiasında bulunulmaz; gerekli
refaktör yeni türün iş kurallarıyla birlikte değerlendirilir.

### LSP

Değiştirilebilir fiyatlayıcı aynı para biriminde tam sayı kuruş ve aynı quote alanlarını
döndürmelidir; hata AppError sözleşmesine uymalıdır. Repository test doubles ve Mongo
adaptörü eksik okumada null, kimliklerde string, tarihlerde Date kullanır. İşlem callback'i
tekrar çalışabileceğinden dış servis yan etkisi içeremez. Bu, keyfi bir adapter'ın doğru
olduğuna dair bir iddia değildir; yeni adapter aynı sözleşme testleriyle doğrulanmalıdır.

### ISP

Auth servisi yalnız users ve passwords alır. Rezervasyon servisi yalnız kullandığı
rezervasyon okuma ve transaction yeteneklerini alır. Bildirim sağlayıcısı gibi henüz
gerekmeyen genel arayüzler yoktur. Repository yetenekleri mevcut iş akışına göre küçüktür;
her CRUD işlemi için yapay bir sınıf oluşturulmaz.

### DIP

Clock, fiyatlayıcı, repository ve transaction runner composition root'tan sağlanır.
Servis unit testleri veritabanı veya Express olmadan çalışır. Transaction'ın altyapı
uygulaması MongoDB session'ını içeride tutar; service'e session nesnesi sızmaz.

## Karar: Modüler tek backend

- Gerekçe: Kısa teslim süresi; bir süreç, tek veritabanı ve açık bağımlılık sınırları.
- Alternatif: Tam Clean Architecture/DDD veya mikroservis.
- Bedel/sınır: Dağıtık ölçekleme hedeflenmez; ileride ölçülen ihtiyaca göre ayrılır.

## Karar: MongoDB transaction ve gömülü bilet türleri

- Gerekçe: Etkinlikte bilet seçenekleri veya fiyatlanan bloklar gömülüdür; koşullu atomik kontenjan güncellemesi kolaydır.
  Rezervasyon, kontenjan ve bildirim çok kayıt değiştirdiğinde tek transaction kullanılır.
- Koltuklar için ayrı SeatHold/SeatAllocation koleksiyonları eklendi. Etkinlik+koltuk
  benzersizliği ve transaction içinde etkinliğe yazma, yarışları önler. Ayrıntı: [Koltuk modeli](../seating.md).
- Bedel/sınır: Replica set gerektirir. Tek etkinliğe yoğun yazma aynı belge üzerinde yarışır.
  Büyük etkinlik toplu iptalleri bugün tek transaction'dadır; çok büyük hacimde job/outbox gerekir.

## Karar: Oturum cookie'si

- Gerekçe: MongoDB session store, HttpOnly ve SameSite=Lax; açık çıkış davranışı.
- Alternatif: JWT ve token yenileme/iptal altyapısı.
- Bedel/sınır: Sunucuda oturum saklama, CSRF koruması ve ek DB erişimi.
  Giriş sınırlaması tek süreç belleğindedir; çoklu instance için paylaşılan store gerekir.
  HTTPS yayın hazırlığı bu kapsamda doğrulanmadı.

## Karar: Geçmişi koruyan silme

- Gerekçe: Rezervasyonsuz fiziksel silme; geçmiş varsa zorunlu gerekçe ile `removed`.
  Aktif rezervasyonlar iptal edilir ve her rezervasyon için kalıcı bildirim eklenir.
- Alternatif: Rezervasyonlu silmeyi tamamen yasaklamak; kullanıcı bunu istemedi.
- Bedel/sınır: Silinen etkinlik admin/geçmişte durur; kullanıcı listesi/detayından kaldırılır.

## İş kuralları

- Para: TRY, kuruş cinsinden tam sayılar. Toplam backend'de hesaplanır ve snapshot saklanır.
- Tarih: UTC Date; giriş/gösterim Europe/Istanbul (UTC+03:00).
- Rezervasyon: Koltuk seçimsiz modelde tek seçenekten pozitif adet; koltuklu modelde
  farklı bloklardan seçim. Beş bilet ve iki seçenek sınırları kaldırıldı.
  Başlangıç anında rezervasyon/kullanıcı iptali kapanır.
- Geçmiş veya aktif tutma varsa tarih/model/yerleşim/tür sayısı/bilet adı/fiyatı kilitli;
  kapasite reserved altına inmez. Açıklama düzenlenebilir; snapshot'lar korunur.
- Kategori ile mekân yerleşimi bağımsızdır. Tüm şablonlar her kategoride seçilebilir;
  kategori değişikliği aynı yerleşim ve fiyatları korur. Şablondaki kategori yalnız örnek kullanım etiketidir.
- Etkinlik iptali başlangıçtan önce; yayından kaldırma geçmişi koruyarak sonradan da yapılabilir.
- İptalde yalnız aktif rezervasyon varsa gerekçe zorunludur. Önceden iptal edilmiş
  rezervasyon geçmişi tek başına gerekçe gerektirmez. Silmede geçmiş varsa gerekçe zorunludur.
- İptal edilmiş etkinlik yeniden açılamaz.
- Request key user kapsamında unique. Aynı içerik aynı sonucu, farklı içerik 409 döndürür.
  İptal edilmiş rezervasyonun aynı request key ile tekrarı yeni rezervasyon açmaz.
- Etkinlik yazıları rezervasyon/düzenleme/silme yarışını aynı belge üzerinde seri hale getirir.
- Transaction retry'ları saf DB işlemleridir. Hata tüm transaction'ı geri alır.
- Kullanıcı yalnız kendi rezervasyon ve bildirimlerine erişir. Admin rolü kayıt isteğinden alınmaz.
- Para ödenmiş kabul edilir; gerçek para işlemi ve iade takibi yoktur.
  Bildirim, rezervasyonda kaydedilmiş tutarın iade edileceğini söyler.
- Bildirim MongoDB'de kalır; okundu işareti silmez. Giriş/sayfa açılışı/odağa dönüşte kontrol edilir.

## Arayüz

Liste URL'sindeki tarih filtreleri önce biçim ve takvim günü açısından doğrulanır;
geçersiz veya ters bitiş tarihi ve eski sayfa numarası URL'den replace ile temizlenir.
Doğrulanmamış tarihte toISOString çağrılmaz. Uygulamanın mevcut Error Boundary'si
beklenmeyen render hatalarında yenileme ekranı sağlar; filtre temizleme onun yerine geçmez.
Admin detay servisi editRestrictions döndürür. Form rezervasyon/tutma kilidini gösterir;
disabled tarih ve mekân değerlerini FormData'dan beklemek yerine kayıtlı değerlerle
gönderir. Backend eşzamanlı değişikliklere karşı kilitleri transaction içinde tekrar denetler.

Başlamış etkinliği arşivlemek mevcut removed durumuyla temsil edilir; yeni durum
eklenmez. Repository'deki archive, finish'ten ayrı olarak satış sayaçlarını korur.
Arşivleme rezervasyonları değiştirmez veya bildirim oluşturmaz. Başlangıç sınırı,
koltuk tahsislerinin korunması ve tekrarlı istek davranışı gerçek Mongo testlerindedir.

Üst gezinmenin altında `ibe-main` referansından alınan geniş fotoğraflı arama alanı,
masaüstünde solda kategori/tarih filtreleri,
mobilde açılır filtre paneli. Yakınlık ve ortak yüzeylerle bilgi grupları; kart, buton,
etiket ve boşluklarda token tutarlılığı. Özgün kategori çizimleri SVG'dir. Arama alanının
fotoğrafı `client/public/images/search-hero.png` içinde yereldir; harici font/görsel servisi
gerekmez. Native dialog klavye odağını ve modal davranışı sağlar.
Loading, empty, error, success, sold-out durumları; durum adı ve renk birlikte kullanılır.

Palet kaynağı: kullanıcının `ibe-main/RenkPaleti.txt` dosyası: #229799, #424242,
#48CFCB, #F5F5F5. Açık gri zemin/beyaz kart ayrımı referansın style.css yapısıyla uyumludur.
Turkuaz düğmeler, aqua hover/vurgu ve beyaz, ince üst gezinme kullanılır (masaüstü 64 px,
mobil ana sıra 60 px). Okunabilirlik için koyu metin ve turkuazın koyu odak tonları kullanılır;
kartlar zeminden ayrılır ve hafif gölgelidir. Yerel form kontrolleri açık temadadır.
Üst gezinmede Keşfet bağlantısı yoktur; logo ana sayfaya döner. Arama kutusu ve Ara düğmesi
dolgu ve kenarlıklarıyla ayrı kontroller olarak görünür.

Arama alanı `features/events/search-hero.jsx` ve kendi CSS dosyasında ayrılmıştır.
Referanstaki başlık, arka plan ve bant alınmıştır. Popüler başlığı ve kısayol etiketleri
kullanıcı isteğiyle kaldırılmıştır. Aramada mevcut filtreler korunur, sayfa numarası sıfırlanır.
Arama yalnız mevcut başlık/mekân alanlarını kapsar; sanatçı alanı eklenmemiştir.
Mobilde arama kutusu/buton dikey yerleşir; hareket azaltma tercihinde bant durur.

## Bildirim menüsü

Bildirim erişimi üst barda küçük kare zil ve açılır önizleme ile sağlanır; geniş bildirim
bandı kaldırılmıştır. Son beş bildirim gösterilir, tüm geçmiş ve okundu işlemi mevcut
bildirim sayfasındadır. Etkinlik iptalleri açık `type: 'event_cancelled'` alanıyla
ayırt edilip kırmızı gösterilir; istemci dedupKey biçimini yorumlamaz. Diğer türler
reservation_cancelled ve general'dır. Açılışta yalnız eksik type alanları idempotent
geçişle doldurulur; eski anahtar biçimi yalnız bu uyumluluk adımında okunur. Mevcut
metin, readAt, oluşturma/güncelleme zamanı ve açıkça verilmiş type değiştirilmez.
Önizleme açmak okundu yapmaz. Okundu işleminden sonra sayaç yenilenir. Panel Escape,
dışarı tıklama veya odağın dışarı taşınmasıyla kapanır; Escape odağı zil düğmesine döndürür.
Mobil panel ekranın sağında ve ölçülen üst barın altında konumlanır.

Tek bildirim silme, bildirim servisi ve kullanıcı kimliğiyle sınırlanan atomik repository
deleteOne sorgusuyla yapılır; HTTP yalnız kimliği doğrular ve 204 döner. Bildirim kaydı
silinir, rezervasyon/iade verisi korunur. Panel ve sayfa aynı yenileme olayıyla sayaç ve
listeyi günceller; son sayfa boşsa önceki sayfaya dönülür. Panel eski ağ yanıtının yeni
listeyi ezmesini istek sırasıyla önler. Sahiplik/CSRF ve tekrarlı silmenin 404 davranışı
API testlerinde, iki yüzeyden silme ve sayaç/sayfalama masaüstü/mobil testlerindedir.

## Etkinlik detay görünümü

Etkinlik detayı, `ibe-main/etkinlik-melike-sahin.html` referansındaki koyu görsel başlık,
beyaz içerik kartı, afiş ve hızlı bilet düzenini `features/events/detail.jsx` / `detail.css`
içinde uygular. Kategori, açıklama, mekân, tarih ve fiyat mevcut API alanlarından gelir.
Detay / Biletler / Etkinlik Kuralları menüsü sayfadaki bölümlere kaydırır ve aktif bölümü
izler. Üst bar yüksekliği ResizeObserver ile ölçülür; menü ve kaydırma payı, girişten
sonra mobilde büyüyen gezinmeye de uyum sağlar. Hareket azaltma tercihinde kaydırma anlıktır.
Adet ve koltuk seçimi bileşenlerinin rezervasyon sözleşmeleri değişmez. Kadro, puan,
yorum, yaş sınırı veya yeni iptal politikası eklenmemiştir; kurallar mevcut davranışı anlatır.

## Karar: Etkinlik başına tek, sınırlı boyutta raster görsel

Demo kapakları için seed'e özel `image.url` desteği de vardır; binary yükleme varsa
öncelik ondadır. `imageUrl` okuma sözleşmesi değişmez; genel admin URL girdisi veya
sunucu taraflı URL indirme eklenmez. Rezervasyon listesi, güncel görsel/kategori bilgisini
tek toplu etkinlik sorgusuyla ekler. Yüklenen görseli iptal sonrası okumak için rezervasyon
servisinde sahiplik doğrulayan ayrı uç kullanılır. [Kaynaklar ve sınırlar](../demo-images.md).

- Karar: JPEG/PNG/WebP, en fazla 2 MB; MongoDB etkinlik belgesinde Buffer ve contentType.
- Gerekçe: Küçük MVP'de yeni paket/servis gerekmez; etkinlik ve görsel tek belgeyle atomik kaydolur.
  `http/images.js` girdi doğrular, Mongo adaptörü base64/Buffer eşlemesini yapar.
- Alternatif: Harici URL veya dosya/object storage. URL dosya yüklemeyi sağlamaz;
  ayrı depolamada kayıt ve dosya yaşam döngüsü ayrıca yönetilmelidir.
- Bedel/sınır: Base64 JSON aktarımında yaklaşık üçte bir ek boyut; çok sayıda/büyük görsel
  için uygun değildir. O ihtiyaçta depolama adaptörü ve veri göçü ayrıca önerilir.
- Okuma: Binary alan varsayılan sorgulardan hariçtir. Liste/detay JSON'unda yalnız imageUrl
  vardır. Ayrı image ucu aktif etkinliklerde public, kapalı etkinliklerde admin erişimlidir.
- Uyumluluk: Eski kayıtlarda image gerekmez; mevcut kategori çizimi fallback olur.
  Düzenlemede image alanı yoksa korunur, null ise kaldırılır. Veritabanı sıfırlanmaz.

## Karar: Hesap düzenleme ve oturum sürümü

Kullanıcının onayladığı kapsam: ad/e-posta düzenleme ve mevcut şifreyle şifre değiştirme.
Yeni sağlayıcı, paket veya genel hesap yönetimi soyutlaması eklenmedi. İş kuralları auth
servisinde; Zod gövde doğrulaması HTTP katmanında, hash işlemleri mevcut parola adaptöründe,
atomik güncelleme Mongo repository'sindedir. Rol ve hesap kimliği değiştirilemez.

User belgesinde `authVersion` varsayılan 0'dır. Oturum açarken doğrulanan kullanıcı
anlık görüntüsündeki sürüm session'a yazılır; her istekte mevcut sürümle karşılaştırılır.
Eksik eski alanlar 0 kabul edilir; veri sıfırlama veya toplu göç gerekmez. E-posta/şifre
değişikliğinde tek belge güncellemesiyle sürüm artırılır. Diğer oturumlar sonraki istekte
geçersiz olur; kullanılan oturum yeniden oluşturulup güncel sürüm ve CSRF ile kaydedilir.
Geçersiz oturum anonim oturuma çevrilir; kullanıcı yeni bilgileriyle tekrar giriş yapabilir.

Güncelleme, okunan hash ve sürümü koşul olarak kullanır. Doğrulamadan sonra paralel
bir işlem şifreyi değiştirmişse eski doğrulamayla yazma yapılmaz (`ACCOUNT_CHANGED`).
Giriş de doğrulanan sürümü korur; parola doğrulanırken değişmişse yeni sürümden yetki
alamaz. E-posta benzersiz indeksi paralel çakışmayı engeller. Sürüm/hash HTTP'ye çıkmaz.
Ad değişikliği sürümü artırmaz. Aynı anda yapılan ad düzenlemelerinde son kayıt geçerlidir.

Sözleşmeler ve hatalar API belgesindedir. Birim testleri doğrulama ve eşzamanlı giriş
sınırını; gerçek Mongo API testleri eski/yeni kimlik bilgilerini, iki oturumu, eşzamanlı
şifre değişikliğini, rol enjeksiyonunu ve sürümsüz eski hesabı kapsar. Masaüstü/mobil
testleri formları, hataları, yenilemede kalıcılığı ve yeni bilgilerle girişi doğrular.
Mevcut rezervasyon/bildirim/koltuk testleri hesap kimliği korunurken davranışı denetler.
Sınır: oturum sürümü kontrolünden önce başlamış istekler tamamlanabilir; iptal sonraki
isteklerde etkilidir. E-posta sahipliği doğrulama ve şifremi unuttum bu kapsamda değildir.

## Araç sınırları

Mongoose şemaları veri erişiminde; Zod API doğrulamasında; Express HTTP katmanında kalır.
React state ve native form yeterlidir; Redux, DI container, UI kit veya form kütüphanesi yoktur.
Her yeni bağımlılık ihtiyaç ve mevcut araçlarla çözüm açısından değerlendirilmelidir.
