// The ONLY file the pages use to get or change data. Pages never call fetch.
//
// Every function returns a promise that resolves with the same shape as the
// real API in docs/api-examples.md, and rejects with an ApiError that has the
// same { code, message } as the real error body. For now the data comes from
// mockData.js. In Build 7 only the inside of these functions changes: they
// will call fetch('/api/...') and the pages stay exactly as they are.

import { createMockData, MOCK_DELAY_MS } from './mockData.js';

// Real API: { "error": { "code": "SOLD_OUT", "message": "..." } }, with a status.
const STATUS_BY_CODE = {
  VALIDATION: 400,
  PAYMENT_DECLINED: 402,
  NOT_FOUND: 404,
  SOLD_OUT: 409,
  INVALID_STATE: 409,
  INVALID_TRANSITION: 409,
};

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = STATUS_BY_CODE[code] ?? 400;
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
const MAX_TICKETS_PER_BOOKING = 10;
const SUCCESS_TOKEN = 'tok_success';
const DECLINED_TOKEN = 'tok_declined';

let data = createMockData();

// For tests: go back to the starting data.
export function resetMockData() {
  data = createMockData();
}

const wait = () => (MOCK_DELAY_MS > 0 ? new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS)) : Promise.resolve());
const copy = (value) => structuredClone(value);
const withSeatsLeft = (tier) => ({ ...tier, seatsLeft: tier.capacity - tier.sold });

function summarize(event) {
  const tiers = data.tiers.filter((tier) => tier.eventId === event.id);
  return {
    id: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    startsAt: event.startsAt,
    status: event.status,
    tierCount: tiers.length,
    minPriceCents: tiers.length ? Math.min(...tiers.map((tier) => tier.priceCents)) : null,
    seatsLeft: tiers.reduce((total, tier) => total + (tier.capacity - tier.sold), 0),
  };
}

const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byTitleThenId = (a, b) => compareText(a.title.toLowerCase(), b.title.toLowerCase()) || compareText(a.id, b.id);
const SORTERS = {
  date: (a, b) => compareText(a.startsAt, b.startsAt) || byTitleThenId(a, b),
  price: (a, b) => {
    const priceA = a.minPriceCents ?? Infinity;
    const priceB = b.minPriceCents ?? Infinity;
    return (priceA === priceB ? 0 : priceA < priceB ? -1 : 1) || byTitleThenId(a, b);
  },
  availability: (a, b) => b.seatsLeft - a.seatsLeft || byTitleThenId(a, b),
};

// GET /api/events?q=&city=&maxPriceCents=&sort=   ->  { events: [...] }
// Same rules as src/domain/eventSearch.js: published only, q matches title or
// venue, city ignores case, events with no tiers are left out of a price filter.
export async function listEvents({ q, city, maxPriceCents, sort = 'date' } = {}) {
  await wait();
  if (!Object.hasOwn(SORTERS, sort)) {
    throw new ApiError('VALIDATION', `sort must be one of: ${SORT_OPTIONS.join(', ')}`);
  }
  if (maxPriceCents !== undefined && (!Number.isInteger(maxPriceCents) || maxPriceCents < 0)) {
    throw new ApiError('VALIDATION', 'maxPriceCents must be a whole number of cents');
  }

  const text = q?.trim().toLowerCase();
  const wantedCity = city?.trim().toLowerCase();
  const events = data.events
    .filter((event) => event.status === 'published')
    .map(summarize)
    .filter((event) => {
      if (text && !`${event.title} ${event.venue}`.toLowerCase().includes(text)) return false;
      if (wantedCity && event.city.toLowerCase() !== wantedCity) return false;
      if (maxPriceCents !== undefined && (event.minPriceCents === null || event.minPriceCents > maxPriceCents)) {
        return false;
      }
      return true;
    })
    .sort(SORTERS[sort]); // Array.prototype.sort is stable; the tie-breakers make the order fixed anyway

  return copy({ events });
}

