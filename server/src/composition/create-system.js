import mongoose from 'mongoose';
import { createModels } from '../infrastructure/mongo/models.js';
import { createRepositories, createTransactionRunner } from '../infrastructure/mongo/repositories.js';
import { passwords } from '../infrastructure/auth/passwords.js';
import { createAuthService } from '../services/auth.js';
import { createEventService } from '../services/events.js';
import { createReservationService } from '../services/reservations.js';
import { standardPrice } from '../services/pricing.js';
import { createSeatingService } from '../services/seating.js';
import { createNotificationService } from '../services/notifications.js';
import { backfillNotificationTypes } from '../infrastructure/mongo/migrations.js';

export async function createSystem(uri, { clock = () => new Date(), calculatePrice = standardPrice } = {}) {
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 10000 }).asPromise();
  try {
    const models = createModels(connection);
    await Promise.all(Object.values(models).map(model => model.init()));
    await backfillNotificationTypes(models);
    const repositories = createRepositories(models);
    const runInTransaction = createTransactionRunner(connection, models);
    return {
      connection, models, repositories,
      auth: createAuthService({ users: repositories.users, passwords }),
      events: createEventService({ ...repositories, runInTransaction, clock }),
      reservations: createReservationService({ ...repositories, runInTransaction, calculatePrice, clock }),
      seating: createSeatingService({ ...repositories, runInTransaction, calculatePrice, clock }),
      notifications: createNotificationService({ notifications: repositories.notifications }),
      close: () => connection.close(),
    };
  } catch (error) { await connection.close(); throw error; }
}
