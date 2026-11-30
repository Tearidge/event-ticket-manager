// HTTP policy for application error codes. Unmapped AppError codes retain the former 400 default.
const statuses = new Map([
  ['UNAUTHENTICATED', 401], ['INVALID_CREDENTIALS', 401],
  ['FORBIDDEN', 403], ['CSRF_INVALID', 403],
  ['NOT_FOUND', 404], ['TEMPLATE_NOT_FOUND', 404], ['TICKET_NOT_FOUND', 404],
  ['ACCOUNT_CHANGED', 409], ['EMAIL_EXISTS', 409], ['DUPLICATE_EMAIL', 409],
  ['EVENT_INACTIVE', 409], ['EVENT_STARTED', 409], ['EVENT_LOCKED', 409],
  ['CAPACITY_BELOW_RESERVED', 409], ['IDEMPOTENCY_CONFLICT', 409], ['IDEMPOTENCY_RACE', 409],
  ['HOLD_REQUIRED', 409], ['HOLD_EXPIRED', 409], ['HOLD_CHANGED', 409],
  ['SEAT_UNAVAILABLE', 409], ['INSUFFICIENT_CAPACITY', 409], ['INVENTORY_CONFLICT', 409], ['NOT_SEATED', 409],
  ['RATE_LIMITED', 429],
]);

export const httpStatusForCode = code => statuses.get(code) ?? 400;
