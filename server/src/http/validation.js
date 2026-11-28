import { z } from 'zod';
import { AppError } from '../services/errors.js';
import { imageSchema } from './images.js';

export const idSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Geçersiz kayıt kimliği.');
const text = (min, max) => z.string().trim().min(min).max(max);
const date = z.string().datetime({ offset: true });
export const registrationSchema = z.object({
  name: text(2, 80), email: z.email().max(254).transform(v => v.toLowerCase()),
  password: z.string().min(10).max(128),
}).strict();
export const loginSchema = registrationSchema.pick({ email: true, password: true });
export const eventSchema = z.object({
  title: text(3, 120), description: text(20, 4000),
  category: z.enum(['Müzik', 'Teknoloji', 'Sanat', 'Sahne', 'Atölye']),
  location: text(3, 200), startsAt: date,
  image: imageSchema.nullable().optional(),
  ticketTypes: z.array(z.object({
    id: idSchema.optional(), name: text(2, 50),
    priceMinor: z.number().int().min(0).max(100000000),
    capacity: z.number().int().min(1).max(100000),
  }).strict()).min(1).max(2),
}).strict();
export const reservationSchema = z.object({ eventId: idSchema, ticketTypeId: idSchema, quantity: z.number().int().min(1).max(5) }).strict();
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
    throw new AppError('VALIDATION_ERROR', 'Lütfen alanları kontrol edin.', 400,
      Object.fromEntries(result.error.issues.map(issue => [issue.path.join('.'), issue.message])));
  }
  return result.data;
}
