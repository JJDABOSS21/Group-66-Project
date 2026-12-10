// Who is logged in on this browser, and the header links that depend on it.
// This is only for showing the right screen. The server checks the token and
// the role on every request, so editing what is stored here gains nothing.

import { el } from './ui.js';

const KEY = 'ticketing.session';
let memory = null; // used when the browser refuses localStorage

export function getSession() {
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(KEY));
    return saved?.token && saved?.user ? saved : null;
  } catch {
    return memory;
  }
}

export const getToken = () => getSession()?.token;
export const getUser = () => getSession()?.user;

export function saveSession({ token, user }) {
  memory = { token, user };
  try {
    globalThis.localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Logged in until this page is left.
  }
}

export function clearSession() {
  memory = null;
  try {
    globalThis.localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}

// Only our own pages, so a crafted link cannot send someone to another site.
export function safeNext(value) {
  return /^(index|event|tickets|organizer|checkin)\.html(\?id=[\w-]+)?$/.test(value ?? '') ? value : null;
}

export function loginUrl(next) {
  return next ? `login.html?next=${encodeURIComponent(next)}` : 'login.html';
}

export function homeFor(role) {
  if (role === 'organizer') return 'organizer.html';
  if (role === 'attendee') return 'tickets.html';
  return 'index.html';
}

export function renderNav() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const user = getUser();
  document.getElementById('promo')?.toggleAttribute('hidden', Boolean(user)); // the "log in" strip is for logged-out visitors
  if (!user) {
    nav.replaceChildren(el('a', { href: 'login.html' }, 'Log in or sign up'));
    return;
  }
  const logOut = () => {
    clearSession();
    window.location.assign('index.html');
  };
  nav.replaceChildren(
    ...[
      user.role === 'attendee' && el('a', { href: 'tickets.html' }, 'My tickets'),
      user.role === 'organizer' && el('a', { href: 'organizer.html' }, 'My events'),
      user.role === 'staff' && el('a', { href: 'checkin.html' }, 'Check in'),
      el('span', { class: 'nav-user' }, `${user.email} (${user.role})`),
      el('button', { type: 'button', class: 'button button-secondary', onclick: logOut }, 'Log out'),
    ].filter(Boolean),
  );
}
