import { randomInt, randomUUID } from 'node:crypto';

// No 0/O or 1/I/L, so a code read aloud is harder to get wrong.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const REFERENCE_LENGTH = 8;

export function newId() {
  return randomUUID();
}

// randomInt is cryptographically secure and unbiased for any alphabet size.
// Uniqueness is the caller's job: the store checks for collisions.
export function newReference() {
  let reference = '';
  for (let i = 0; i < REFERENCE_LENGTH; i += 1) {
    reference += ALPHABET[randomInt(ALPHABET.length)];
  }
  return reference;
}
