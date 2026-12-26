// src/ui/social.js
// The Share and Feedback buttons (bottom-right of the Home screen) and their two pop-ups.
// The pop-ups also open by themselves, but only on the Home screen: never in the intro, a match or the tutorial.

import './social.css';
import { SHARE, FORM, WHEN } from '../../config/social.js';

const STORE = 'hyperdrive.social.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } };
let saved = load();
const remember = (changes) => {
  saved = { ...saved, ...changes };
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* storage blocked */ }
};
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

export function startSocial() {
  const bar = el(`<div id="social" hidden>
    <button class="btn small" data-open="share">Share</button>
    <button class="btn small" data-open="feedback">Feedback</button></div>`);
  const sharePop = el(`<div class="social-pop" hidden><div class="social-box glass" role="dialog" aria-modal="true" aria-label="Share with friends">
    <h3>Share with friends</h3>
    <p class="social-note"></p>
    <button class="btn" data-share="link">Copy link</button>
    <button class="btn" data-share="message">Copy message</button>
    <button class="btn" data-share="whatsapp">WhatsApp</button>
    <button class="btn" data-share="gmail">Gmail</button>
    <button class="btn" data-share="more">More apps</button>
    <div class="social-status" aria-live="polite"></div>
    <button class="btn small" data-close></button></div></div>`);
  const feedPop = el(`<div class="social-pop" hidden><div class="social-box glass" role="dialog" aria-modal="true" aria-label="Feedback">
    <h3>Feedback</h3>
    <p class="social-note">Your feedback is really important to us. Please help us improve your experience.</p>
    <div class="social-stars">${[1, 2, 3, 4, 5].map((n) => `<button data-star="${n}" aria-label="${n} stars">&#9733;</button>`).join('')}</div>
    <textarea rows="4" maxlength="1000" placeholder="What did you like? What should we change?"></textarea>
    <div class="social-status" aria-live="polite"></div>
    <button class="btn primary" data-send>Send</button>
    <button class="btn small" data-close></button></div></div>`);
  document.body.append(bar, sharePop, feedPop);

  const message = `${SHARE.message} ${SHARE.link}`;
  const pops = { share: sharePop, feedback: feedPop };
  let open = null;        // { name, byItself } while a pop-up is up
  let screen;             // 'home', 'mappingscreen', 'over', or null in a match
  let timer = null;
  let rating = 0;

  const status = (pop, text) => { pop.querySelector('.social-status').textContent = text; };
  const stars = (n) => {
    rating = n;
    for (const b of feedPop.querySelectorAll('[data-star]')) b.classList.toggle('on', Number(b.dataset.star) <= n);
  };

  function show(name, byItself = false) {
    const pop = pops[name];
    open = { name, byItself };
    status(pop, '');
    pop.querySelector('[data-close]').textContent = byItself ? 'Maybe later' : 'Close';
    if (name === 'share') pop.querySelector('.social-note').textContent = message;
    pop.hidden = false;
  }
  function close() {
    if (!open) return;
    const { name, byItself } = open;
    // "Maybe later" on a pop-up that opened by itself: do not ask again for a few days
    if (byItself && !(name === 'share' ? saved.shared : saved.sent)) remember({ [`${name}Later`]: Date.now() });
    pops[name].hidden = true;
    open = null;
  }

  for (const b of bar.querySelectorAll('[data-open]')) b.onclick = () => show(b.dataset.open);
  for (const pop of Object.values(pops)) pop.querySelector('[data-close]').onclick = close;
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape') close(); });

  // ---------- sharing ----------
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); status(sharePop, 'Copied!'); }
    catch { status(sharePop, `Copy this: ${text}`); }
  };
  const go = (url) => window.open(url, '_blank', 'noopener');
  const actions = {
    link: () => copy(SHARE.link),
    message: () => copy(message),
    whatsapp: () => go(`https://wa.me/?text=${encodeURIComponent(message)}`),
    gmail: () => go(`https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(SHARE.subject)}&body=${encodeURIComponent(message)}`),
    more: () => navigator.share({ title: 'HYPERDRIVE', text: SHARE.message, url: SHARE.link }).catch(() => { /* they closed the menu */ }),
  };
  sharePop.querySelector('[data-share="more"]').hidden = !navigator.share;   // only where the device has a share menu
  for (const b of sharePop.querySelectorAll('[data-share]')) {
    b.onclick = () => { remember({ shared: true }); actions[b.dataset.share](); };
  }

  // ---------- feedback ----------
  for (const b of feedPop.querySelectorAll('[data-star]')) b.onclick = () => stars(Number(b.dataset.star));
  const box = feedPop.querySelector('textarea');
  const send = feedPop.querySelector('[data-send]');
  send.onclick = async () => {
    if (!rating) { status(feedPop, 'Tap a star first.'); return; }
    send.disabled = true;
    status(feedPop, 'Sending...');
    try {
      // "no-cors": Google Forms takes the answer but does not let another website read its reply
      await fetch(FORM.url, { method: 'POST', mode: 'no-cors', body: new URLSearchParams({ [FORM.rating]: String(rating), [FORM.comment]: box.value.trim() }) });
      remember({ sent: true });
      box.value = ''; stars(0);
      status(feedPop, 'Thank you!');
      const mine = open;
      setTimeout(() => { if (open && open === mine) close(); }, 1200);
    } catch {
      status(feedPop, 'Could not send. Check your internet and try again.');
    }
    send.disabled = false;
  };

  // ---------- opening by itself ----------
  const waited = (when) => !when || Date.now() - when > WHEN.laterDays * 86400000;
  const due = () => {
    const played = saved.matches || 0;
    if (!saved.sent && played >= WHEN.feedbackAfterMatches && waited(saved.feedbackLater)) return 'feedback';
    if (!saved.shared && played >= WHEN.shareAfterMatches && waited(saved.shareLater)) return 'share';
    return null;                 // only one of them at a time
  };
  // The intro, the loading screen, "tap to start" and the More sidebar all come first
  const busy = () => ['intro', 'loading'].some((id) => document.getElementById(id)?.hidden === false)
    || !!document.getElementById('tapstart') || document.body.classList.contains('side-open');
  const ask = () => {
    if (screen !== 'home' || open) return;
    if (busy()) { timer = setTimeout(ask, 1000); return; }
    const what = due();
    if (what) show(what, true);
  };

  return {
    // called by the menus every time the screen changes
    screen(which) {
      screen = which;
      bar.hidden = which !== 'home';
      if (which !== 'home') close();
      clearTimeout(timer);
      if (which === 'home') timer = setTimeout(ask, 900);
    },
    // called when a match runs all the way to "Time!"
    matchFinished() { remember({ matches: (saved.matches || 0) + 1 }); },
  };
}
