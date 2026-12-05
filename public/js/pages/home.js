// The event list: search, city filter, maximum price and sort.
// Data comes only from api.js.

import { listEvents } from '../api.js';
<<<<<<< HEAD
=======
import { renderNav } from '../session.js';
>>>>>>> build-7
import { clear, el, formatDate, formatPrice } from '../ui.js';

const form = document.getElementById('filters');
const results = document.getElementById('results');
const resultCount = document.getElementById('result-count');
const citySelect = document.getElementById('city');
const maxPriceInput = document.getElementById('max-price');
const maxPriceError = document.getElementById('max-price-error');

let latestRequest = 0; // ignore a slow answer that arrives after a newer search
let searchTimer;

// Read the form. Returns { criteria } or { error } (the price field is typed by a person).
function readCriteria() {
  const criteria = {
    q: form.elements.q.value.trim() || undefined,
    city: citySelect.value || undefined,
    sort: form.elements.sort.value,
  };

  const priceText = maxPriceInput.value.trim();
  if (priceText !== '') {
    const naira = Number(priceText);
    if (!Number.isInteger(naira) || naira < 0) {
      return { error: 'Enter a whole number of naira, such as 5000.' };
    }
    criteria.maxPriceCents = naira * 100; // the API speaks whole cents
  }
  return { criteria };
}

function eventCard(event) {
  const soldOut = event.seatsLeft <= 0;
  const detailUrl = `event.html?id=${encodeURIComponent(event.id)}`;

  return el('li', { class: 'card' }, [
    el('h2', { class: 'card-title' }, [el('a', { href: detailUrl }, event.title)]),
    el('p', { class: 'meta' }, [
      el('time', { datetime: event.startsAt }, formatDate(event.startsAt)),
      ` · ${event.venue}, ${event.city}`,
    ]),
    el('p', { class: 'card-footer' }, [
      el('span', { class: 'price' }, event.minPriceCents === null ? 'No tickets yet' : `From ${formatPrice(event.minPriceCents)}`),
      soldOut
        ? el('span', { class: 'badge badge-sold-out' }, 'Sold out')
        : el('span', { class: 'badge' }, `${event.seatsLeft} seats left`),
    ]),
  ]);
}

function showEvents(events) {
  clear(results);
  if (events.length === 0) {
    results.append(el('p', { class: 'empty' }, 'No events match your search. Try changing or clearing a filter.'));
  } else {
    results.append(el('ul', { class: 'card-list' }, events.map(eventCard)));
  }
  resultCount.textContent = events.length === 1 ? '1 event found' : `${events.length} events found`;
}

function showError(error) {
  clear(results);
  resultCount.textContent = '';
  results.append(
    el('div', { class: 'message message-error', role: 'alert' }, [
      el('p', {}, `Could not load events. ${error.message}`),
      el('button', { type: 'button', class: 'button', onclick: runSearch }, 'Try again'),
    ]),
  );
}

async function runSearch() {
  const { criteria, error } = readCriteria();
  maxPriceError.textContent = error ?? '';
  if (error) maxPriceInput.setAttribute('aria-invalid', 'true');
  else maxPriceInput.removeAttribute('aria-invalid');
  if (error) return;

  const request = ++latestRequest;
  results.setAttribute('aria-busy', 'true');
  try {
    const { events } = await listEvents(criteria);
    if (request === latestRequest) showEvents(events);
  } catch (caught) {
    if (request === latestRequest) showError(caught);
  } finally {
    if (request === latestRequest) results.setAttribute('aria-busy', 'false');
  }
}

// The city list comes from the events themselves, so a new city appears by itself.
async function loadCities() {
  try {
    const { events } = await listEvents();
    const cities = [...new Set(events.map((event) => event.city))].sort((a, b) => a.localeCompare(b));
    for (const city of cities) citySelect.append(el('option', { value: city }, city));
  } catch {
    // The search below will show the error; the city filter just stays on "All cities".
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(searchTimer);
  runSearch();
});
// Typing waits a moment; the menus and the price run straight away.
form.elements.q.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 250);
});
for (const control of [citySelect, form.elements.sort, maxPriceInput]) {
  control.addEventListener('change', runSearch);
}
document.getElementById('clear-filters').addEventListener('click', () => {
  form.reset();
  runSearch();
});

<<<<<<< HEAD
=======
renderNav();
>>>>>>> build-7
await loadCities();
await runSearch();
