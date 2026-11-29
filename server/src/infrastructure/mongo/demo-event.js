export const ASSIGNED_DEMO_TITLE = 'Demo: Bloklu spor buluşması';

export async function seedAssignedDemo(system, admin, now = new Date()) {
  const existing = await system.models.Event.findOne({ title: ASSIGNED_DEMO_TITLE });
  if (existing) return system.repositories.events.get(String(existing._id));
  const template = (await system.repositories.templates.list()).find(item => item.key === 'sports-v1');
  if (!template) throw new Error('Demo etkinlik için önce yerleşim şablonlarını ekleyin.');
  const startsAt = new Date(now);
  startsAt.setUTCDate(startsAt.getUTCDate() + 21);
  startsAt.setUTCHours(16, 0, 0, 0);
  return system.events.create(admin, {
    title: ASSIGNED_DEMO_TITLE, category: 'Spor', location: 'İstanbul · Demo Tribün Alanı',
    description: 'Blok planından koltuğunu seç, 5 dakika tut ve rezervasyonunu tamamla. A Blok 1000 TL, J Blok 500 TL; diğer bloklar 750 TL. Bu etkinlik örnek bir yerleşim kullanır.',
    startsAt, bookingMode: 'assigned', templateId: template.id,
    blockPrices: template.blocks.map(block => ({ blockId: block.id,
      priceMinor: block.id === 'A' ? 100000 : block.id === 'J' ? 50000 : 75000,
      description: `${block.name} · ${block.description}. Seçtiğiniz koltuk için geçerlidir.`,
    })),
  });
}
