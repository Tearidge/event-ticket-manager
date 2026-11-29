import { randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '../services/errors.js';

export function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://images.pexels.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
}
export const newCsrfToken = () => randomBytes(32).toString('hex');
export function csrfProtection(origin) {
  return (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const sent = req.get('x-csrf-token');
    const expected = req.session.csrfToken;
    const originValid = !req.get('origin') || req.get('origin') === origin;
    if (!originValid || typeof sent !== 'string' || !/^[a-f0-9]{64}$/.test(sent) || !expected || sent.length !== expected.length ||
        !timingSafeEqual(Buffer.from(sent), Buffer.from(expected))) {
      return next(new AppError('CSRF_INVALID', 'Oturum doğrulaması yenilenmeli. Sayfayı yenileyin.', 403));
    }
    next();
  };
}

// Process-local limiter: sufficient for the approved single-process local application.
// Bucket count is bounded; passwords, session IDs and request bodies are never stored.
export function createLoginLimiter({ limit = 20, windowMs = 15 * 60 * 1000 } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key);
    if (!buckets.has(req.ip) && buckets.size >= 10000) {
      return next(new AppError('RATE_LIMITED', 'Çok fazla giriş isteği. Daha sonra tekrar deneyin.', 429));
    }
    const bucket = buckets.get(req.ip) ?? { count: 0, until: now + windowMs };
    bucket.count++;
    buckets.set(req.ip, bucket);
    if (bucket.count > limit) {
      res.set('Retry-After', String(Math.ceil((bucket.until - now) / 1000)));
      return next(new AppError('RATE_LIMITED', 'Çok fazla giriş isteği. Daha sonra tekrar deneyin.', 429));
    }
    next();
  };
}
