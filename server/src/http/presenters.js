/**
 * @param {import('../contracts/repositories.js').ImageInfo|null|undefined} imageInfo
 * @param {string} path
 * @returns {string|null}
 */
const imageUrl = (imageInfo, path) => {
  if (!imageInfo) return null;
  if (imageInfo.source === 'external') return imageInfo.url;
  return `${path}?v=${new Date(imageInfo.updatedAt).getTime()}`;
};

/**
 * Maps storage-neutral image metadata to the public HTTP representation.
 * @param {import('../contracts/repositories.js').EventRecord|import('../contracts/repositories.js').EventSummary} record
 */
export function presentEvent({ imageInfo, ...event }) {
  return { ...event, imageUrl: imageUrl(imageInfo, `/api/events/${event.id}/image`) };
}

/** @param {import('../contracts/repositories.js').EventPage} page */
export function presentEventPage(page) {
  return { ...page, items: page.items.map(presentEvent) };
}

/** @param {import('../contracts/repositories.js').ReservationListItem} record */
export function presentReservation({ imageInfo, ...reservation }) {
  return { ...reservation, imageUrl: imageUrl(imageInfo, `/api/me/reservations/${reservation.id}/image`) };
}
