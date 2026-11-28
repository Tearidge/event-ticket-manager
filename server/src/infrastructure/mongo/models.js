import mongoose from 'mongoose';

export function createModels(connection) {
  const { Schema } = mongoose;
  const options = { timestamps: true, versionKey: false };
  const ticket = new Schema({
    name: { type: String, required: true },
    priceMinor: { type: Number, required: true, min: 0 },
    capacity: { type: Number, required: true, min: 1 },
    reserved: { type: Number, default: 0, min: 0 },
  });
  const user = new Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
  }, options);
  const event = new Schema({
    title: String, description: String, category: String, location: String,
    startsAt: { type: Date, required: true, index: true },
    timezone: { type: String, default: 'Europe/Istanbul' },
    status: { type: String, enum: ['active', 'cancelled', 'removed'], default: 'active', index: true },
    ticketTypes: { type: [ticket], required: true },
    reason: String, finishedAt: Date,
    image: { contentType: String, data: { type: Buffer, select: false } },
  }, options);
  const reservation = new Schema({
    userId: { type: String, required: true, index: true },
    eventId: { type: String, required: true, index: true },
    ticketTypeId: String, eventTitle: String, startsAt: Date, location: String,
    ticketName: String, quantity: Number, unitPriceMinor: Number,
    subtotalMinor: Number, discountMinor: Number, totalMinor: Number,
    currency: { type: String, default: 'TRY' },
    status: { type: String, enum: ['confirmed', 'cancelled'], default: 'confirmed' },
    requestKey: { type: String, required: true }, cancelReason: String, cancelledAt: Date,
  }, options);
  reservation.index({ userId: 1, requestKey: 1 }, { unique: true });
  const notification = new Schema({
    userId: { type: String, required: true, index: true },
    eventId: String, reservationId: String, title: String, message: String,
    dedupKey: { type: String, required: true, unique: true }, readAt: { type: Date, default: null },
  }, options);
  return {
    User: connection.model('User', user), Event: connection.model('Event', event),
    Reservation: connection.model('Reservation', reservation), Notification: connection.model('Notification', notification),
  };
}
