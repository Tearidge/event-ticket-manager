export const demoFixtures = [
  ['Şehrin ritmi: caz gecesi', 'Müzik', 'İstanbul · Salon İKSV', 'Şehrin sesine kısa bir ara. Akustik tınılar ve doğaçlamalarla dolu bir caz buluşmasında yerinizi alın.', 65000, 'music-v1'],
  ['Yazılımın yarını', 'Teknoloji', 'İstanbul · Müze Gazhane', 'Yazılım mimarisi, ürün geliştirme ve yeni fikirler üzerine konuşmalar. Deneyimlerini paylaşan mühendislerle tanışın.', 40000, 'technology-v1'],
  ['Seramikle ilk temas', 'Atölye', 'Kadıköy · Stüdyo Daire', 'Toprağı şekillendirin, kendi parçanızı oluşturun. Malzemeler dahil bu başlangıç atölyesi için deneyim gerekmiyor.', 90000, null],
  ['Bir kış akşamı', 'Sahne', 'İstanbul · Moda Sahnesi', 'Gündelik hayatın küçük karşılaşmalarından doğan bir sahne hikâyesi. Tek perdelik bu oyunda birlikte düşünmeye davetlisiniz.', 55000, 'stage-v1'],
  ['Çağdaş bakışlar', 'Sanat', 'Beyoğlu · Galeri Alan', 'Yeni sanatçıların üretimlerini keşfedin. Sergi gezisi ve sanatçı sohbetleriyle farklı bakış açılarına yer açın.', 0, null],
  ['Akustik buluşmalar', 'Müzik', 'Beşiktaş · Açık Sahne', 'Bağımsız müzisyenler, yalın düzenlemeler ve birlikte söylenen şarkılar. Yakın bir sahne deneyimi sizi bekliyor.', 75000, 'music-v1'],
  ['Tribünde buluşalım', 'Spor', 'İstanbul · Demo Spor Alanı', 'Takımını desteklemek ve birlikte sporun heyecanını paylaşmak için örnek bir spor etkinliği.', 50000, 'sports-v1'],
];

export async function seedDemoFixtures(system, admin, now = new Date()) {
  const templates = await system.repositories.templates.list();
  const result = { created: 0, converted: 0, skipped: [] };
  for (const [index, [title, category, location, description, priceMinor, templateKey]] of demoFixtures.entries()) {
    const match = await system.models.Event.findOne({ title });
    const existing = match ? await system.repositories.events.get(String(match._id)) : null;
    if (existing && (!templateKey || existing.bookingMode === 'assigned')) continue;
    if (existing && (existing.status !== 'active' || new Date(existing.startsAt) <= now)) {
      result.skipped.push(title); continue;
    }
    const startsAt = new Date(now);
    startsAt.setUTCDate(startsAt.getUTCDate() + 7 + index * 3);
    startsAt.setUTCHours(16, 0, 0, 0);
    const input = existing ? { title: existing.title, category: existing.category,
      location: existing.location, description: existing.description, startsAt: existing.startsAt }
      : { title, category, location, description, startsAt };
    if (templateKey) {
      const template = templates.find(item => item.key === templateKey);
      if (!template) throw new Error(`Demo yerleşimi bulunamadı: ${templateKey}`);
      const basePrice = existing?.ticketTypes[0]?.priceMinor ?? priceMinor;
      Object.assign(input, { bookingMode: 'assigned', templateId: template.id,
        blockPrices: template.blocks.map((block, i) => ({ blockId: block.id,
          priceMinor: basePrice + (template.blocks.length - i - 1) * 5000,
          description: `${block.name} · ${block.description}. Seçtiğiniz koltuk için geçerlidir.`,
        })),
      });
    } else Object.assign(input, { bookingMode: 'quantity',
      ticketTypes: [{ name: 'Genel giriş', priceMinor, capacity: 80 }, { name: 'Destek bileti', priceMinor: priceMinor + 20000, capacity: 20 }],
    });
    try {
      if (existing) { await system.events.update(admin, existing.id, input); result.converted++; }
      else { await system.events.create(admin, input); result.created++; }
    } catch (error) {
      if (!existing || !['EVENT_LOCKED', 'EVENT_STARTED', 'EVENT_INACTIVE'].includes(error.code)) throw error;
      result.skipped.push(title);
    }
  }
  return result;
}
