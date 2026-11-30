/**
 * Executable code stays in adapters/services; these JSDoc types document their boundary.
 * Entity IDs are strings; the current Mongo adapter expects 24 hexadecimal ObjectId strings.
 * HTTP validates that deliberate public API format before calling services. This string
 * contract does not promise arbitrary ID formats across adapters. Repository records use Date; write/filter inputs can also use
 * ISO date strings supplied by validated application input. No Mongoose document or HTTP
 * request is part of the entity contracts. Amounts/quantities/revisions are safe integers.
 * Missing single-record reads return null. Storage failures reject unless stated otherwise.
 * Translated application errors carry code/message/optional fields, never HTTP status.
 * Raw write methods return awaitable driver metadata (not a boolean or updated entity).
 * Services await but do not inspect that metadata; upsertedId is deliberately opaque.
 *
 * @typedef {{id:string, name:string, email:string, role:'admin'|'user'}} Actor
 * @typedef {{createdAt:Date, updatedAt:Date}} Timestamps
 * @typedef {Date|string} DateInput
 * @typedef {() => Date} Clock
 * @typedef {{acknowledged:boolean, matchedCount:number, modifiedCount:number, upsertedCount:number, upsertedId:unknown|null}} WriteResult
 * @typedef {{acknowledged:boolean, deletedCount:number}} DeleteResult
 * @typedef {{unitPriceMinor:number, quantity:number}} PriceLine
 * @typedef {{currency:string, lines:PriceLine[], unitPriceMinor?:number, quantity?:number}|{currency:string, lines?:undefined, unitPriceMinor:number, quantity:number}} PriceInput
 * @typedef {{subtotalMinor:number, discountMinor:number, totalMinor:number, currency:string}} Quote
 * @typedef {(input:PriceInput) => Quote} PriceCalculator
 * A calculator preserves currency and returns nonnegative integer totals, or throws
 * AppError INVALID_PRICING_INPUT. standardPrice currently supports TRY only.
 *
 * @typedef {{id?:string, name:string, description?:string, blockId?:string, priceMinor:number, capacity:number}} TicketWrite
 * @typedef {TicketWrite & {id:string, reserved:number}} Ticket
 * @typedef {{id:string, name:string, rows:number, seatsPerRow:number, x:number, y:number, description:string}} Block
 * @typedef {{key:string, name:string, category:string, kind:'stage'|'arena', focalLabel:string, version:number, blocks:Block[]}} Layout
 * @typedef {Layout & {templateId:string}} SeatingPlan
 * @typedef {Layout & Timestamps & {id:string}} SeatingTemplate
 * @typedef {{contentType:'image/jpeg'|'image/png'|'image/webp', base64:string}} ImageWrite
 * @typedef {{contentType:string, bytes:import('node:buffer').Buffer}} StoredImage
 * @typedef {{source:'upload', updatedAt:Date}|{source:'external', url:string}} ImageInfo
 * @typedef {'active'|'cancelled'|'removed'} EventStatus
 * @typedef {{title:string, description:string, category:string, location:string, startsAt:DateInput, bookingMode?:'quantity'|'assigned', seatingPlan?:SeatingPlan|null, ticketTypes:TicketWrite[], image?:ImageWrite|null}} EventWrite
 * @typedef {Timestamps & {id:string, title:string, description:string, category:string, location:string, startsAt:Date, timezone:string, bookingMode:'quantity'|'assigned', seatingPlan:SeatingPlan|null, inventoryRevision:number, ticketTypes:Ticket[], status:EventStatus, imageInfo:ImageInfo|null, reason?:string, finishedAt?:Date}} EventRecord
 * @typedef {Omit<EventRecord,'seatingPlan'>} EventSummary
 * @typedef {{search?:string, category?:string, from?:DateInput, to?:DateInput, page?:number, limit?:number}} EventQuery
 * @typedef {{items:EventSummary[], total:number, page:number, pages:number}} EventPage
 * @typedef {{id:string, blockId:string, blockName:string, row:number, number:number}} Seat
 * @typedef {PriceLine & {ticketTypeId:string, blockId?:string, name:string, description:string, totalMinor:number}} ReservationLine
 * @typedef {'confirmed'|'cancelled'} ReservationStatus
 * @typedef {Quote & {userId:string, eventId:string, eventTitle:string, startsAt:DateInput, location?:string, bookingMode?:'quantity'|'assigned', ticketTypeId?:string, ticketName:string, quantity:number, unitPriceMinor?:number, holdId?:string, holdRevision?:number, seats?:Seat[], lineItems?:ReservationLine[], status:ReservationStatus, requestKey:string, cancelReason?:string, cancelledAt?:Date}} ReservationWrite
 * @typedef {Omit<ReservationWrite,'startsAt'> & Timestamps & {id:string, startsAt:Date}} Reservation
 * @typedef {Reservation & {category:string|null, imageInfo:ImageInfo|null}} ReservationListItem
 * @typedef {'active'|'confirmed'|'released'|'expired'|'cancelled'} HoldStatus
 * @typedef {Quote & {seatIds:string[], seats:Seat[], lineItems:ReservationLine[], expiresAt:Date}} HoldSelection
 * @typedef {HoldSelection & {eventId:string, userId:string, status:'active', revision?:number}} HoldWrite
 * @typedef {HoldSelection & Timestamps & {id:string, eventId:string, userId:string, status:HoldStatus, revision:number, reservationId?:string}} Hold
 * @typedef {Timestamps & {id:string, eventId:string, seatId:string, userId:string, holdId:string, status:'held'|'reserved', reservationId?:string, expiresAt?:Date}} Allocation
 * @typedef {'event_cancelled'|'reservation_cancelled'|'general'} NotificationType
 * @typedef {{userId:string, eventId?:string, reservationId?:string, type:NotificationType, title:string, message:string, dedupKey:string}} NotificationWrite
 * @typedef {NotificationWrite & Timestamps & {id:string, readAt:Date|null}} Notification
 * @typedef {{items:Notification[], unread:number, page:number, pages:number}} NotificationPage
 * @typedef {{name:string, email:string, passwordHash:string, role:'admin'|'user'}} UserWrite
 * @typedef {Actor & Timestamps & {passwordHash:string, authVersion:number}} User
 * @typedef {{name?:string, email?:string, passwordHash?:string}} AccountUpdate
 * @typedef {{passwordHash:string, authVersion?:number}} AccountSnapshot
 * @typedef {{hash:(password:string)=>Promise<string>, verify:(password:string, encoded?:string)=>Promise<boolean>}} Passwords
 */