// GET /api/events/:id  ->  the event with its tiers, each with seatsLeft.
// A draft does not exist for the public.
export async function getEvent(eventId) {
  await wait();
  const event = data.events.find((item) => item.id === eventId && item.status === 'published');
  if (!event) throw new ApiError('NOT_FOUND', 'Event not found');
  const tiers = data.tiers.filter((tier) => tier.eventId === event.id).map(withSeatsLeft);
  return copy({ ...summarize(event), organizerId: event.organizerId, tiers });
}

// POST /api/bookings { tierId, quantity }  ->  a pending booking.
export async function createBooking({ tierId, quantity }) {
  await wait();
  if (typeof tierId !== 'string' || tierId.trim() === '') throw new ApiError('VALIDATION', 'tierId is required');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS_PER_BOOKING) {
    throw new ApiError('VALIDATION', `quantity must be between 1 and ${MAX_TICKETS_PER_BOOKING}`);
  }

  const tier = data.tiers.find((item) => item.id === tierId);
  if (!tier) throw new ApiError('NOT_FOUND', 'Ticket tier not found');
  const event = data.events.find((item) => item.id === tier.eventId);
  if (!event || event.status !== 'published') {
    throw new ApiError('INVALID_STATE', 'This event is not open for booking');
  }

  const left = tier.capacity - tier.sold;
  if (left < quantity) {
    throw new ApiError('SOLD_OUT', left <= 0 ? `${tier.name} is sold out` : `Only ${left} ticket(s) left in ${tier.name}`);
  }
  tier.sold += quantity;

  const booking = {
    reference: newReference(),
    eventId: event.id,
    tierId,
    quantity,
    amountCents: tier.priceCents * quantity,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  data.bookings.push(booking);
  return copy(booking);
}

// POST /api/bookings/:reference/pay { paymentToken }  ->  the paid booking.
// A declined card rejects with PAYMENT_DECLINED and the booking stays pending.
export async function pay(reference, { paymentToken }) {
  await wait();
  const booking = data.bookings.find((item) => item.reference === String(reference).toUpperCase());
  if (!booking) throw new ApiError('NOT_FOUND', 'Booking not found');
  if (booking.status !== 'pending') {
    throw new ApiError('INVALID_TRANSITION', `A ${booking.status} booking cannot be paid`);
  }
  if (typeof paymentToken !== 'string' || paymentToken.trim() === '') {
    throw new ApiError('VALIDATION', 'paymentToken is required');
  }
  if (paymentToken !== SUCCESS_TOKEN) {
    throw new ApiError('PAYMENT_DECLINED', 'The card was declined. Try another card.');
  }
  booking.status = 'paid';
  booking.paidAt = new Date().toISOString();
  return copy(booking);
}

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
export const previewRefund = (reference) => request('GET', `/api/bookings/${part(reference)}/refund-preview`);
export const joinWaitlist = ({ tierId, quantity = 1 }) =>
  request('POST', '/api/waitlist', { tierId, quantity });
export const listWaitlistOffers = () => request('GET', '/api/waitlist/offers');
export const acceptWaitlistOffer = (offerId) =>
  request('POST', `/api/waitlist/offers/${part(offerId)}/accept`);
    

// Stands in for the payment provider's browser code, which turns card details
// into a token so OUR code never handles the card number (see
// src/lib/mockPaymentGateway.js). Test card numbers:
//   4242 4242 4242 4242  -> tok_success (paid)
//   anything else        -> tok_declined (the real mock gateway also declines any other token)
export function tokenizeCard(cardNumber) {
  return String(cardNumber).replace(/\D/g, '') === '4242424242424242' ? SUCCESS_TOKEN : DECLINED_TOKEN;
}

// Same alphabet as src/domain/ids.js: no 0/O or 1/I.
function newReference() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
//   anything else        -> tok_declined
export function tokenizeCard(cardNumber) {
  return String(cardNumber).replace(/\D/g, '') === '4242424242424242' ? 'tok_success' : 'tok_declined';
}
