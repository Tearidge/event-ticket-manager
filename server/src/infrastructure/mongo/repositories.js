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
    event.imageUrl = event.image?.contentType ? `/api/events/${event.id}/image?v=${new Date(event.updatedAt).getTime()}` : null;
    delete event.image;
  }
  return event;
};
const withImage = ({ image, ...input }) => ({
  ...input,
  ...(image !== undefined ? { image: image === null ? null : { contentType: image.contentType, data: Buffer.from(image.base64, 'base64') } } : {}),
});
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function createRepositories(models, session = null) {
  const { Event, Reservation, User, Notification } = models;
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
          read(Event.find(filter).sort({ startsAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit)),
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
          $expr: { $anyElementTrue: { $map: { input: '$ticketTypes', as: 't', in: {
            $and: [ { $eq: [{ $toString: '$$t._id' }, ticketId] },
              { $gte: [{ $subtract: ['$$t.capacity', '$$t.reserved'] }, quantity] } ],
          } } } },
        }, { $inc: { 'ticketTypes.$.reserved': quantity } }, opts);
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
      remove: id => Event.deleteOne({ _id: id }, opts),
    },
    reservations: {
      findByKey: async (userId, requestKey) => plain(await read(Reservation.findOne({ userId, requestKey }))),
      get: async id => plain(await read(Reservation.findById(id))),
      create: input => create(Reservation, input),
      listForUser: async userId => (await read(Reservation.find({ userId }).sort({ createdAt: -1 }))).map(plain),
      listForEvent: async (eventId, status) => (await read(Reservation.find({ eventId, ...(status ? { status } : {}) }).sort({ createdAt: -1 }))).map(plain),
      hasForEvent: async eventId => Boolean(await read(Reservation.exists({ eventId }))),
      cancel: (id, reason, now) => Reservation.updateOne({ _id: id, status: 'confirmed' }, { $set: { status: 'cancelled', cancelReason: reason, cancelledAt: now } }, opts),
      cancelForEvent: (eventId, reason, now) => Reservation.updateMany({ eventId, status: 'confirmed' }, { $set: { status: 'cancelled', cancelReason: reason, cancelledAt: now } }, opts),
    },
    users: {
      get: async id => plain(await read(User.findById(id))),
      findByEmail: async email => plain(await read(User.findOne({ email }))),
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
    },
  };
}

export function createTransactionRunner(connection, models) {
  return async work => {
    const session = await connection.startSession();
    try {
      return await session.withTransaction(() => work(createRepositories(models, session)), {
        readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary',
      });
    } catch (error) {
      if (error.code === 11000) throw new AppError('IDEMPOTENCY_RACE', 'İstek zaten işlendi.', 409);
      throw error;
    } finally { await session.endSession(); }
  };
}
