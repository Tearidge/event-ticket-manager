import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
export const passwords = {
  async hash(password) {
    const salt = randomBytes(16).toString('hex');
    const key = await derive(password, salt, 64);
    return `scrypt:${salt}:${key.toString('hex')}`;
  },
  async verify(password, encoded) {
    const [, salt, hash] = (encoded ?? '').split(':');
    const key = await derive(password, salt ?? 'timing-equalizer', 64);
    if (!hash) return false;
    const expected = Buffer.from(hash, 'hex');
    return expected.length === key.length && timingSafeEqual(expected, key);
  },
};