/**
 * @typedef {object} Events
 * @property {(id:string)=>Promise<EventRecord|null>} get
 * @property {(id:string)=>Promise<EventRecord|null>} getPublic - Requires active status; start-time checks are service policy.
 * @property {(id:string, admin?:boolean)=>Promise<StoredImage|null>} getImage - Uploaded bytes only; non-admin reads require active status. Default admin=false.
 * @property {(query:EventQuery|undefined, admin:boolean, now:Date)=>Promise<EventPage>} list - Default page=1, limit=9. Public results are active and startsAt > supplied now; no seatingPlan payload. No system-clock policy in this query.
 * @property {(input:EventWrite)=>Promise<EventRecord>} create - Generates ticket IDs; does not retain supplied ticket IDs.
 * @property {(id:string, input:EventWrite)=>Promise<EventRecord>} update - Requires existing event; preserves reserved counts by ticket ID. Omitted image preserves it, null removes it.
 * @property {(id:string, ticketId:string, quantity:number, now:Date)=>Promise<boolean>} allocate - Atomic increase; false for inactive/started/missing event, ambiguous ticket ID or insufficient capacity.
 * @property {(id:string, ticketId:string, quantity:number)=>Promise<void>} release - Atomic decrease; rejects INVENTORY_CONFLICT if no eligible counter.
 * @property {(id:string, now:Date)=>Promise<boolean>} touch - Increments inventoryRevision; false unless event is active/future. Orders concurrent inventory operations.
 * @property {(id:string, status:'cancelled'|'removed', reason:string, now:Date)=>PromiseLike<WriteResult>} finish - Sets terminal status/reason/time and zeroes reserved counts.
 * @property {(id:string, reason:string, now:Date)=>PromiseLike<WriteResult>} archive - Sets removed/reason/time without changing reserved counts or reservations.
 * @property {(id:string)=>PromiseLike<DeleteResult>} remove - Physical event deletion only; service owns history policy and dependent cleanup.
 */

/**
 * @typedef {object} Reservations
 * @property {(userId:string, requestKey:string)=>Promise<Reservation|null>} findByKey
 * @property {(id:string)=>Promise<Reservation|null>} get
 * @property {(input:ReservationWrite)=>Promise<Reservation>} create - Persists price/seat snapshots; unique request and hold constraints are enforced by storage.
 * @property {(userId:string)=>Promise<ReservationListItem[]>} listForUser - Newest first; adds current image metadata/category, not URLs or historical cover snapshots.
 * @property {(eventId:string, status?:ReservationStatus)=>Promise<Reservation[]>} listForEvent - Newest first; omitted status includes all.
 * @property {(eventId:string)=>Promise<boolean>} hasForEvent - Includes cancelled history.
 * @property {(id:string, reason:string, now:Date)=>PromiseLike<WriteResult>} cancel - Changes only confirmed rows; no inventory release or notification side effects here.
 * @property {(eventId:string, reason:string, now:Date)=>PromiseLike<WriteResult>} cancelForEvent - Same transition for all confirmed event rows.
 */

