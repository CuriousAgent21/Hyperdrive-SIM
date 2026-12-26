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

export function startAccount() {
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
    bar.textContent = signedIn ? (saved.name || 'My account') : 'Guest \u00b7 Sign in';
    $('.acc-title').textContent = signedIn ? (saved.name || 'My account') : 'Sign in';
    form.hidden = signedIn;
    $('.acc-out').hidden = !signedIn;
    $('[data-close]').textContent = signedIn ? 'Close' : 'Play as guest';
    $('.social-note').textContent = signedIn ? 'Loading your matches...' : 'Sign in to save your matches and best score. Your email is only used for signing in.';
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

  const open = () => {
    status(''); paint(); pop.hidden = false;
    if (saved.session) loadPlayer().catch((e) => { paint(); $('.social-note').textContent = e.message; });
  };
  const close = () => { pop.hidden = true; remember({ chosen: true }); };   // they chose: do not open by itself again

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
      keep(data);
      remember({ chosen: true });
      form.reset();
      const playerName = data.user?.user_metadata?.name || email.split('@')[0].slice(0, 20);
      remember({ name: playerName });
      paint(); bar.focus(); status('You are signed in.');
      await loadPlayer(playerName);
    } catch (err) {
      status(err.message);
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  };

  $('.acc-out').onclick = async () => {
    try { await api('/auth/v1/logout?scope=local', { method: 'POST', token: await token() }); } catch { /* sign out here anyway */ }
    remember({ session: null, name: null });
    status('Signed out.'); paint();
  };

  // wake-up call for the database (guests too); a failure does not matter
  api('/rest/v1/rpc/ping', { body: {} }).catch(() => {});

  // The first time on Home, offer the choice: sign in or play as a guest
  const busy = () => ['intro', 'loading'].some((id) => document.getElementById(id)?.hidden === false)
    || !!document.getElementById('tapstart') || document.body.classList.contains('side-open')
    || !!document.querySelector('.social-pop:not([hidden])');
  const offer = () => {
    if (screen !== 'home' || saved.chosen || saved.session || !pop.hidden) return;
    if (busy()) { timer = setTimeout(offer, 500); return; }
    open();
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
