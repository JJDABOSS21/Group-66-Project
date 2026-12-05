// The attendee's own bookings: pay or cancel the unpaid ones.

import { cancelBooking, listMyBookings, pay, tokenizeCard } from '../api.js';
import { renderNav } from '../session.js';
import { clear, el, errorBox, formatDate, formatPrice } from '../ui.js';
import { requirePageRole, showLoadError } from './guard.js';

const root = document.getElementById('tickets-root');

function payControls(booking) {
  const inputId = `card-${booking.reference}`;
  const input = el('input', { id: inputId, type: 'text', inputmode: 'numeric', autocomplete: 'cc-number', placeholder: '4242 4242 4242 4242' });
  const payButton = el('button', { type: 'submit', class: 'button' }, `Pay ${formatPrice(booking.amountCents)}`);
  const cancelButton = el('button', { type: 'button', class: 'button button-secondary' }, 'Cancel booking');
  const status = el('div', { class: 'status-area' });

  async function act(button, busyText, action) {
    const label = button.textContent;
    clear(status);
    payButton.disabled = true;
    cancelButton.disabled = true;
    button.textContent = busyText;
    try {
      await action();
      await load();
    } catch (caught) {
      if (caught.code === 'UNAUTHENTICATED') {
        showLoadError(root, caught, 'tickets.html', load);
        return;
      }
      status.append(errorBox(caught.message));
      payButton.disabled = false;
      cancelButton.disabled = false;
      button.textContent = label;
    }
  }

  const form = el('form', { class: 'pay-form', novalidate: true }, [
    el('div', { class: 'field' }, [
      el('label', { for: inputId }, `Card number for ${booking.reference}`),
      input,
      el('p', { class: 'hint' }, 'Mock payment. 4242 4242 4242 4242 pays; any other number is declined.'),
    ]),
    el('div', { class: 'filter-actions' }, [payButton, cancelButton]),
    status,
  ]);
  form.addEventListener('submit', (submitEvent) => {
    submitEvent.preventDefault();
    if (input.value.trim() === '') {
      clear(status).append(errorBox('Enter a card number.'));
      input.focus();
      return;
    }
    act(payButton, 'Processing…', () => pay(booking.reference, { paymentToken: tokenizeCard(input.value) }));
  });
  cancelButton.addEventListener('click', () => act(cancelButton, 'Cancelling…', () => cancelBooking(booking.reference)));
  return form;
}

function bookingCard(booking) {
  return el('li', { class: 'card' }, [
    el('h2', { class: 'card-title' }, booking.eventTitle),
    el('p', { class: 'meta' }, formatDate(booking.eventStartsAt)),
    el('p', {}, `${booking.tierName} × ${booking.quantity} · ${formatPrice(booking.amountCents)}`),
    el('p', {}, ['Reference ', el('strong', { class: 'reference' }, booking.reference)]),
    el('p', {}, [el('span', { class: 'badge' }, booking.status)]),
    booking.status === 'pending' && payControls(booking),
  ]);
}

async function load() {
  root.setAttribute('aria-busy', 'true');
  try {
    await requirePageRole('attendee');
    const { bookings } = await listMyBookings();
    clear(root).append(
      bookings.length === 0
        ? el('p', { class: 'empty' }, ['You have no tickets yet. ', el('a', { href: 'index.html' }, 'Browse events')])
        : el('ul', { class: 'card-list' }, bookings.map(bookingCard)),
    );
  } catch (caught) {
    showLoadError(root, caught, 'tickets.html', load);
  } finally {
    root.setAttribute('aria-busy', 'false');
  }
}

renderNav();
await load();
