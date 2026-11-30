import mongoose from 'mongoose';

export function createModels(connection) {
  const { Schema } = mongoose;
  const options = { timestamps: true, versionKey: false };
  const ticket = new Schema({
    name: { type: String, required: true },
    description: { type: String, default: '' }, blockId: String,
    priceMinor: { type: Number, required: true, min: 0 },
    capacity: { type: Number, required: true, min: 1 },
    reserved: { type: Number, default: 0, min: 0 },
  });
  const block = new Schema({
    id: String, name: String, description: String, rows: Number, seatsPerRow: Number,
    x: Number, y: Number,
  }, { _id: false });
  const plan = new Schema({
    templateId: String, key: String, name: String, category: String,
    kind: String, focalLabel: String, version: Number, blocks: [block],
  }, { _id: false });
  const template = new Schema({
    key: { type: String, unique: true, required: true }, name: String, category: String,
    kind: String, focalLabel: String, version: Number, blocks: [block],
  }, options);
  const user = new Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    authVersion: { type: Number, default: 0 },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
  }, options);
  const event = new Schema({
    title: String, description: String, category: String, location: String,
    bookingMode: { type: String, enum: ['quantity', 'assigned'], default: 'quantity' },
    seatingPlan: { type: plan, default: null }, inventoryRevision: { type: Number, default: 0 },
    startsAt: { type: Date, required: true, index: true },
    timezone: { type: String, default: 'Europe/Istanbul' },
    status: { type: String, enum: ['active', 'cancelled', 'removed'], default: 'active', index: true },
    ticketTypes: { type: [ticket], required: true },
    reason: String, finishedAt: Date,
    image: { contentType: String, data: { type: Buffer, select: false }, url: String },
  }, options);
  const reservation = new Schema({
    userId: { type: String, required: true, index: true },
    eventId: { type: String, required: true, index: true },
    ticketTypeId: String, eventTitle: String, startsAt: Date, location: String,
    ticketName: String, quantity: Number, unitPriceMinor: Number,
    bookingMode: { type: String, enum: ['quantity', 'assigned'], default: 'quantity' },
    holdId: String, holdRevision: Number, lineItems: [Schema.Types.Mixed], seats: [Schema.Types.Mixed],
    subtotalMinor: Number, discountMinor: Number, totalMinor: Number,
    currency: { type: String, default: 'TRY' },
    status: { type: String, enum: ['confirmed', 'cancelled'], default: 'confirmed' },
    requestKey: { type: String, required: true }, cancelReason: String, cancelledAt: Date,
  }, options);
  reservation.index({ userId: 1, requestKey: 1 }, { unique: true });
  reservation.index({ holdId: 1 }, { unique: true, partialFilterExpression: { holdId: { $type: 'string' } } });
  const hold = new Schema({
    revision: { type: Number, default: 0, min: 0 },
    userId: { type: String, required: true }, eventId: { type: String, required: true },
    seatIds: [String], seats: [Schema.Types.Mixed], lineItems: [Schema.Types.Mixed],
    subtotalMinor: Number, discountMinor: Number, totalMinor: Number, currency: String,
    expiresAt: { type: Date, required: true }, reservationId: String,
    status: { type: String, enum: ['active', 'confirmed', 'released', 'expired', 'cancelled'], default: 'active' },
  }, options);
  hold.index({ userId: 1, eventId: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
  const allocation = new Schema({
    eventId: { type: String, required: true }, seatId: { type: String, required: true },
    userId: String, holdId: String, reservationId: String,
    status: { type: String, enum: ['held', 'reserved'], required: true }, expiresAt: Date,
  }, options);
  allocation.index({ eventId: 1, seatId: 1 }, { unique: true });
  allocation.index({ eventId: 1, status: 1, expiresAt: 1 });
  const notification = new Schema({
    type: { type: String, enum: ['event_cancelled', 'reservation_cancelled', 'general'], default: 'general' },
    userId: { type: String, required: true, index: true },
    eventId: String, reservationId: String, title: String, message: String,
    dedupKey: { type: String, required: true, unique: true }, readAt: { type: Date, default: null },
  }, options);
  return {
    User: connection.model('User', user), Event: connection.model('Event', event),
    Reservation: connection.model('Reservation', reservation), Notification: connection.model('Notification', notification),
    SeatingTemplate: connection.model('SeatingTemplate', template),
    SeatHold: connection.model('SeatHold', hold), SeatAllocation: connection.model('SeatAllocation', allocation),
  };
}
