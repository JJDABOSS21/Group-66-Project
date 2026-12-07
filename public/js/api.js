// The ONLY file the pages use to get or change data. Pages never call fetch.
//
// Every function resolves with the body the API in docs/api-examples.md sends,
// and rejects with an ApiError carrying its { code, message } and status.

import { clearSession, getToken } from './session.js';

export class ApiError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export const SORT_OPTIONS = ['date', 'price', 'availability'];

async function request(method, path, body) {
  const headers = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';

  let response;
  try {
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('NETWORK', 'Could not reach the server. Check your connection and try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError('BAD_RESPONSE', 'The server sent an unreadable answer.', response.status);
  }
  if (!response.ok) {
    const { code = 'UNKNOWN', message = 'Something went wrong' } = data?.error ?? {};
    // An expired or broken token: forget it, so the page offers to log in again.
    if (code === 'UNAUTHENTICATED') clearSession();
    throw new ApiError(code, message, response.status);
  }
  return data;
}

const part = encodeURIComponent;

export const signup = ({ email, password, role }) => request('POST', '/api/auth/signup', { email, password, role });
export const login = ({ email, password }) => request('POST', '/api/auth/login', { email, password });
export const getMe = () => request('GET', '/api/auth/me');

export function listEvents({ q, city, maxPriceCents, sort } = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ q, city, maxPriceCents, sort })) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  return request('GET', query.size ? `/api/events?${query}` : '/api/events');
}
export const getEvent = (eventId) => request('GET', `/api/events/${part(eventId)}`);

export const listMyEvents = () => request('GET', '/api/organizer/events');
export const createEvent = (event) => request('POST', '/api/events', event);
export const addTier = (eventId, tier) => request('POST', `/api/events/${part(eventId)}/tiers`, tier);
export const publishEvent = (eventId) => request('POST', `/api/events/${part(eventId)}/publish`);
export const unpublishEvent = (eventId) => request('POST', `/api/events/${part(eventId)}/unpublish`);

export const listMyBookings = () => request('GET', '/api/bookings');
export const createBooking = ({ tierId, quantity }) => request('POST', '/api/bookings', { tierId, quantity });
export const pay = (reference, { paymentToken }) =>
  request('POST', `/api/bookings/${part(reference)}/pay`, { paymentToken });
export const cancelBooking = (reference) => request('POST', `/api/bookings/${part(reference)}/cancel`);
export const getCancellationPreview = (reference) =>
  request('GET', `/api/bookings/${part(reference)}/cancellation-preview`);
export const joinWaitlist = ({ tierId, quantity = 1 }) =>
  request('POST', '/api/waitlist', { tierId, quantity });
export const listWaitlistOffers = () => request('GET', '/api/waitlist/offers');
export const acceptWaitlistOffer = (offerId) =>
  request('POST', `/api/waitlist/offers/${part(offerId)}/accept`);
export const checkin = (eventId, code) => request('POST', '/api/checkin', { eventId, code });

// Stands in for the payment provider's browser code, which turns card details
// into a token so OUR code never handles the card number (see
// src/lib/mockPaymentGateway.js). Test card numbers:
//   4242 4242 4242 4242  -> tok_success (paid)
//   anything else        -> tok_declined
export function tokenizeCard(cardNumber) {
  return String(cardNumber).replace(/\D/g, '') === '4242424242424242' ? 'tok_success' : 'tok_declined';
}