/**
 * @typedef {object} Holds
 * @property {(id:string)=>Promise<Hold|null>} get
 * @property {(userId:string, eventId:string)=>Promise<Hold|null>} current - Active status only; may already be expired by clock. Service checks expiresAt.
 * @property {(eventId:string, now:Date)=>Promise<boolean>} hasActive - Active status and expiresAt > now.
 * @property {(input:HoldWrite)=>Promise<Hold>} create - Default revision=0; one active hold per user/event.
 * @property {(id:string, input:HoldSelection & {revision:number})=>Promise<Hold|null>} update - Sets selection/quote/revision; service controls expiry and revision increment.
 * @property {(id:string, status:Exclude<HoldStatus,'active'>, reservationId?:string)=>PromiseLike<WriteResult>} finish
 * @property {(eventId:string)=>PromiseLike<WriteResult>} cancelForEvent - Marks active holds cancelled; allocation cleanup is separate.
 */

/**
 * @typedef {object} Allocations
 * @property {(eventId:string, now:Date)=>Promise<Allocation[]>} active - All reserved rows plus held rows with expiresAt > now.
 * @property {(eventId:string, userId:string, holdId:string, seatIds:string[], expiresAt:Date, now:Date)=>Promise<void>} claim - Replaces expired held rows for selected seats; rejects SEAT_UNAVAILABLE on contention. Run in transaction for all-or-nothing selection.
 * @property {(holdId:string, reservationId:string, count:number, now:Date)=>Promise<void>} confirm - Converts valid held rows to reserved, removes expiry; rejects HOLD_EXPIRED unless exactly count rows changed. Caller transaction rolls back partial writes.
 * @property {(holdId:string)=>PromiseLike<DeleteResult>} releaseHold - Deletes held rows only.
 * @property {(eventId:string)=>PromiseLike<DeleteResult>} releaseHeldForEvent - Deletes held rows only; preserves sold seats during archival.
 * @property {(reservationId:string)=>PromiseLike<DeleteResult>} releaseReservation - Deletes reserved rows for this reservation only.
 * @property {(eventId:string)=>PromiseLike<DeleteResult>} removeForEvent - Deletes held and reserved rows; future-event cancellation/removal cleanup.
 */

/**
 * @typedef {object} Notifications
 * @property {(items:NotificationWrite[])=>Promise<void>} add - Empty array is a no-op; persists one unique dedupKey per notification.
 * @property {(userId:string, page?:number)=>Promise<NotificationPage>} list - Default page=1, page size=20, newest first; unread counts all user pages, empty pages=0.
 * @property {(id:string, userId:string)=>Promise<Notification|null>} markRead - Owner-scoped update; missing/other owner's row returns null. Sets current readAt, including repeated calls.
 * @property {(id:string, userId:string)=>Promise<boolean>} remove - Owner-scoped physical delete; true only if deleted, false for missing/other owner's row. No reservation/refund mutation.
 */

/**
 * @typedef {object} Templates
 * @property {(category?:string)=>Promise<SeatingTemplate[]>} list - Optional example-category filter; not an event-category restriction.
 * @property {(id:string)=>Promise<SeatingTemplate|null>} get
 * @property {(template:Layout)=>PromiseLike<WriteResult>} ensure - Upsert by key, insert only; existing template is preserved.
 */

/**
 * @typedef {object} Users
 * @property {(id:string)=>Promise<User|null>} get
 * @property {(email:string)=>Promise<User|null>} findByEmail - Caller normalizes email.
 * @property {(input:UserWrite)=>Promise<User>} create - Rejects DUPLICATE_EMAIL.
 * @property {(id:string, input:AccountUpdate, expected:AccountSnapshot, revokeSessions:boolean)=>Promise<User|null>} updateAccount - Compares password hash and authVersion, treating missing legacy version as 0. Null on stale/missing account; increments version iff revokeSessions. Rejects DUPLICATE_EMAIL.
 */

/**
 * All capabilities returned by createRepositories, including transaction-bound instances.
 * @typedef {{events:Events, reservations:Reservations, notifications:Notifications, holds:Holds, allocations:Allocations, templates:Templates, users:Users}} UnitOfWork
 * @typedef {<T>(work:(repos:UnitOfWork)=>Promise<T>)=>Promise<T>} TransactionRunner
 *
 * The runner retries transient storage conflicts. Work must have no external effects.
 * Rejection rolls back all writes, including a partially claimed/confirmed selection.
 * Duplicate seat-index writes become SEAT_UNAVAILABLE; other duplicate-key failures
 * become IDEMPOTENCY_RACE. Reservation creation resolves its request-key race outside
 * the transaction. Other storage failures propagate. Raw write metadata can report
 * zero matching rows; resolving an awaitable alone does not prove a row was changed.
 */
export {};
