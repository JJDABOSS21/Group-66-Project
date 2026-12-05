// Who is calling, and may they? Routes call these before any service.

import { DomainError } from '../domain/errors.js';

function bearerToken(request) {
  const match = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '');
  return match?.[1];
}

export function createGuards({ authService }) {
  async function requireUser(request) {
    const token = bearerToken(request);
    if (!token) throw new DomainError('UNAUTHENTICATED', 'Log in first');
    return authService.authenticate(token);
  }

  async function requireRole(request, ...roles) {
    const user = await requireUser(request);
    if (!roles.includes(user.role)) {
      throw new DomainError('FORBIDDEN', `Only ${roles.join(' or ')} accounts can do that`);
    }
    return user;
  }

  // For public pages: a bad or expired token just means "a visitor".
  async function optionalUser(request) {
    try {
      return await requireUser(request);
    } catch (error) {
      if (error.code === 'UNAUTHENTICATED') return undefined;
      throw error;
    }
  }

  return { requireUser, requireRole, optionalUser };
}
