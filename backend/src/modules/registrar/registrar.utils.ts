// @/modules/registrar/registrar.utils.ts
import {
  ALPHANUMERIC_CHARSET,
  generateRandomCode,
} from '@/commons/utils/random-code.util';

/**
 * Generates a system password — 10 alphanumeric characters.
 * Returned in plain text once to Admin for distribution.
 * Never stored plain — always hashed before persistence.
 */
export function generateSystemPassword(): string {
  return generateRandomCode(10, ALPHANUMERIC_CHARSET);
}
