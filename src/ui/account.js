// src/ui/account.js
// Email sign up / sign in, or play as a guest. Signed-in players get their matches and best score saved.
// The game never waits for this: if the server is asleep or you are offline, you just play as a guest.

import './account.css';
import { SUPABASE } from '../../config/supabase.js';

const STORE = 'hyperdrive.account.v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { /* storage blocked */ }
const remember = (changes) => {
  saved = { ...saved, ...changes };
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* ignore */ }
};

// One request to Supabase. Throws an Error with a readable message if it fails.
async function api(path, { body, token, method = body ? 'POST' : 'GET', headers = {} } = {}) {
  let res;
  try {
    res = await fetch(SUPABASE.url + path, {
      method,
      headers: { apikey: SUPABASE.key, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the sign-in server. You can still play as a guest.');
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) throw Object.assign(new Error(data?.msg || data?.error_description || data?.message || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

// The "session" is the proof that you are signed in. It runs out after an hour, so we renew it.
const keep = (s) => remember({ session: { access: s.access_token, refresh: s.refresh_token, until: Date.now() + (s.expires_in - 60) * 1000 } });
async function token() {
  if (!saved.session) return null;
  if (Date.now() > saved.session.until) {
    try { keep(await api('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: saved.session.refresh } })); }
    catch (e) {
      if (e.status === 400 || e.status === 401) remember({ session: null, name: null });   // really signed out
      throw e;
    }
  }
  return saved.session.access;
}

// A link in our emails opens the game with the details after "#". Read them once, then clean the address bar.
function readEmailLink() {
  const p = new URLSearchParams(location.hash.slice(1));
  const type = p.get('type');
  const failed = p.get('error_description');
  const good = p.get('access_token') && (type === 'recovery' || type === 'signup');
  if (!failed && !good) return null;                        // a normal visit, or #play / #tutorial1
  history.replaceState(null, '', location.pathname + location.search);
  if (failed) return { error: 'That email link did not work (' + failed + '). Ask for a new one.' };
  return { type, session: { access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: Number(p.get('expires_in')) || 3600 } };
}

// For the leaderboard and Shards: call a database function, as yourself if you are signed in.
export const signedIn = () => !!saved.session;
export async function rpc(fn, body) { return api(`/rest/v1/rpc/${fn}`, { token: await token(), body }); }
const changed = () => window.dispatchEvent(new Event('hd-account'));   // tells them you signed in or out

export function startAccount() {
  let link = readEmailLink();
  const bar = document.createElement('button');
  bar.id = 'account-btn';
  bar.className = 'btn small';
  bar.hidden = true;
  const pop = document.createElement('div');
  pop.id = 'account-pop';
  pop.className = 'social-pop';
  pop.hidden = true;
  pop.innerHTML = `<div class="social-box glass" role="dialog" aria-modal="true" aria-label="Sign in">
    <h3 class="acc-title"></h3>
    <p class="social-note"></p>
    <form class="acc-form">
      <input name="name" maxlength="20" placeholder="Player name (new accounts)" autocomplete="nickname">
      <input name="email" type="email" required placeholder="Email" autocomplete="email">
      <input name="password" type="password" required minlength="6" placeholder="Password (6 or more)" autocomplete="current-password">
      <button class="btn primary" value="in">Sign in</button>
      <button class="btn" value="up">Create account</button>
      <button type="button" class="acc-forgot">Forgot password?</button>
    </form>
    <form class="acc-new">
      <input name="password" type="password" required minlength="6" placeholder="New password (6 or more)" autocomplete="new-password">
      <button class="btn primary">Save new password</button>
    </form>
    <button class="btn acc-out">Sign out</button>
    <div class="social-status" aria-live="polite"></div>
    <button class="btn small" data-close></button></div>`;
  document.body.append(bar, pop);

  const $ = (q) => pop.querySelector(q);
  const form = $('.acc-form');
  const status = (text) => { $('.social-status').textContent = text; };
  let screen;
  let timer = null;

  const paint = () => {
    const signedIn = !!saved.session;
    const resetting = link?.type === 'recovery';
    $('.acc-new').hidden = !resetting;
    bar.textContent = signedIn ? (saved.name || 'My account') : 'Sign in';
    $('.acc-title').textContent = signedIn ? (saved.name || 'My account') : 'Sign in';
    form.hidden = signedIn || resetting;
    $('.acc-out').hidden = !signedIn || resetting;
    $('[data-close]').textContent = signedIn || resetting ? 'Close' : 'Play as guest';
    $('.social-note').textContent = signedIn ? 'Loading your matches...' : 'Sign in to save your matches and best score. Your player name shows on the leaderboard; your email is only used for signing in.';
    if (resetting) {
      $('.acc-title').textContent = 'Set a new password';
      $('.social-note').textContent = 'Type the password you want to use from now on.';
    }
  };

  // Make sure this player has a row, then show their numbers
  async function loadPlayer(name) {
    const t = await token();
    if (name) await api('/rest/v1/players?on_conflict=id', { token: t, body: { name }, headers: { Prefer: 'resolution=ignore-duplicates' } });
    const [row] = await api('/rest/v1/players?select=name,matches,best_score', { token: t });
    if (row) remember({ name: row.name });
    paint();
    if (row) $('.social-note').textContent = `Matches played: ${row.matches}. Best score: ${row.best_score}.`;
    else $('.social-note').textContent = 'You are signed in.';
  }

  // Signed in (by password or by email link): remember it and show the player's numbers
  async function signedInAs(session, user) {
    keep(session);
    const playerName = user?.user_metadata?.name || (user?.email || 'Player').split('@')[0].slice(0, 20);
    remember({ chosen: true, name: playerName });
    paint(); bar.focus(); status('You are signed in.');
    await loadPlayer(playerName);
    changed();
  }

  const open = () => {
    status(''); paint(); pop.hidden = false;
    if (link?.type === 'recovery') return;
    if (saved.session) loadPlayer().catch((e) => { paint(); $('.social-note').textContent = e.message; });
  };
  const close = () => { pop.hidden = true; link = null; remember({ chosen: true }); };   // they chose: do not open by itself again

  bar.onclick = open;
  $('[data-close]').onclick = close;
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !pop.hidden) close(); });

  form.onsubmit = async (e) => {
    e.preventDefault();                                     // do not reload the page
    const signUp = e.submitter?.value === 'up';
    const { name, email, password } = Object.fromEntries(new FormData(form));
    if (signUp && !name.trim()) { status('Type a player name first.'); return; }
    const buttons = form.querySelectorAll('button');
    buttons.forEach((b) => { b.disabled = true; });
    status('One moment...');
    try {
      const data = signUp
        ? await api('/auth/v1/signup', { body: { email, password, data: { name: name.trim() } } })
        : await api('/auth/v1/token?grant_type=password', { body: { email, password } });
      if (!data.access_token) { status('Check your email and open the link, then sign in here.'); return; }
      form.reset();
      await signedInAs(data, data.user);
    } catch (err) {
      status(err.message);
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  };

  $('.acc-forgot').onclick = async () => {
    const email = form.elements.email;
    if (!email.value || !email.checkValidity()) { status('Type your email above first.'); email.focus(); return; }
    status('One moment...');
    try {
      await api('/auth/v1/recover', { body: { email: email.value } });
      status('If that email has an account, we have sent it a link. Check spam too.');
    } catch (err) { status(err.message); }
  };

  $('.acc-new').onsubmit = async (e) => {
    e.preventDefault();
    const { password } = Object.fromEntries(new FormData(e.target));
    const button = e.target.querySelector('button');
    button.disabled = true;
    status('One moment...');
    try {
      const { session } = link;
      const user = await api('/auth/v1/user', { method: 'PUT', token: session.access_token, body: { password } });
      link = null;
      e.target.reset();
      await signedInAs(session, user);
      status('Password changed. You are signed in.');
    } catch (err) {
      status(err.message);
    } finally {
      button.disabled = false;
    }
  };

  // What to do with an email link, once the pop-up is on screen
  async function useLink() {
    if (link.error) { status(link.error); link = null; return; }
    if (link.type !== 'signup') return;                     // a password link waits for the new password
    const { session } = link;
    link = null;
    try {
      await signedInAs(session, await api('/auth/v1/user', { token: session.access_token }));
      status('Email confirmed. You are signed in.');
    } catch (err) { status(err.message); }
  }

  $('.acc-out').onclick = async () => {
    try { await api('/auth/v1/logout?scope=local', { method: 'POST', token: await token() }); } catch { /* sign out here anyway */ }
    remember({ session: null, name: null });
    status('Signed out.'); paint(); changed();
  };

  // wake-up call for the database (guests too); a failure does not matter
  api('/rest/v1/rpc/ping', { body: {} }).catch(() => {});

  // The first time on Home, offer the choice: sign in or play as a guest
  const busy = () => ['intro', 'loading'].some((id) => document.getElementById(id)?.hidden === false)
    || !!document.getElementById('tapstart') || document.body.classList.contains('side-open')
    || !!document.querySelector('.social-pop:not([hidden])');
  const offer = () => {
    if (screen !== 'home' || !pop.hidden || (!link && (saved.chosen || saved.session))) return;
    if (busy()) { timer = setTimeout(offer, 500); return; }
    open();
    if (link) useLink();
  };

  return {
    // called by the menus every time the screen changes
    screen(which) {
      screen = which;
      paint();
      bar.hidden = which !== 'home';
      if (which !== 'home') pop.hidden = true;
      clearTimeout(timer);
      if (which === 'home') timer = setTimeout(offer, 500);
    },
    // called when a match runs all the way to "Time!"
    async matchFinished(score) {
      if (!saved.session) return;                            // guests: nothing is saved online
      try { await api('/rest/v1/rpc/record_match', { token: await token(), body: { score } }); }
      catch { /* offline or asleep: this match is not saved */ }
    },
  };
}
