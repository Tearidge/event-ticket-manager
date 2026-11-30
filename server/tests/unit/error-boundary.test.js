import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { AppError, fail } from '../../src/services/errors.js';
import { createApp } from '../../src/http/app.js';

// Captured from the API's error statuses before the layer separation.
const previousStatuses = {
  "UNAUTHENTICATED": 401,
  "CURRENT_PASSWORD_REQUIRED": 400,
  "CURRENT_PASSWORD_INVALID": 400,
  "ACCOUNT_CHANGED": 409,
  "EMAIL_EXISTS": 409,
  "INVALID_CREDENTIALS": 401,
  "FORBIDDEN": 403,
  "NOT_FOUND": 404,
  "EVENT_INACTIVE": 409,
  "EVENT_STARTED": 409,
  "INVALID_TICKET_ID": 400,
  "DUPLICATE_TICKET_ID": 400,
  "TEMPLATE_NOT_FOUND": 404,
  "INVALID_BLOCK_PRICES": 400,
  "INVALID_START": 400,
  "DUPLICATE_TICKET_NAME": 400,
  "REASON_REQUIRED": 400,
  "INVALID_REASON": 400,
  "EVENT_LOCKED": 409,
  "CAPACITY_BELOW_RESERVED": 409,
  "INVALID_PRICING_INPUT": 400,
  "IDEMPOTENCY_CONFLICT": 409,
  "INVALID_HOLD_REVISION": 400,
  "INVALID_IDEMPOTENCY_KEY": 400,
  "INVALID_QUANTITY": 400,
  "HOLD_REQUIRED": 409,
  "HOLD_EXPIRED": 409,
  "HOLD_CHANGED": 409,
  "SEAT_UNAVAILABLE": 409,
  "INVALID_SELECTION": 400,
  "TICKET_NOT_FOUND": 404,
  "INSUFFICIENT_CAPACITY": 409,
  "NOT_SEATED": 409,
  "INVENTORY_CONFLICT": 409,
  "DUPLICATE_EMAIL": 409,
  "IDEMPOTENCY_RACE": 409,
  "CSRF_INVALID": 403,
  "RATE_LIMITED": 429,
  "VALIDATION_ERROR": 400
};
describe('Application errors and HTTP compatibility', () => {
  it('application errors carry code/message/fields without transport status', () => {
    expect.assertions(3);
    try { fail('INVALID_SELECTION', 'Selection message', { seatIds: 'invalid' }); }
    catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({ code: 'INVALID_SELECTION', message: 'Selection message', fields: { seatIds: 'invalid' } });
      expect(error).not.toHaveProperty('status');
    }
  });
  it('HTTP preserves every existing status and error payload, including adapter error codes', async () => {
    let failure;
    const system = { auth: { current: async () => null }, events: { list: async () => { throw failure; } } };
    const app = createApp({ system, secret: 'unit-test-secret-at-least-32-characters', origin: 'http://localhost:5173' });
    for (const [code, status] of Object.entries(previousStatuses)) {
      failure = new AppError(code, 'Original message', { input: 'Original field' });
      const result = await request(app).get('/api/events');
      expect(result.status, code).toBe(status);
      expect(result.body).toEqual({ error: { code, message: 'Original message', fields: { input: 'Original field' } } });
    }
    failure = new AppError('FUTURE_BUSINESS_ERROR', 'Default message');
    const result = await request(app).get('/api/events');
    expect(result.status).toBe(400);
    expect(result.body.error).toEqual({ code: 'FUTURE_BUSINESS_ERROR', message: 'Default message' });
  });
});
