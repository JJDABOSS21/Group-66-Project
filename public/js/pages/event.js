// One event: its tiers, a quantity picker, and checkout (countdown + mock card).
// Data comes only from api.js. The page is event.html?id=<event id>.

import { createBooking, getEvent, joinWaitlist, pay, tokenizeCard } from '../api.js';
import { getUser, loginUrl, renderNav } from '../session.js';
import {
  clampQuantity,
  clear,
  el,
  errorBox,
  formatCountdown,
  formatDate,
  formatPrice,
  MAX_TICKETS_PER_BOOKING,
  maxQuantity,
  posterTile,
} from '../ui.js';

// How long seats are held for an unpaid booking. The API has no expiry yet
// (it arrives in Build 8), so the page counts from the booking's createdAt.
const HOLD_MINUTES = 10;

const main = document.getElementById('main');
const root = document.getElementById('event-root');

let currentEvent;
let countdownTimer;
let tierSection; // the <section> that holds the tier cards
let pageNotice; // a message area above the tiers, which survives re-drawing the tier cards

function stopCountdown() {
  clearInterval(countdownTimer);
  countdownTimer = undefined;
}

// An error from a booking or payment call, with a way back in if the login ran out.
function actionError(caught) {
  if (caught.code !== 'UNAUTHENTICATED') return errorBox(caught.message);
  renderNav();
  const next = `event.html?id=${currentEvent.id}`;
  return errorBox('Please log in as an attendee to continue.', [el('p', {}, [el('a', { href: loginUrl(next) }, 'Log in')])]);
}

// ---------- tiers ----------

function tierCard(tier, { locked }) {
  const soldOut = tier.seatsLeft <= 0;
  const max = maxQuantity(tier.seatsLeft);
  const inputId = `quantity-${tier.id}`;
  const hintId = `hint-${tier.id}`;
  const errorId = `error-${tier.id}`;

  const total = el('output', { class: 'total', for: inputId, 'aria-live': 'polite' });
  const hint = el('p', { class: 'hint', id: hintId });
  const error = el('div', { id: errorId });
  const input = el('input', {
    id: inputId,
    name: 'quantity',
    type: 'number',
    min: soldOut ? 0 : 1,
    max,
    step: 1,
    value: soldOut ? 0 : 1,
    inputmode: 'numeric',
    disabled: soldOut || locked,
    'aria-describedby': hintId,
  });
  const button = el('button', { type: 'submit', class: 'button', disabled: soldOut || locked }, soldOut ? 'Sold out' : 'Book tickets');

  function refresh(note) {
    if (soldOut) {
      hint.textContent = 'No seats left in this tier.';
      return;
    }
    const quantity = clampQuantity(input.value, max);
    total.textContent = `Total: ${formatPrice(tier.priceCents * quantity)}`;
    const limit = tier.seatsLeft < 10 ? `Only ${tier.seatsLeft} left` : 'Up to 10 per booking';
    hint.textContent = note ? `${note} ${limit}.` : `${limit}.`;
  }

  // Never let the box show more than 10 or more than the seats left.
  input.addEventListener('input', () => {
    const typed = Number.parseInt(input.value, 10);
    if (Number.isFinite(typed) && typed > max) {
      input.value = String(max);
      refresh(`The most you can book is ${max}.`);
    } else {
      refresh();
    }
  });
  input.addEventListener('change', () => {
    input.value = String(clampQuantity(input.value, max));
    refresh();
  });

  const form = el('form', { class: 'quantity-form', novalidate: true }, [
    el('div', { class: 'field field-small' }, [
      el('label', { for: inputId }, `Quantity for ${tier.name}`),
      input,
      hint,
    ]),
    total,
    button,
    error,
  ]);

  const waitlistControls = soldOut
    ? (() => {
      const waitlistInputId = `waitlist-quantity-${tier.id}`;
      const waitlistHintId = `waitlist-hint-${tier.id}`;
      const waitlistQuantity = el('input', {
        id: waitlistInputId,
        name: 'waitlistQuantity',
        type: 'number',
        min: 1,
        max: MAX_TICKETS_PER_BOOKING,
        step: 1,
        value: 1,
        required: true,
        disabled: locked,
        'aria-describedby': waitlistHintId,
      });
      const waitlistError = el('div');
      const waitlistStatus = el('p', { class: 'hint', 'aria-live': 'polite' });
      const joinButton = el('button', {
        type: 'button',
        class: 'button button-secondary',
        disabled: locked,
      }, 'Join waitlist');

      joinButton.addEventListener('click', async () => {
        const user = getUser();
        if (!user) {
          window.location.assign(loginUrl(`event.html?id=${encodeURIComponent(currentEvent.id)}`));
          return;
        }
        const quantity = clampQuantity(waitlistQuantity.value, MAX_TICKETS_PER_BOOKING);
        waitlistQuantity.value = String(quantity);
        clear(waitlistError);
        joinButton.disabled = true;
        joinButton.textContent = 'Joining…';
        try {
          await joinWaitlist({ tierId: tier.id, quantity });
          waitlistQuantity.disabled = true;
          joinButton.textContent = 'Waitlist request pending';
          waitlistStatus.textContent = `${quantity} ${quantity === 1 ? 'ticket' : 'tickets'} requested.`;
        } catch (caught) {
          joinButton.disabled = false;
          joinButton.textContent = 'Join waitlist';
          waitlistError.append(actionError(caught));
        }
      });

      return el('div', { class: 'waitlist-controls' }, [
        el('div', { class: 'field field-small' }, [
          el('label', { for: waitlistInputId }, `Tickets wanted for ${tier.name}`),
          waitlistQuantity,
          el('p', { id: waitlistHintId, class: 'hint' }, `Choose 1 to ${MAX_TICKETS_PER_BOOKING} tickets.`),
        ]),
        joinButton,
        waitlistStatus,
        waitlistError,
      ]);
    })()
    : null;

  form.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    if (soldOut || locked) return;
    const quantity = clampQuantity(input.value, max);
    input.value = String(quantity);
    clear(error);
    button.disabled = true;
    button.textContent = 'Reserving…';
    try {
      const booking = await createBooking({ tierId: tier.id, quantity });
      startCheckout(booking, tier);
    } catch (caught) {
      button.disabled = false;
      button.textContent = 'Book tickets';
      if (caught.code === 'SOLD_OUT') {
        // Someone else may have taken the seats: show the numbers as they are now.
        await reloadTiers();
        clear(pageNotice);
        pageNotice.append(errorBox(`${caught.message}. The ticket numbers below are up to date.`));
      } else {
        error.append(actionError(caught));
      }
    }
  });

  refresh();

  return el('li', { class: soldOut ? 'card tier tier-sold-out' : 'card tier' }, [
    el('div', { class: 'tier-head' }, [
      el('h3', { class: 'card-title' }, tier.name),
      el('p', { class: 'price' }, formatPrice(tier.priceCents)),
      soldOut ? el('span', { class: 'badge badge-sold-out' }, 'Sold out') : el('span', { class: 'badge' }, `${tier.seatsLeft} left`),
    ]),
    form,
    waitlistControls,
  ]);
}

