import { ASSIGNED_DEMO_TITLE } from './demo-event.js';

const photo = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200`;
export const demoImages = [
  ['Şehrin ritmi: caz gecesi', 613813],
  ['Yazılımın yarını', 28683737],
  ['Seramikle ilk temas', 4627307],
  ['Bir kış akşamı', 35962860],
  ['Çağdaş bakışlar', 14595876],
  ['Akustik buluşmalar', 10423281],
  ['Tribünde buluşalım', 34170099],
  [ASSIGNED_DEMO_TITLE, 28824213],
].map(([title, id]) => ({ title, url: photo(id), source: `https://www.pexels.com/photo/${id}/` }));

// Seed-only URLs: fill missing covers atomically, preserving uploaded or previously chosen images.
export async function seedDemoImages(models) {
  for (const { title, url } of demoImages) {
    await models.Event.updateMany({ title,
      'image.contentType': { $exists: false }, 'image.data': { $exists: false }, 'image.url': { $exists: false },
    }, { $set: { image: { url } } });
  }
}
