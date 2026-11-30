import { fail } from './errors.js';

/**
 * @param {import('../contracts/repositories.js').PriceInput} input
 * @returns {import('../contracts/repositories.js').Quote}
 * @throws {import('./errors.js').AppError} INVALID_PRICING_INPUT
 */
export function standardPrice({ lines, unitPriceMinor, quantity, currency }) {
  const items = lines ?? [{ unitPriceMinor, quantity }];
  if (!items.length || currency !== 'TRY' || items.some(line =>
    !Number.isSafeInteger(line.unitPriceMinor) || line.unitPriceMinor < 0 ||
    !Number.isSafeInteger(line.quantity) || line.quantity < 1)) {
    fail('INVALID_PRICING_INPUT', 'Fiyat veya bilet adedi geçersiz.');
  }
  const total = items.reduce((sum, line) => sum + line.unitPriceMinor * line.quantity, 0);
  if (!Number.isSafeInteger(total)) fail('INVALID_PRICING_INPUT', 'Toplam tutar geçersiz.');
  return { subtotalMinor: total, discountMinor: 0, totalMinor: total, currency };
}
