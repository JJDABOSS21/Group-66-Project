// The event list: a featured event, search, city filter, maximum price, sort,
// and a strip of day chips that narrows the results already on screen.
// Data comes only from api.js.

import { listEvents } from '../api.js';
import { renderNav } from '../session.js';
import {
  clear,
  dayChipParts,
  el,
  eventDays,
  formatDate,
  formatPrice,
  lagosDayKey,
  posterTile,
  posterTone,
} from '../ui.js';

const form = document.getElementById('filters');
const results = document.getElementById('results');
const resultCount = document.getElementById('result-count');
const citySelect = document.getElementById('city');
const maxPriceInput = document.getElementById('max-price');
const maxPriceError = document.getElementById('max-price-error');
const dayStrip = document.getElementById('day-strip');
const hero = document.getElementById('hero');

let latestRequest = 0; // ignore a slow answer that arrives after a newer search
let searchTimer;
let shownEvents = []; // what the last search returned, before the day chip narrows it
let selectedDay = null; // a "YYYY-MM-DD" Nigerian-time day, or null for all dates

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

const priceText = (event) => (event.minPriceCents === null ? 'No tickets yet' : `From ${formatPrice(event.minPriceCents)}`);

// A poster tile with its title below. Hovering (or tabbing into) the poster shows the two actions.
function eventCard(event) {
  const soldOut = event.seatsLeft <= 0;
  const detailUrl = `event.html?id=${encodeURIComponent(event.id)}`;

  return el('li', { class: 'card poster-card' }, [
    el('div', { class: 'poster-frame' }, [
      el('a', { class: 'poster-link', href: detailUrl, tabindex: '-1', 'aria-hidden': 'true' }, posterTile(event)),
      soldOut
        ? el('span', { class: 'badge badge-sold-out poster-badge' }, 'Sold out')
        : el('span', { class: 'badge poster-badge' }, `${event.seatsLeft} seats left`),
      el('div', { class: 'poster-actions' }, [
        !soldOut && el('a', { class: 'button', href: detailUrl, 'aria-label': `Buy tickets for ${event.title}` }, 'Buy Tickets'),
        el('a', { class: 'poster-more', href: detailUrl, 'aria-label': `More info about ${event.title}` }, 'More Info →'),
      ]),
    ]),
    el('h2', { class: 'card-title' }, [el('a', { href: detailUrl }, event.title)]),
    el('p', { class: 'meta' }, [
      el('time', { datetime: event.startsAt }, formatDate(event.startsAt)),
      ` · ${event.venue}, ${event.city}`,
    ]),
    el('p', { class: 'price' }, priceText(event)),
  ]);
}

// ---------- featured event ----------

// The soonest event that has not started and still has seats. No such event: no banner.
function showHero(events) {
  const now = Date.now();
  const [next] = events
    .filter((event) => Date.parse(event.startsAt) >= now && event.seatsLeft > 0)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  if (!next) return;

  const detailUrl = `event.html?id=${encodeURIComponent(next.id)}`;
  hero.className = `hero tone-${posterTone(next.id)}`;
  clear(hero).append(
    el('div', { class: 'hero-body' }, [
      el('p', { class: 'hero-eyebrow' }, 'Next up'),
      el('p', { class: 'hero-title' }, next.title),
      el('p', { class: 'hero-meta' }, [
        el('time', { datetime: next.startsAt }, formatDate(next.startsAt)),
        ` · ${next.venue}, ${next.city}`,
      ]),
      el('p', { class: 'hero-meta' }, priceText(next)),
      el('div', { class: 'hero-actions' }, [
        el('a', { class: 'button', href: detailUrl }, 'Buy Tickets'),
        el('a', { class: 'hero-more', href: detailUrl }, 'More Info →'),
      ]),
    ]),
  );
  hero.hidden = false;
}

// ---------- day chips ----------

function updateChips() {
  for (const chip of dayStrip.querySelectorAll('.day-chip')) {
    chip.setAttribute('aria-pressed', String((chip.dataset.day || null) === selectedDay));
  }
}

function chooseDay(day) {
  selectedDay = day;
  updateChips();
  showList();
}

// One chip per day that has events (and "All dates"); hidden when there is nothing to choose between.
function renderDayStrip(days) {
  clear(dayStrip);
  if (days.length < 2) {
    dayStrip.hidden = true;
    return;
  }
  dayStrip.append(
    el('button', { type: 'button', class: 'day-chip day-chip-all', dataset: { day: '' }, onclick: () => chooseDay(null) }, 'All dates'),
    ...days.map((day) => {
      const { weekday, day: dayNumber, month } = dayChipParts(day);
      return el('button', { type: 'button', class: 'day-chip', dataset: { day }, onclick: () => chooseDay(day) }, [
        el('span', { class: 'day-chip-weekday' }, weekday),
        el('span', { class: 'day-chip-day' }, dayNumber),
        el('span', { class: 'day-chip-month' }, month),
      ]);
    }),
  );
  dayStrip.hidden = false;
  updateChips();
}

// ---------- results ----------

function showList() {
  const events = selectedDay ? shownEvents.filter((event) => lagosDayKey(event.startsAt) === selectedDay) : shownEvents;
  clear(results);
  if (events.length === 0) {
    results.append(el('p', { class: 'empty' }, 'No events match your search. Try changing or clearing a filter.'));
  } else {
    results.append(el('ul', { class: 'card-list poster-grid' }, events.map(eventCard)));
  }
  resultCount.textContent = events.length === 1 ? '1 event found' : `${events.length} events found`;
}

function showEvents(events) {
  shownEvents = events;
  const days = eventDays(events);
  if (selectedDay && !days.includes(selectedDay)) selectedDay = null;
  renderDayStrip(days);
  showList();
}

function showError(error) {
  shownEvents = [];
  selectedDay = null;
  renderDayStrip([]);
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
// The same unfiltered list picks the featured event.
async function loadCities() {
  try {
    const { events } = await listEvents();
    const cities = [...new Set(events.map((event) => event.city))].sort((a, b) => a.localeCompare(b));
    for (const city of cities) citySelect.append(el('option', { value: city }, city));
    showHero(events);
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
  selectedDay = null;
  runSearch();
});

renderNav();
await loadCities();
await runSearch();
