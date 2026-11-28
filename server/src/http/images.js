import { z } from 'zod';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const signatures = {
  'image/png': bytes => bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.toString('ascii', 12, 16) === 'IHDR',
  'image/jpeg': bytes => bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes.at(-2) === 255 && bytes.at(-1) === 217,
  'image/webp': bytes => bytes.length >= 20 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' && bytes.readUInt32LE(4) + 8 === bytes.length,
};

// Only bounded raster payloads cross the HTTP boundary. Storage mapping lives in the adapter.
export const imageSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64: z.string().min(4).max(Math.ceil(MAX_IMAGE_BYTES / 3) * 4),
}).strict().superRefine((image, ctx) => {
  const bytes = Buffer.from(image.base64, 'base64');
  if (bytes.length > MAX_IMAGE_BYTES || bytes.toString('base64') !== image.base64 || !signatures[image.contentType](bytes)) {
    ctx.addIssue({ code: 'custom', message: 'Geçerli bir JPEG, PNG veya WebP görseli seçin (en fazla 2 MB).' });
  }
});
