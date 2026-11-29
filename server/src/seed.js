import { createSystem } from './composition/create-system.js';
import { passwords } from './infrastructure/auth/passwords.js';
import { seedTemplates } from './infrastructure/mongo/template-fixtures.js';
import { seedAssignedDemo } from './infrastructure/mongo/demo-event.js';
import { seedDemoImages } from './infrastructure/mongo/demo-images.js';
import { seedDemoFixtures } from './infrastructure/mongo/demo-fixtures.js';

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
  const demos = await seedDemoFixtures(system, admin);
  await seedAssignedDemo(system, admin);
  await seedDemoImages(system.models);
  console.log(`Demo etkinlikleri: ${demos.created} yeni, ${demos.converted} koltukluya dönüştürüldü. Korunan kilitli/geçmiş kayıtlar: ${demos.skipped.length}.`);
  if (demos.skipped.length) console.log('Korunan demolar: ' + demos.skipped.join('; '));
  console.log('Örnek veriler ve görseller hazır. Temiz seed: 6 koltuklu, 2 koltuk seçimsiz etkinlik. Mevcut hesaplar, rezervasyon geçmişi ve görseller korundu.');
} finally { await system.close(); }
