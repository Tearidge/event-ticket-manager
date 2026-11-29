// Validate the calendar date as well as its syntax before converting URL input.
export function validFilterDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function sanitizeDateFilters(params) {
  const clean = new URLSearchParams(params);
  for (const key of ['fromDate', 'toDate']) {
    if (clean.has(key) && !validFilterDate(clean.get(key))) clean.delete(key);
  }
  if (clean.get('fromDate') && clean.get('toDate') && clean.get('toDate') < clean.get('fromDate')) clean.delete('toDate');
  if (clean.toString() !== params.toString()) clean.delete('page');
  return clean;
}
