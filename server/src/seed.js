import { createSystem } from './composition/create-system.js';
import { passwords } from './infrastructure/auth/passwords.js';
import { seedTemplates } from './infrastructure/mongo/template-fixtures.js';
import { seedAssignedDemo } from './infrastructure/mongo/demo-event.js';
import { seedDemoImages } from './infrastructure/mongo/demo-images.js';

const system = await createSystem(process.env.MONGODB_URI);
try {
  await seedTemplates(system.repositories.templates);
  let admin;
  for (const [prefix, role, name] of [['ADMIN', 'admin', 'Demo Yönetici'], ['USER', 'user', 'Demo Kullanıcı']]) {
    const email = process.env[`SEED_${prefix}_EMAIL`]?.toLowerCase();
    const password = process.env[`SEED_${prefix}_PASSWORD`];
    if (!email || !password || password.length < 10 || password.startsWith('replace-')) {
      throw new Error(`SEED_${prefix}_EMAIL ve en az 10 karakter yerel parola ayarlayın.`);
    }
    const existing = await system.repositories.users.findByEmail(email);
    if (existing && existing.role !== role) throw new Error('Seed e-postası farklı bir rolde kayıtlı; otomatik rol değişikliği yapılmadı.');
    const account = existing ?? await system.repositories.users.create({ email, name, role, passwordHash: await passwords.hash(password) });
    if (role === 'admin') admin = account;
  }
  const fixtures = [
    ['Şehrin ritmi: caz gecesi', 'Müzik', 'İstanbul · Salon İKSV', 'Şehrin sesine kısa bir ara. Akustik tınılar ve doğaçlamalarla dolu bir caz buluşmasında yerinizi alın.', 65000],
    ['Yazılımın yarını', 'Teknoloji', 'İstanbul · Müze Gazhane', 'Yazılım mimarisi, ürün geliştirme ve yeni fikirler üzerine konuşmalar. Deneyimlerini paylaşan mühendislerle tanışın.', 40000],
    ['Seramikle ilk temas', 'Atölye', 'Kadıköy · Stüdyo Daire', 'Toprağı şekillendirin, kendi parçanızı oluşturun. Malzemeler dahil bu başlangıç atölyesi için deneyim gerekmiyor.', 90000],
    ['Bir kış akşamı', 'Sahne', 'İstanbul · Moda Sahnesi', 'Gündelik hayatın küçük karşılaşmalarından doğan bir sahne hikâyesi. Tek perdelik bu oyunda birlikte düşünmeye davetlisiniz.', 55000],
    ['Çağdaş bakışlar', 'Sanat', 'Beyoğlu · Galeri Alan', 'Yeni sanatçıların üretimlerini keşfedin. Sergi gezisi ve sanatçı sohbetleriyle farklı bakış açılarına yer açın.', 0],
    ['Akustik buluşmalar', 'Müzik', 'Beşiktaş · Açık Sahne', 'Bağımsız müzisyenler, yalın düzenlemeler ve birlikte söylenen şarkılar. Yakın bir sahne deneyimi sizi bekliyor.', 75000],
    ['Tribünde buluşalım', 'Spor', 'İstanbul · Demo Spor Alanı', 'Takımını desteklemek ve birlikte sporun heyecanını paylaşmak için örnek bir spor etkinliği.', 50000],
  ];
  for (const [index, [title, category, location, description, priceMinor]] of fixtures.entries()) {
    if (await system.models.Event.exists({ title })) continue;
    const startsAt = new Date();
    startsAt.setUTCDate(startsAt.getUTCDate() + 7 + index * 3);
    startsAt.setUTCHours(16, 0, 0, 0);
    await system.repositories.events.create({ title, category, location, description, startsAt,
      ticketTypes: [{ name: 'Genel giriş', priceMinor, capacity: 80 }, { name: 'Destek bileti', priceMinor: priceMinor + 20000, capacity: 20 }] });
  }
  await seedAssignedDemo(system, admin);
  await seedDemoImages(system.models);
  console.log('Örnek veriler, demo görselleri ve koltuklu demo hazır. Hesaplar .env içindeki seed bilgileriyle kullanılabilir. Mevcut hesaplar, bilet bilgileri ve yüklenen görseller korundu.');
} finally { await system.close(); }
