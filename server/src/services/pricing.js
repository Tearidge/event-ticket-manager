import { fail } from './errors.js';

/**
 * @param {{unitPriceMinor:number, quantity:number, currency:string}} input
 * @returns {{subtotalMinor:number, discountMinor:number, totalMinor:number, currency:string}}
 * @throws {import('./errors.js').AppError} INVALID_PRICING_INPUT
 */
export function standardPrice({ unitPriceMinor, quantity, currency }) {
  const total = unitPriceMinor * quantity;
  if (!Number.isSafeInteger(unitPriceMinor) || unitPriceMinor < 0 ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 5 ||
      currency !== 'TRY' || !Number.isSafeInteger(total)) {
    fail('INVALID_PRICING_INPUT', 'Fiyat veya bilet adedi geçersiz.');
  }
  return { subtotalMinor: total, discountMinor: 0, totalMinor: total, currency };
}
