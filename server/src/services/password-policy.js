import { fail } from './errors.js';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** Policy for creating a credential, not for verifying an existing credential at login. */
export function assertNewPassword(password, field = 'password') {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    fail('VALIDATION_ERROR', 'Lütfen alanları kontrol edin.', {
      [field]: `Parola ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} karakter olmalıdır.`,
    });
  }
}
