// Shared by the private pages. A convenience for the person only: the server
// refuses the data whatever this shows.

import { getMe } from '../api.js';
import { loginUrl, renderNav } from '../session.js';
import { clear, el, errorBox } from '../ui.js';

const link = (href, text) => el('p', {}, [el('a', { href }, text)]);

export function showLoadError(root, caught, page, retry) {
  clear(root);
  if (caught.code === 'UNAUTHENTICATED') {
    renderNav();
    root.append(errorBox('Please log in to see this page.', [link(loginUrl(page), 'Log in')]));
  } else if (caught.code === 'FORBIDDEN') {
    root.append(errorBox(caught.message, [link('index.html', 'Browse events')]));
  } else {
    root.append(
      errorBox(`Could not load this page. ${caught.message}`, [
        el('button', { type: 'button', class: 'button', onclick: retry }, 'Try again'),
      ]),
    );
  }
}

// Ask the server who this is before drawing anything private.
export async function requirePageRole(role) {
  const { user } = await getMe();
  if (user.role !== role) {
    const error = new Error(`This page is for ${role} accounts.`);
    error.code = 'FORBIDDEN';
    throw error;
  }
  return user;
}
