// Signup, login and "who is this token for". The password goes in, only its
// hash is stored, and neither ever comes back out.

import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { requireSecret, signToken, verifyToken } from '../lib/token.js';

export const ROLES = Object.freeze(['attendee', 'organizer', 'staff']);
export const MIN_PASSWORD_LENGTH = 8;
// A limit so that nobody can make the server hash megabytes.
export const MAX_PASSWORD_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;

const toPublicUser = ({ id, email, role }) => ({ id, email, role });
const cleanEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');
const wrongCredentials = () => new DomainError('INVALID_CREDENTIALS', 'The email or password is wrong');

function requireObject(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new DomainError('VALIDATION', 'Request body must be a JSON object');
  }
  return input;
}

export function createAuthService({ repository, tokenSecret, now = () => new Date() }) {
  requireSecret(tokenSecret);
  // Checked when the email is unknown, so that answer takes as long as a wrong password.
  let dummyHash;

  const session = (user) => ({
    token: signToken({ sub: user.id }, tokenSecret, { now }),
    user: toPublicUser(user),
  });

  return {
    async signup(input) {
      const { email, password, role = 'attendee' } = requireObject(input);
      const address = cleanEmail(email);
      if (address.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
        throw new DomainError('VALIDATION', 'A valid email is required');
      }
      if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
        throw new DomainError('VALIDATION', `password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters`);
      }
      if (!ROLES.includes(role)) {
        throw new DomainError('VALIDATION', `role must be one of: ${ROLES.join(', ')}`);
      }

      // The repository refuses a repeated email in one step, so two signups at
      // the same moment cannot both get it.
      const user = { id: newId(), email: address, role, passwordHash: await hashPassword(password) };
      if (!(await repository.insertUser(user))) {
        throw new DomainError('EMAIL_TAKEN', 'That email is already registered');
      }
      return session(user);
    },

    async login(input) {
      const { email, password } = requireObject(input);
      if (typeof password !== 'string' || password.length > MAX_PASSWORD_LENGTH) throw wrongCredentials();
      const user = await repository.findUserByEmail(cleanEmail(email));
      dummyHash ??= hashPassword('no account has this password');
      const matches = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
      if (!user || !matches) throw wrongCredentials();
      return session(user);
    },

    // The role comes from the database, never from the caller.
    async authenticate(token) {
      const { sub } = verifyToken(token, tokenSecret, { now });
      const user = typeof sub === 'string' ? await repository.findUserById(sub) : undefined;
      if (!user) throw new DomainError('UNAUTHENTICATED', 'Log in again: this account no longer exists');
      return toPublicUser(user);
    },
  };
}