function renderTiers(tiers, { locked = false } = {}) {
  clear(tierSection);
  tierSection.append(
    el('h2', {}, 'Tickets'),
    el('ul', { class: 'card-list' }, tiers.map((tier) => tierCard(tier, { locked }))),
  );
}

async function reloadTiers() {
  try {
    currentEvent = await getEvent(currentEvent.id);
    renderTiers(currentEvent.tiers);
  } catch {
    // Keep what is on screen; the error message above already tells the person what happened.
  }
}

// ---------- checkout ----------

function startCheckout(booking, tier) {
  // One booking at a time: lock the tier forms while seats are held.
  renderTiers(currentEvent.tiers.map((t) => (t.id === tier.id ? { ...t, seatsLeft: t.seatsLeft - booking.quantity } : t)), {
    locked: true,
  });

  const expiresAt = Date.parse(booking.createdAt) + HOLD_MINUTES * 60 * 1000;
  const headingId = 'checkout-heading';
  const cardInput = el('input', {
    id: 'card-number',
    name: 'cardNumber',
    type: 'text',
    inputmode: 'numeric',
    autocomplete: 'cc-number',
    placeholder: '4242 4242 4242 4242',
    required: true,
    'aria-describedby': 'card-hint',
  });
  const payButton = el('button', { type: 'submit', class: 'button' }, `Pay ${formatPrice(booking.amountCents)}`);
  const status = el('div', { class: 'status-area' });
  const clock = el('span', { class: 'countdown-time' }, formatCountdown((expiresAt - Date.now()) / 1000));
  const countdown = el('p', { class: 'countdown', role: 'timer', 'aria-live': 'off' }, ['Seats held for ', clock]);

  const payForm = el('form', { class: 'pay-form', novalidate: true }, [
    el('div', { class: 'field' }, [
      el('label', { for: 'card-number' }, 'Card number'),
      cardInput,
      el('p', { id: 'card-hint', class: 'hint' }, 'Mock payment, no real money moves. Use 4242 4242 4242 4242 to pay. Any other number is declined.'),
    ]),
    payButton,
    status,
  ]);

  const checkout = el('section', { class: 'checkout', 'aria-labelledby': headingId }, [
    el('h2', { id: headingId, tabindex: '-1' }, 'Checkout'),
    el('dl', { class: 'summary' }, [
      el('dt', {}, 'Event'),
      el('dd', {}, currentEvent.title),
      el('dt', {}, 'Ticket'),
      el('dd', {}, `${tier.name} × ${booking.quantity}`),
      el('dt', {}, 'Total'),
      el('dd', {}, formatPrice(booking.amountCents)),
      el('dt', {}, 'Booking reference'),
      el('dd', {}, booking.reference),
    ]),
    countdown,
    payForm,
  ]);
  tierSection.after(checkout);
  checkout.querySelector(`#${headingId}`).focus();

  function expire() {
    stopCountdown();
    clock.textContent = formatCountdown(0);
    payButton.disabled = true;
    cardInput.disabled = true;
    clear(status);
    status.append(
      errorBox('Your hold has run out. Choose your tickets again.', [
        el('button', { type: 'button', class: 'button', onclick: () => window.location.reload() }, 'Choose tickets again'),
      ]),
    );
  }

  function tick() {
    const secondsLeft = (expiresAt - Date.now()) / 1000;
    if (secondsLeft <= 0) {
      expire();
      return;
    }
    clock.textContent = formatCountdown(secondsLeft);
  }
  stopCountdown();
  countdownTimer = setInterval(tick, 1000);
  tick();

  payForm.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    clear(status);
    if (cardInput.value.trim() === '') {
      status.append(errorBox('Enter a card number.'));
      cardInput.focus();
      return;
    }

    payButton.disabled = true;
    payButton.textContent = 'Processing…';
    try {
      const paid = await pay(booking.reference, { paymentToken: tokenizeCard(cardInput.value) });
      stopCountdown();
      showConfirmation(checkout, paid, tier);
    } catch (caught) {
      payButton.disabled = false;
      payButton.textContent = `Pay ${formatPrice(booking.amountCents)}`;
      if (caught.code === 'PAYMENT_DECLINED') {
        // The booking is still pending, so the person can try again, here and now.
        status.append(errorBox('Your card was declined. Check the number or try another card, then press Pay again.'));
        cardInput.focus();
      } else {
        status.append(actionError(caught));
      }
    }
  });
}

