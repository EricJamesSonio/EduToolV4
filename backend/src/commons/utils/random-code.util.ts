// src/commons/utils/random-code.util.ts
//
// Cryptographically secure random-code generator (letters + digits by default,
// reused by the enrollment portal for scoped-unique application codes).

import { randomInt } from 'crypto';

const DEFAULT_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const ALPHANUMERIC_CHARSET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Generate a random code of the given length using a provided charset.
 */
export function generateRandomCode(
  length: number,
  charset: string = DEFAULT_CHARSET,
): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += charset[randomInt(charset.length)];
  }
  return out;
}

/** Generate a six-digit numeric OTP code. */
export function generateOtpCode(): string {
  return randomInt(100000, 1000000).toString();
}
