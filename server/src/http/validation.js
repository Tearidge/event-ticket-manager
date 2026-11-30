import { z } from 'zod';
import { AppError } from '../services/errors.js';
import { imageSchema } from './images.js';
import { categories } from '../../../shared/seating.js';
import { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } from '../services/password-policy.js';

export const idSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Geçersiz kayıt kimliği.');
const text = (min, max) => z.string().trim().min(min).max(max);
const date = z.string().datetime({ offset: true });
export const registrationSchema = z.object({
  name: text(2, 80), email: z.email().max(254).transform(v => v.toLowerCase()),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
}).strict();
// Preserve the existing login request contract independently of new-password policy changes.
export const loginSchema = z.object({ email: registrationSchema.shape.email, password: z.string().min(10).max(128) }).strict();
export const profileSchema = z.object({
  name: registrationSchema.shape.name,
  email: registrationSchema.shape.email,
  currentPassword: z.string().min(1).max(128).optional(),
}).strict();
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: registrationSchema.shape.password,
  confirmPassword: z.string().min(1).max(128),
}).strict().refine(data => data.newPassword === data.confirmPassword, {
  path: ['confirmPassword'], message: 'Yeni şifre ve tekrarı eşleşmiyor.',
});
export const eventSchema = z.object({
  title: text(3, 120), description: text(20, 4000),
  category: z.enum(categories),
  bookingMode: z.enum(['quantity', 'assigned']).default('quantity'),
  templateId: idSchema.optional(),
  blockPrices: z.array(z.object({ blockId: text(1, 30), priceMinor: z.number().int().min(0).max(100000000), description: z.string().trim().max(1000).default('') }).strict()).optional(),
  location: text(3, 200), startsAt: date,
  image: imageSchema.nullable().optional(),
  ticketTypes: z.array(z.object({
    id: idSchema.optional(), name: text(2, 50), description: z.string().trim().max(1000).default(''),
    priceMinor: z.number().int().min(0).max(100000000),
    capacity: z.number().int().min(1).max(100000),
  }).strict()).min(1).optional(),
}).strict().superRefine((input, ctx) => {
  if (input.bookingMode === 'quantity' && (!input.ticketTypes || input.templateId || input.blockPrices)) ctx.addIssue({ code: 'custom', path: ['ticketTypes'], message: 'Koltuk seçimsiz etkinlik için bilet seçeneklerini girin.' });
  if (input.bookingMode === 'assigned' && (!input.templateId || !input.blockPrices || input.ticketTypes)) ctx.addIssue({ code: 'custom', path: ['templateId'], message: 'Koltuklu etkinlik için şablon ve blok fiyatlarını girin.' });
});
export const reservationSchema = z.union([
  z.object({ eventId: idSchema, ticketTypeId: idSchema, quantity: z.number().int().min(1).refine(Number.isSafeInteger) }).strict(),
  z.object({ eventId: idSchema, holdId: idSchema, holdRevision: z.number().int().min(0).refine(Number.isSafeInteger) }).strict(),
]);
export const holdSchema = z.object({ seatIds: z.array(z.string().regex(/^[A-Z]+-R\d+-S\d+$/)).min(1) }).strict();
export const reasonSchema = z.object({ reason: z.string().trim().max(500).optional() }).strict();
export const listSchema = z.object({
  search: z.string().trim().max(100).optional(), category: eventSchema.shape.category.optional(),
  from: date.optional(), to: date.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
}).strict().refine(v => !v.from || !v.to || new Date(v.to) > new Date(v.from), { message: 'Bitiş tarihi başlangıçtan sonra olmalıdır.', path: ['to'] });
export const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }).strict();
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError('VALIDATION_ERROR', 'Lütfen alanları kontrol edin.',
      Object.fromEntries(result.error.issues.map(issue => [issue.path.join('.'), issue.message])));
  }
  return result.data;
}
