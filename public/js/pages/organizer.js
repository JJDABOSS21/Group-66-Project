// The organizer dashboard: create events, add tiers, publish and unpublish.

import { addTier, createEvent, listMyEvents, publishEvent, unpublishEvent } from '../api.js';
import { renderNav } from '../session.js';
import { clear, el, errorBox, formatDate, formatPrice, lagosToIso, parseNaira } from '../ui.js';
import { requirePageRole, showLoadError } from './guard.js';

const root = document.getElementById('organizer-root');
let list;

function field(id, label, props = {}) {
  return el('div', { class: 'field' }, [el('label', { for: id }, label), el('input', { id, type: 'text', ...props })]);
}

// Disable the button while a request runs, and show any error beside it.
async function act(button, status, busyText, action) {
  const label = button.textContent;
  clear(status);
  button.disabled = true;
  button.textContent = busyText;
  try {
    await action();
  } catch (caught) {
    if (caught.code === 'UNAUTHENTICATED') {
      showLoadError(root, caught, 'organizer.html', load);
      return;
    }
    status.append(errorBox(caught.message));
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

function newEventForm() {
  const button = el('button', { type: 'submit', class: 'button' }, 'Create draft event');
  const status = el('div', { class: 'status-area' });
  const form = el('form', { class: 'panel', novalidate: true }, [
    el('h2', {}, 'Create an event'),
    field('title', 'Title', { name: 'title' }),
    field('city', 'City', { name: 'city' }),
    field('venue', 'Venue', { name: 'venue' }),
    field('startsAt', 'Starts (Nigerian time)', { name: 'startsAt', type: 'datetime-local' }),
    button,
    status,
  ]);
  form.addEventListener('submit', (submitEvent) => {
    submitEvent.preventDefault();
    const { startsAt, ...values } = Object.fromEntries(new FormData(form));
    act(button, status, 'Creating…', async () => {
      await createEvent({ ...values, startsAt: lagosToIso(startsAt) });
      form.reset();
      await refreshList();
    });
  });
  return form;
}

function tierForm(event) {
  const id = (name) => `${name}-${event.id}`;
  const button = el('button', { type: 'submit', class: 'button button-secondary' }, 'Add tier');
  const status = el('div', { class: 'status-area' });
  const form = el('form', { class: 'quantity-form', novalidate: true, 'aria-label': `Add a tier to ${event.title}` }, [
    field(id('name'), 'Tier name', { name: 'name' }),
    field(id('price'), 'Price (₦)', { name: 'price', inputmode: 'decimal' }),
    field(id('capacity'), 'Capacity', { name: 'capacity', type: 'number', min: 1, step: 1 }),
    button,
    status,
  ]);
  form.addEventListener('submit', (submitEvent) => {
    submitEvent.preventDefault();
    const { name, price, capacity } = Object.fromEntries(new FormData(form));
    const priceCents = parseNaira(price);
    if (priceCents === null) {
      clear(status).append(errorBox('Enter a price such as 5000 or 2500.50 (0 for free).'));
      return;
    }
    act(button, status, 'Adding…', async () => {
      await addTier(event.id, { name, priceCents, capacity: Number(capacity) });
      await refreshList();
    });
  });
  return form;
}

function eventCard(event) {
  const published = event.status === 'published';
  const button = el('button', { type: 'button', class: 'button' }, published ? 'Unpublish' : 'Publish');
  const status = el('div', { class: 'status-area' });
  button.addEventListener('click', () =>
    act(button, status, 'Saving…', async () => {
      await (published ? unpublishEvent : publishEvent)(event.id);
      await refreshList();
    }),
  );

  return el('li', { class: 'card' }, [
    el('h3', { class: 'card-title' }, event.title),
    el('p', { class: 'meta' }, `${formatDate(event.startsAt)} · ${[event.venue, event.city].filter(Boolean).join(', ')}`),
    el('p', {}, [el('span', { class: 'badge' }, published ? 'Published' : 'Draft')]),
    event.tiers.length === 0
      ? el('p', {}, 'No ticket tiers yet.')
      : el('ul', {}, event.tiers.map((tier) => el('li', {}, `${tier.name}: ${formatPrice(tier.priceCents)}, ${tier.sold} of ${tier.capacity} taken`))),
    tierForm(event),
    el('p', {}, [button]),
    status,
  ]);
}

async function refreshList() {
  const { events } = await listMyEvents();
  clear(list).append(
    events.length === 0
      ? el('p', { class: 'empty' }, 'You have not created any events yet.')
      : el('ul', { class: 'card-list' }, events.map(eventCard)),
  );
}

async function load() {
  root.setAttribute('aria-busy', 'true');
  try {
    await requirePageRole('organizer');
    list = el('div');
    await refreshList();
    clear(root).append(newEventForm(), el('h2', {}, 'Your events'), list);
  } catch (caught) {
    showLoadError(root, caught, 'organizer.html', load);
  } finally {
    root.setAttribute('aria-busy', 'false');
  }
}

renderNav();
await load();
