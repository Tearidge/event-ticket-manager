import { AppError } from '../../services/errors.js';

const plain = value => {
  if (!value) return null;
  const { _id, ...rest } = value.toObject ? value.toObject() : value;
  return { ...rest, id: String(_id) };
};
const eventPlain = value => {
  const event = plain(value);
  if (event) {
    event.ticketTypes = event.ticketTypes.map(plain);
    event.imageUrl = event.image?.contentType ? `/api/events/${event.id}/image?v=${new Date(event.updatedAt).getTime()}` : event.image?.url ?? null;
    delete event.image;
  }
  return event;
};
const withImage = ({ image, ...input }) => ({
  ...input,
  ...(image !== undefined ? { image: image === null ? null : { contentType: image.contentType, data: Buffer.from(image.base64, 'base64') } } : {}),
});
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** @returns {import('../../contracts/repositories.js').UnitOfWork} */
export function createRepositories(models, session = null) {
  const { Event, Reservation, User, Notification, SeatingTemplate, SeatHold, SeatAllocation } = models;
  const opts = session ? { session } : {};
  const read = query => session ? query.session(session) : query;
  const create = async (Model, data, mapper = plain) => mapper((await Model.create([data], opts))[0]);
  return {
    events: {
      get: async id => eventPlain(await read(Event.findById(id))),
      getPublic: async id => eventPlain(await read(Event.findOne({ _id: id, status: 'active' }))),
      async getImage(id, admin = false) {
        const event = await read(Event.findOne({ _id: id, ...(admin ? {} : { status: 'active' }) }).select('image.contentType +image.data'));
        if (!event?.image?.data) return null;
        return { contentType: event.image.contentType, bytes: Buffer.from(event.image.data) };
      },
      async list({ search, category, from, to, page = 1, limit = 9 } = {}, admin = false) {
        const filter = admin ? {} : { status: 'active', startsAt: { $gt: new Date() } };
        if (search) filter.$or = ['title', 'location'].map(field => ({ [field]: { $regex: escapeRegex(search), $options: 'i' } }));
        if (category) filter.category = category;
        if (from || to) filter.startsAt = { ...(filter.startsAt ?? {}), ...(from ? { $gte: new Date(from) } : {}), ...(to ? { $lt: new Date(to) } : {}) };
        const [items, total] = await Promise.all([
          read(Event.find(filter).select('-seatingPlan').sort({ startsAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit)),
          read(Event.countDocuments(filter)),
        ]);
        return { items: items.map(eventPlain), total, page, pages: Math.ceil(total / limit) };
      },
      create: input => create(Event, { ...withImage(input), ticketTypes: input.ticketTypes.map(({ id, ...t }) => t) }, eventPlain),
      async update(id, input) {
        const old = await read(Event.findById(id));
        old.set({ ...withImage(input), ticketTypes: input.ticketTypes.map(({ id: ticketId, ...t }) => ({
          ...t, ...(ticketId ? { _id: ticketId } : {}), reserved: old.ticketTypes.id(ticketId)?.reserved ?? 0,
        })) });
        return eventPlain(await old.save(opts));
      },
      async allocate(id, ticketId, quantity, now) {
        const result = await Event.updateOne({
          _id: id, status: 'active', startsAt: { $gt: now },
          ticketTypes: { $elemMatch: { _id: ticketId } },
          // Fail closed for legacy duplicate IDs: the capacity check and positional write must refer to one row.
          $expr: { $and: [
            { $eq: [{ $size: { $filter: { input: '$ticketTypes', as: 't', cond: { $eq: [{ $toString: '$$t._id' }, ticketId] } } } }, 1] },
            { $anyElementTrue: { $map: { input: '$ticketTypes', as: 't', in: {
              $and: [ { $eq: [{ $toString: '$$t._id' }, ticketId] },
                { $gte: [{ $subtract: ['$$t.capacity', '$$t.reserved'] }, quantity] } ],
            } } } },
          ] },
        }, { $inc: { 'ticketTypes.$.reserved': quantity } }, opts);
        return result.modifiedCount === 1;
      },
      async touch(id, now) {
        const result = await Event.updateOne({ _id: id, status: 'active', startsAt: { $gt: now } },
          { $inc: { inventoryRevision: 1 } }, opts);
        return result.modifiedCount === 1;
      },
      async release(id, ticketId, quantity) {
        const result = await Event.updateOne({ _id: id, ticketTypes: { $elemMatch: { _id: ticketId, reserved: { $gte: quantity } } } },
          { $inc: { 'ticketTypes.$.reserved': -quantity } }, opts);
        if (result.modifiedCount !== 1) throw new AppError('INVENTORY_CONFLICT', 'Kontenjan güncellenemedi.', 409);
      },
      finish: (id, status, reason, now) => Event.updateOne({ _id: id }, {
        $set: { status, reason, finishedAt: now, 'ticketTypes.$[].reserved': 0 },
      }, opts),
      archive: (id, reason, now) => Event.updateOne({ _id: id }, {
        $set: { status: 'removed', reason, finishedAt: now },
      }, opts),
      remove: id => Event.deleteOne({ _id: id }, opts),
    },
    templates: {
      list: async category => (await read(SeatingTemplate.find(category ? { category } : {}).sort({ category: 1 }))).map(plain),
      get: async id => plain(await read(SeatingTemplate.findById(id))),
      ensure: template => SeatingTemplate.updateOne({ key: template.key }, { $setOnInsert: template }, { ...opts, upsert: true }),
    },
    holds: {
      get: async id => plain(await read(SeatHold.findById(id))),
      current: async (userId, eventId) => plain(await read(SeatHold.findOne({ userId, eventId, status: 'active' }))),
      hasActive: async (eventId, now) => Boolean(await read(SeatHold.exists({ eventId, status: 'active', expiresAt: { $gt: now } }))),
      create: input => create(SeatHold, input),
      update: async (id, input) => plain(await SeatHold.findByIdAndUpdate(id, { $set: input }, { ...opts, new: true })),
      finish: (id, status, reservationId) => SeatHold.updateOne({ _id: id }, { $set: { status, ...(reservationId ? { reservationId } : {}) } }, opts),
      cancelForEvent: eventId => SeatHold.updateMany({ eventId, status: 'active' }, { $set: { status: 'cancelled' } }, opts),
    },
    allocations: {
      active: async (eventId, now) => (await read(SeatAllocation.find({ eventId,
        $or: [{ status: 'reserved' }, { status: 'held', expiresAt: { $gt: now } }],
      }))).map(plain),
      async claim(eventId, userId, holdId, seatIds, expiresAt, now) {
        await SeatAllocation.deleteMany({ eventId, seatId: { $in: seatIds }, status: 'held', expiresAt: { $lte: now } }, opts);
        const busy = await read(SeatAllocation.exists({ eventId, seatId: { $in: seatIds } }));
        if (busy) throw new AppError('SEAT_UNAVAILABLE', 'Seçilen koltuklardan biri artık müsait değil.', 409);
        await SeatAllocation.insertMany(seatIds.map(seatId => ({ eventId, userId, holdId, seatId, expiresAt, status: 'held' })), opts);
      },
      async confirm(holdId, reservationId, count, now) {
        const result = await SeatAllocation.updateMany({ holdId, status: 'held', expiresAt: { $gt: now } },
          { $set: { status: 'reserved', reservationId }, $unset: { expiresAt: '' } }, opts);
        if (result.modifiedCount !== count) throw new AppError('HOLD_EXPIRED', 'Koltuk tutma süresi doldu. Yeniden seçim yapın.', 409);
      },
      releaseHold: holdId => SeatAllocation.deleteMany({ holdId, status: 'held' }, opts),
      releaseHeldForEvent: eventId => SeatAllocation.deleteMany({ eventId, status: 'held' }, opts),
      releaseReservation: reservationId => SeatAllocation.deleteMany({ reservationId, status: 'reserved' }, opts),
      removeForEvent: eventId => SeatAllocation.deleteMany({ eventId }, opts),
    },
    reservations: {
      findByKey: async (userId, requestKey) => plain(await read(Reservation.findOne({ userId, requestKey }))),
      get: async id => plain(await read(Reservation.findById(id))),
      create: input => create(Reservation, input),
      async listForUser(userId) {
        const items = (await read(Reservation.find({ userId }).sort({ createdAt: -1 }))).map(plain);
        const events = await read(Event.find({ _id: { $in: [...new Set(items.map(item => item.eventId))] } }).select('category image.contentType image.url updatedAt'));
        const byId = new Map(events.map(event => [String(event._id), event]));
        return items.map(item => {
          const event = byId.get(item.eventId);
          return { ...item, category: event?.category ?? null,
            imageUrl: event?.image?.contentType ? `/api/me/reservations/${item.id}/image?v=${new Date(event.updatedAt).getTime()}` : event?.image?.url ?? null };
        });
      },
      listForEvent: async (eventId, status) => (await read(Reservation.find({ eventId, ...(status ? { status } : {}) }).sort({ createdAt: -1 }))).map(plain),
      hasForEvent: async eventId => Boolean(await read(Reservation.exists({ eventId }))),
      cancel: (id, reason, now) => Reservation.updateOne({ _id: id, status: 'confirmed' }, { $set: { status: 'cancelled', cancelReason: reason, cancelledAt: now } }, opts),
      cancelForEvent: (eventId, reason, now) => Reservation.updateMany({ eventId, status: 'confirmed' }, { $set: { status: 'cancelled', cancelReason: reason, cancelledAt: now } }, opts),
    },
    users: {
      get: async id => plain(await read(User.findById(id))),
      findByEmail: async email => plain(await read(User.findOne({ email }))),
      async updateAccount(id, input, expected, revokeSessions) {
        const version = expected.authVersion ?? 0;
        const versionFilter = version === 0
          ? { $or: [{ authVersion: 0 }, { authVersion: { $exists: false } }] }
          : { authVersion: version };
        try {
          return plain(await User.findOneAndUpdate({ _id: id, passwordHash: expected.passwordHash, ...versionFilter },
            { $set: input, ...(revokeSessions ? { $inc: { authVersion: 1 } } : {}) },
            { ...opts, new: true, runValidators: true }));
        } catch (error) {
          if (error.code === 11000) throw new AppError('DUPLICATE_EMAIL', 'E-posta zaten kayıtlı.', 409);
          throw error;
        }
      },
      async create(input) {
        try { return await create(User, input); }
        catch (error) {
          if (error.code === 11000) throw new AppError('DUPLICATE_EMAIL', 'E-posta zaten kayıtlı.', 409);
          throw error;
        }
      },
    },
    notifications: {
      async add(items) { if (items.length) await Notification.insertMany(items, opts); },
      async list(userId, page = 1) {
        const filter = { userId };
        const [items, total, unread] = await Promise.all([
          read(Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20)),
          read(Notification.countDocuments(filter)),
          read(Notification.countDocuments({ ...filter, readAt: null })),
        ]);
        return { items: items.map(plain), unread, page, pages: Math.ceil(total / 20) };
      },
      markRead: async (id, userId) => plain(await Notification.findOneAndUpdate({ _id: id, userId }, { $set: { readAt: new Date() } }, { ...opts, new: true })),
      remove: async (id, userId) => (await Notification.deleteOne({ _id: id, userId }, opts)).deletedCount === 1,
    },
  };
}

/** @returns {import('../../contracts/repositories.js').TransactionRunner} */
export function createTransactionRunner(connection, models) {
  return async work => {
    const session = await connection.startSession();
    try {
      return await session.withTransaction(() => work(createRepositories(models, session)), {
        readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary',
      });
    } catch (error) {
      if (error.code === 11000) {
        if (error.keyPattern?.seatId) throw new AppError('SEAT_UNAVAILABLE', 'Seçilen koltuklardan biri artık müsait değil.', 409);
        throw new AppError('IDEMPOTENCY_RACE', 'İstek zaten işlendi.', 409);
      }
      throw error;
    } finally { await session.endSession(); }
  };
}
