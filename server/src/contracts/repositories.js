/**
 * These narrow capabilities document the service boundary, not an abstract base class.
 * All IDs crossing this boundary are strings; dates are Date objects.
 * Missing reads return null. Conflicts return false where documented or throw AppError.
 * MongoDB types and HTTP request objects never enter services.
 *
 * @typedef {{id:string, name:string, email:string, role:'admin'|'user'}} Actor
 * @typedef {{unitPriceMinor:number, quantity:number, currency:string}} PriceInput
 * @typedef {{subtotalMinor:number, discountMinor:number, totalMinor:number, currency:string}} Quote
 * @typedef {(input:PriceInput) => Quote} PriceCalculator
 * @typedef {{findByKey:Function, get:Function, create:Function, listForUser:Function,
 * listForEvent:Function, cancel:Function, cancelForEvent:Function, hasForEvent:Function}} Reservations
 * @typedef {{get:Function, getPublic:Function, getImage:Function, list:Function, create:Function,
 * update:Function, allocate:Function, release:Function,
 * finish:Function, remove:Function}} Events
 * @typedef {{add:Function, list:Function, markRead:Function}} Notifications
 * @typedef {{events:Events, reservations:Reservations, notifications:Notifications}} UnitOfWork
 * @typedef {<T>(work:(repos:UnitOfWork)=>Promise<T>)=>Promise<T>} TransactionRunner
 *
 * A transaction runner retries transient storage conflicts. Work must have no external
 * side effects. A thrown error rolls back every write. Duplicate idempotency keys are
 * normalized by the adapter into IDEMPOTENCY_RACE, then resolved outside the transaction.
 */
export {};
