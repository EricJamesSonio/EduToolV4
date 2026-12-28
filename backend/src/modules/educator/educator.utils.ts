// @/modules/educator/educator.utils.ts
import {
  ALPHANUMERIC_CHARSET,
  generateRandomCode,
} from '@/commons/utils/random-code.util';

/**
 * Generates a system educator ID.
 * Format: EDU-XXXXXXXX (8 random alphanumeric chars)
 * e.g. EDU-A3F9K2LM
 */
export function generateEducatorId(): string {
  return `EDU-${generateRandomCode(8)}`;
}

/**
 * Generates a system password — 10 alphanumeric characters.
 * Returned in plain text once to Admin for distribution.
 * Never stored plain — always hashed before persistence.
 */
export function generateSystemPassword(): string {
  return generateRandomCode(10, ALPHANUMERIC_CHARSET);
}
