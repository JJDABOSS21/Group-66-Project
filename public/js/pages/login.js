// Log in and sign up. Where to go next depends on the role the server returns.

import { login, signup } from '../api.js';
import { homeFor, renderNav, safeNext, saveSession } from '../session.js';
import { clear, errorBox } from '../ui.js';

function wire(formId, send, busyText) {
  const form = document.getElementById(formId);
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector('.status-area');
  const label = button.textContent;

  form.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    clear(status);
    button.disabled = true;
    button.textContent = busyText;
    try {
      const session = await send(Object.fromEntries(new FormData(form)));
      saveSession(session);
      const next = safeNext(new URLSearchParams(window.location.search).get('next'));
      window.location.assign(next ?? homeFor(session.user.role));
    } catch (caught) {
      status.append(errorBox(caught.message));
      button.disabled = false;
      button.textContent = label;
    }
  });
}

renderNav();
wire('login-form', login, 'Logging in…');
wire('signup-form', signup, 'Creating account…');
