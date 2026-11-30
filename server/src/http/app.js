import express from 'express';
import session from 'express-session';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { presentEvent, presentEventPage, presentReservation } from './presenters.js';
import { AppError } from '../services/errors.js';
import { httpStatusForCode } from './error-status.js';
import { csrfProtection, createLoginLimiter, newCsrfToken, securityHeaders } from './security.js';
import { parse, idSchema, registrationSchema, loginSchema, eventSchema, reservationSchema, reasonSchema, listSchema, pageSchema, holdSchema, profileSchema, passwordChangeSchema } from './validation.js';

export function createApp({ system, sessionStore, secret, origin, production = false, loginLimit }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use('/api/admin/events', express.json({ limit: '3mb' }));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api', session({
    name: 'etkin.sid', secret, store: sessionStore,
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: production, maxAge: 8 * 60 * 60 * 1000 },
  }));
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/api/auth/csrf', (req, res) => {
    req.session.csrfToken ??= newCsrfToken();
    res.json({ token: req.session.csrfToken });
  });
  app.use('/api', csrfProtection(origin));
  app.use('/api', async (req, res, next) => {
    const userId = req.session.userId;
    req.actor = await system.auth.current(userId, req.session.authVersion ?? 0);
    if (userId && !req.actor) {
      await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
      req.session.csrfToken = newCsrfToken();
    }
    next();
  });
  const establish = async (req, authentication) => {
    await new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    req.session.userId = authentication.user.id;
    req.session.authVersion = authentication.authVersion;
    req.session.csrfToken = newCsrfToken();
    await new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    return { user: authentication.user, csrfToken: req.session.csrfToken };
  };
  const loginLimiter = createLoginLimiter(loginLimit);
  app.post('/api/auth/register', loginLimiter, async (req, res) => {
    const user = await system.auth.register(parse(registrationSchema, req.body));
    res.status(201).json(await establish(req, user));
  });
  app.post('/api/auth/login', loginLimiter, async (req, res) => {
    res.json(await establish(req, await system.auth.login(parse(loginSchema, req.body))));
  });
  app.post('/api/auth/logout', async (req, res) => {
    await new Promise((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
    res.clearCookie('etkin.sid', { httpOnly: true, sameSite: 'lax', secure: production });
    res.status(204).end();
  });
  app.get('/api/auth/me', (req, res) => res.json({ user: req.actor }));
  app.patch('/api/auth/profile', loginLimiter, async (req, res) => {
    const result = await system.auth.updateProfile(req.actor, parse(profileSchema, req.body));
    res.json(result.credentialsChanged ? await establish(req, result) : { user: result.user });
  });
  app.patch('/api/auth/password', loginLimiter, async (req, res) => {
    const result = await system.auth.changePassword(req.actor, parse(passwordChangeSchema, req.body));
    res.json(await establish(req, result));
  });
  app.get('/api/events', async (req, res) => res.json(presentEventPage(await system.events.list(parse(listSchema, req.query), req.actor))));
  app.get('/api/seating-templates', async (req, res) => res.json(await system.seating.templates()));
  app.get('/api/events/:id/seats', async (req, res) => res.json(await system.seating.availability(req.actor, parse(idSchema, req.params.id))));
  app.put('/api/events/:id/hold', async (req, res) => res.json(await system.seating.hold(req.actor, parse(idSchema, req.params.id), parse(holdSchema, req.body).seatIds)));
  app.delete('/api/events/:id/hold', async (req, res) => res.json(await system.seating.release(req.actor, parse(idSchema, req.params.id))));
  app.get('/api/events/:id', async (req, res) => res.json(presentEvent(await system.events.detail(parse(idSchema, req.params.id), req.actor))));
  app.get('/api/events/:id/image', async (req, res) => {
    const image = await system.events.image(parse(idSchema, req.params.id), req.actor);
    res.type(image.contentType).send(Buffer.from(image.bytes));
  });
  app.get('/api/admin/events', async (req, res) => res.json(presentEventPage(await system.events.list(parse(listSchema, req.query), req.actor, true))));
  app.get('/api/admin/events/:id', async (req, res) => res.json(presentEvent(await system.events.detail(parse(idSchema, req.params.id), req.actor, true))));
  app.get('/api/admin/events/:id/reservations', async (req, res) => res.json(await system.events.reservationSummary(req.actor, parse(idSchema, req.params.id))));
  app.post('/api/admin/events', async (req, res) => res.status(201).json(presentEvent(await system.events.create(req.actor, parse(eventSchema, req.body)))));
  app.patch('/api/admin/events/:id', async (req, res) => res.json(presentEvent(await system.events.update(req.actor, parse(idSchema, req.params.id), parse(eventSchema, req.body)))));
  app.post('/api/admin/events/:id/cancel', async (req, res) => res.json(await system.events.cancel(req.actor, parse(idSchema, req.params.id), parse(reasonSchema, req.body).reason)));
  app.delete('/api/admin/events/:id', async (req, res) => res.json(await system.events.remove(req.actor, parse(idSchema, req.params.id), parse(reasonSchema, req.body ?? {}).reason)));
  app.post('/api/reservations', async (req, res) => res.status(201).json(await system.reservations.create(req.actor, parse(reservationSchema, req.body), req.get('idempotency-key'))));
  app.get('/api/me/reservations', async (req, res) => res.json((await system.reservations.list(req.actor)).map(presentReservation)));
  app.get('/api/me/reservations/:id/image', async (req, res) => {
    const image = await system.reservations.image(req.actor, parse(idSchema, req.params.id));
    res.set('Cache-Control', 'private, no-store').type(image.contentType).send(image.bytes);
  });
  app.post('/api/reservations/:id/cancel', async (req, res) => res.json(await system.reservations.cancel(req.actor, parse(idSchema, req.params.id))));
  app.get('/api/me/notifications', async (req, res) => {
    res.json(await system.notifications.list(req.actor, parse(pageSchema, req.query).page));
  });
  app.post('/api/me/notifications/:id/read', async (req, res) => {
    res.json(await system.notifications.markRead(req.actor, parse(idSchema, req.params.id)));
  });
  app.delete('/api/me/notifications/:id', async (req, res) => {
    await system.notifications.remove(req.actor, parse(idSchema, req.params.id));
    res.status(204).end();
  });
  app.use('/api', (req, res, next) => next(new AppError('NOT_FOUND', 'API yolu bulunamadı.')));
  const dist = fileURLToPath(new URL('../../../client/dist/', import.meta.url));
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const known = error instanceof AppError;
    const badJson = error.type === 'entity.parse.failed';
    const tooLarge = error.type === 'entity.too.large';
    const status = known ? httpStatusForCode(error.code) : badJson ? 400 : tooLarge ? 413 : 500;
    if (status === 500) console.error('Request failed', { name: error.name, code: error.code ?? 'UNEXPECTED' });
    res.status(status).json({ error: {
      code: known ? error.code : badJson ? 'INVALID_JSON' : tooLarge ? 'BODY_TOO_LARGE' : 'INTERNAL_ERROR',
      message: known ? error.message : badJson ? 'JSON gövdesi geçersiz.' : tooLarge ? 'İstek boyutu çok büyük.' : 'İşlem tamamlanamadı. Lütfen tekrar deneyin.',
      ...(known && error.fields ? { fields: error.fields } : {}),
    } });
  });
  return app;
}
