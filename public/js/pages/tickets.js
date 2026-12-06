// The attendee's own bookings: pay or cancel the unpaid ones.

import {
  acceptWaitlistOffer,
  cancelBooking,
  listMyBookings,
  listWaitlistOffers,
  pay,
  previewRefund,
  tokenizeCard,
} from '../api.js';
import { renderNav } from '../session.js';
import { clear, el, errorBox, formatCountdown, formatDate, formatPrice } from '../ui.js';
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
  cancelButton.addEventListener('click', async () => {
    try {
      const preview = await previewRefund(booking.reference);
      if (!window.confirm(`Refund: ${formatPrice(preview.refundCents)}. Confirm cancellation?`)) return;
      await act(cancelButton, 'Cancelling…', () => cancelBooking(booking.reference));
    } catch (caught) {
      status.append(errorBox(caught.message));
    }
  });
  return form;
}

function bookingCard(booking) {
  let controls = false;
  if (booking.status === 'pending') controls = payControls(booking);
  if (booking.status === 'paid') {
    const status = el('div', { class: 'status-area' });
    const button = el('button', { type: 'button', class: 'button button-secondary' }, 'Cancel booking');
    button.addEventListener('click', async () => {
      try {
        const preview = await previewRefund(booking.reference);
        if (!window.confirm(`Refund: ${formatPrice(preview.refundCents)}. Confirm cancellation?`)) return;
        button.disabled = true;
        await cancelBooking(booking.reference);
        await load();
      } catch (caught) {
        status.append(errorBox(caught.message));
        button.disabled = false;
      }
    });
    controls = el('div', {}, [button, status]);
  }
  return el('li', { class: 'card' }, [
    el('h2', { class: 'card-title' }, booking.eventTitle),
    el('p', { class: 'meta' }, formatDate(booking.eventStartsAt)),
    el('p', {}, `${booking.tierName} × ${booking.quantity} · ${formatPrice(booking.amountCents)}`),
    el('p', {}, ['Reference ', el('strong', { class: 'reference' }, booking.reference)]),
    el('p', {}, [el('span', { class: 'badge' }, booking.status)]),
    controls,
  ]);
}

function offerCard(offer) {
  const seconds = (Date.parse(offer.expiresAt) - Date.now()) / 1000;
  const countdown = el('span', { class: 'countdown-time' }, formatCountdown(seconds));
  const button = el('button', { type: 'button', class: 'button' }, 'Accept');
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await acceptWaitlistOffer(offer.id);
      await load();
    } catch (caught) {
      button.disabled = false;
      button.replaceWith(errorBox(caught.message));
    }
  });
  return el('li', { class: 'card' }, [
    el('h2', { class: 'card-title' }, 'Waitlist offer'),
    el('p', { class: 'countdown', role: 'timer' }, ['Expires in ', countdown]),
    button,
  ]);
}

async function load() {
  root.setAttribute('aria-busy', 'true');
  try {
    await requirePageRole('attendee');
    const { bookings } = await listMyBookings();
    const { offers } = await listWaitlistOffers();
    const activeOffers = offers.filter((offer) => offer.status === 'offered');
    clear(root).append(
      activeOffers.length
        ? el('section', {}, [el('h1', {}, 'Waitlist offers'), el('ul', { class: 'card-list' }, activeOffers.map(offerCard))])
        : false,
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
