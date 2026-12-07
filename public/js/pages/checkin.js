import { checkin } from '../api.js';
import { renderNav } from '../session.js';
import { clear, el, errorBox } from '../ui.js';
import { requirePageRole, showLoadError } from './guard.js';

const root = document.getElementById('checkin-root');

async function load() {
  root.setAttribute('aria-busy', 'true');
  try {
    await requirePageRole('staff');
    const eventId = el('input', { id: 'event-id', name: 'eventId', type: 'text', required: true });
    const code = el('input', { id: 'ticket-code', name: 'code', type: 'text', required: true });
    const status = el('div', { class: 'status-area' });
    const button = el('button', { type: 'submit', class: 'button' }, 'Check in');
    const form = el('form', { class: 'panel', novalidate: true }, [
      el('div', { class: 'field' }, [el('label', { for: 'event-id' }, 'Event id'), eventId]),
      el('div', { class: 'field' }, [el('label', { for: 'ticket-code' }, 'Ticket code'), code]),
      button,
      status,
    ]);
    form.addEventListener('submit', async (submitEvent) => {
      submitEvent.preventDefault();
      clear(status);
      button.disabled = true;
      try {
        const result = await checkin(eventId.value.trim(), code.value.trim());
        status.append(el('div', { class: 'message', role: 'status' },
          `Checked in at ${result.checkedAt} (${result.reference})`));
      } catch (caught) {
        status.append(errorBox(caught.message));
      } finally {
        button.disabled = false;
      }
    });
    clear(root).append(form);
  } catch (caught) {
    showLoadError(root, caught, 'checkin.html', load);
  } finally {
    root.setAttribute('aria-busy', 'false');
  }
}

renderNav();
await load();