function showConfirmation(checkout, booking, tier) {
  const heading = el('h2', { tabindex: '-1' }, 'Booking confirmed');
  const confirmation = el('section', { class: 'checkout confirmation', 'aria-live': 'polite' }, [
    heading,
    el('p', {}, `Thank you! You have ${booking.quantity} × ${tier.name} for ${currentEvent.title}.`),
    el('p', {}, ['Your booking reference is ', el('strong', { class: 'reference' }, booking.reference), '.']),
    el('p', {}, `Paid: ${formatPrice(booking.amountCents)}`),
    el('p', {}, [el('a', { href: 'index.html' }, 'Back to all events')]),
  ]);
  checkout.replaceWith(confirmation);
  heading.focus();
}

// ---------- page ----------

function renderEvent(event) {
  clear(root);
  pageNotice = el('div');
  tierSection = el('section', { class: 'tiers', 'aria-label': 'Ticket tiers' });
  root.append(
    el('div', { class: 'event-hero' }, [
      posterTile(event),
      el('div', { class: 'event-hero-info' }, [
        el('h1', {}, event.title),
        el('p', { class: 'meta' }, [
          el('time', { datetime: event.startsAt }, formatDate(event.startsAt)),
          ` · ${event.venue}, ${event.city}`,
        ]),
      ]),
    ]),
    pageNotice,
    tierSection,
  );
  renderTiers(event.tiers);
}

async function init() {
  renderNav();
  const id = new URLSearchParams(window.location.search).get('id');
  if (!id) {
    clear(root);
    root.append(errorBox('No event was chosen.', [el('p', {}, [el('a', { href: 'index.html' }, 'Browse all events')])]));
    return;
  }

  try {
    currentEvent = await getEvent(id);
    document.title = `${currentEvent.title} | Event Ticketing`;
    renderEvent(currentEvent);
  } catch (caught) {
    clear(root);
    root.append(
      caught.code === 'NOT_FOUND'
        ? errorBox('We could not find that event.', [el('p', {}, [el('a', { href: 'index.html' }, 'Browse all events')])])
        : errorBox(`Could not load the event. ${caught.message}`, [
            el('button', { type: 'button', class: 'button', onclick: init }, 'Try again'),
          ]),
    );
  } finally {
    main.setAttribute('aria-busy', 'false');
  }
}

await init();
