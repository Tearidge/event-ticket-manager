// Small demonstration layouts, not replicas of real venues. No event prices live here.
const block = (id, rows, seatsPerRow, x, y, description) => ({
  id, name: `${id} Blok`, rows, seatsPerRow, x, y, description,
});
const theatre = (rows, seats) => ['A', 'B', 'C', 'D', 'E', 'F'].map((id, i) =>
  block(id, rows, seats, i % 2, Math.floor(i / 2), ['Ön bölüm', 'Orta bölüm', 'Arka bölüm'][Math.floor(i / 2)]));

export const templateFixtures = [
  { key: 'music-v1', name: 'Bölümlü konser salonu', category: 'Müzik', kind: 'stage', focalLabel: 'SAHNE', version: 1, blocks: theatre(4, 8) },
  { key: 'technology-v1', name: 'Konferans salonu', category: 'Teknoloji', kind: 'stage', focalLabel: 'KONUŞMACI', version: 1,
    blocks: ['A', 'B', 'C', 'D'].map((id, i) => block(id, 4, 6, i % 2, Math.floor(i / 2), i < 2 ? 'Ön bölüm' : 'Arka bölüm')) },
  { key: 'art-v1', name: 'Sanat söyleşisi salonu', category: 'Sanat', kind: 'stage', focalLabel: 'SUNUM ALANI', version: 1,
    blocks: ['A', 'B', 'C'].map((id, i) => block(id, 3, 6, i, 0, ['Sol bölüm', 'Orta bölüm', 'Sağ bölüm'][i])) },
  { key: 'stage-v1', name: 'Tiyatro salonu', category: 'Sahne', kind: 'stage', focalLabel: 'SAHNE', version: 1, blocks: theatre(4, 6) },
  { key: 'workshop-v1', name: 'Küçük grup atölyesi', category: 'Atölye', kind: 'stage', focalLabel: 'EĞİTMEN', version: 1,
    blocks: ['A', 'B', 'C', 'D'].map((id, i) => block(id, 2, 4, i % 2, Math.floor(i / 2), `Çalışma grubu ${i + 1}`)) },
  { key: 'sports-v1', name: 'Tribünlü spor alanı', category: 'Spor', kind: 'arena', focalLabel: 'SAHA', version: 1,
    blocks: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((id, i) => {
      const positions = [[0, 0], [1, 0], [2, 0], [3, 1], [3, 2], [2, 3], [1, 3], [0, 3], [-1, 2], [-1, 1]];
      return block(id, 5, 10, ...positions[i], i < 3 ? 'Kuzey tribünü' : i < 5 ? 'Doğu tribünü' : i < 8 ? 'Güney tribünü' : 'Batı tribünü');
    }) },
];

export async function seedTemplates(repository) {
  for (const template of templateFixtures) await repository.ensure(template);
}
