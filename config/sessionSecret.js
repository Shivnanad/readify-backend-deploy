import { randomBytes } from 'node:crypto';

const temporarySecret = randomBytes(48).toString('hex');
export function sessionSecret() {
  const value = process.env.JWT_SECRET;
  if (value?.length >= 32 && !['change-this-to-a-long-random-secret', 'readify-super-secret-jwt-token-key-2026'].includes(value)) return value;
  if (process.env.NODE_ENV === 'production') throw new Error('Configure a random JWT_SECRET of at least 32 characters.');
  return temporarySecret;
}
