// Small helpers shared by every page. No data access here, and no innerHTML:
// text always goes in through text nodes / textContent, so data from the API
// can never be turned into markup.

export const MAX_TICKETS_PER_BOOKING = 10;

// el('button', { type: 'button', onclick: fn }, ['Pay'])
// props: 'class', 'dataset', on* functions (listeners), 'value' (a property),
// true (a bare attribute), false/null/undefined (skipped), anything else is
// set as an attribute from String(value).
// children: strings and numbers (as text), nodes, arrays of these; null/false are skipped.
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset') {
      Object.assign(node.dataset, value);
    } else if (key === 'value') {
      node.value = String(value);
    } else if (value === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(value));
    }
  }

  append(node, children);
  return node;
}

function append(parent, children) {
  if (Array.isArray(children)) {
    for (const child of children) append(parent, child);
  } else if (children !== undefined && children !== null && children !== false) {
    parent.append(children instanceof Node ? children : document.createTextNode(String(children)));
  }
}

// Remove everything inside a node.
export function clear(node) {
  node.replaceChildren();
  return node;
}

// The ONE place where money becomes text. Prices are whole cents (kobo):
// 250000 -> "₦2,500", 250050 -> "₦2,500.50", 0 -> "Free".
export function formatPrice(cents) {
  if (!Number.isInteger(cents) || cents < 0) throw new RangeError('Price must be a whole number of cents');
  if (cents === 0) return 'Free';
  const naira = Math.floor(cents / 100);
  const kobo = cents % 100;
  const nairaText = naira.toLocaleString('en-US');
  return kobo === 0 ? `₦${nairaText}` : `₦${nairaText}.${String(kobo).padStart(2, '0')}`;
}

// "Sat, 12 Dec 2026, 18:00" in Nigerian time, whatever the viewer's time zone.
export function formatDate(iso) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Lagos',
  }).format(new Date(iso));
}

// 605 seconds -> "10:05". Never negative.
export function formatCountdown(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

// How many tickets one booking may ask for from a tier: never more than 10
// and never more than the seats left. 0 means nothing can be booked.
export function maxQuantity(seatsLeft) {
  if (!Number.isInteger(seatsLeft) || seatsLeft < 0) return 0;
  return Math.min(MAX_TICKETS_PER_BOOKING, seatsLeft);
}

// Keep a typed quantity inside 1..max. Not a number -> 1.
export function clampQuantity(value, max) {
  const wanted = Number.parseInt(value, 10);
  if (!Number.isFinite(wanted)) return Math.min(1, max);
  return Math.min(Math.max(wanted, 1), max);
}
<<<<<<< HEAD
=======

// "2500" or "2500.50" naira -> whole cents, without floating-point sums.
// null if it is not an amount of money.
export function parseNaira(text) {
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(text).trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}

// A datetime-local value, read as Nigerian time (UTC+1, no daylight saving), to
// match formatDate. undefined if empty.
export function lagosToIso(local) {
  return local ? `${local}:00+01:00` : undefined;
}

export function errorBox(message, extra = []) {
  return el('div', { class: 'message message-error', role: 'alert' }, [el('p', {}, message), ...extra]);
}
>>>>>>> build-7
