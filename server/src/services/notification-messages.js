/**
 * Shared cancellation wording; this formats text and performs no refund operation.
 * @param {number} amount - Saved reservation total in integer TRY minor units.
 * @returns {string}
 */
export function formatRefund(amount) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(amount / 100) + ' tutarındaki ödemeniz iade edilecektir.';
}
