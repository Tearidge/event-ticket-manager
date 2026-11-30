/** Add explicit types to legacy notifications without changing their text/read state. */
export async function backfillNotificationTypes({ Notification }) {
  const options = { timestamps: false };
  await Notification.updateMany({ type: { $exists: false }, dedupKey: /^event-cancel:/ }, { $set: { type: 'event_cancelled' } }, options);
  await Notification.updateMany({ type: { $exists: false }, dedupKey: /^reservation-cancel:/ }, { $set: { type: 'reservation_cancelled' } }, options);
  await Notification.updateMany({ type: { $exists: false } }, { $set: { type: 'general' } }, options);
}
