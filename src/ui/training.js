// src/ui/training.js
// Secure training mode: More -> Training. Your six-digit key is checked by the database (never in this code).
// On a signed-in device every match you drive is recorded, compressed and saved, with a "REC" sign on screen.

import './social.css';
import './training.css';
import { TRAINING } from '../../config/training.js';
import { makeRecorder, pack } from '../game/recorder.js';
import { rpc } from './account.js';

const STORE = 'hyperdrive.training.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } };
let saved = load();
const remember = (changes) => {
  saved = { ...saved, ...changes };
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* storage blocked or full */ }
};

export function startTraining({ match, info, allowed }) {
  const pop = document.createElement('div');
  pop.className = 'social-pop';
  pop.hidden = true;
  pop.innerHTML = `<div class="social-box glass" role="dialog" aria-modal="true" aria-label="Training mode">
    <h3>Training mode</h3>
    <p class="social-note"></p>
    <form><input type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="off" placeholder="Six-digit key" aria-label="Six-digit key">
      <button class="btn primary">Start training on this device</button></form>
    <button class="btn" data-stop>Stop training on this device</button>
    <div class="social-status" aria-live="polite"></div>
    <button class="btn small" data-close>Close</button></div>`;
  const badge = document.createElement('div');
  badge.id = 'rec-badge';
  badge.textContent = '\u25CF REC training';
  badge.hidden = true;
  document.body.append(pop, badge);

  const $ = (q) => pop.querySelector(q);
  const status = (text) => { $('.social-status').textContent = text; };
  const paint = () => {
    const on = !!saved.token;
    $('form').hidden = on;
    $('[data-stop]').hidden = !on;
    $('.social-note').textContent = on
      ? 'Training is ON for this device. The matches you drive are recorded and saved to make the bots better.'
      : 'Type your key to record the matches driven on this device.';
  };
  const close = () => { pop.hidden = true; };
  document.getElementById('training-btn').onclick = () => { status(saved.unsent?.length ? `${saved.unsent.length} match(es) waiting to upload.` : ''); paint(); pop.hidden = false; };
  $('[data-close]').onclick = close;
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape') close(); });
  $('[data-stop]').onclick = () => { remember({ token: null, unsent: [] }); recorder = null; badge.hidden = true; paint(); status('Training is off.'); };
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    const input = $('input'), button = $('form button');
    button.disabled = true;
    status('Checking...');
    try {
      const res = await rpc('training_login', { p_key: input.value });
      if (res?.token) { remember({ token: res.token }); paint(); status('Done. Your next match will be recorded.'); }
      else status(res?.locked ? 'Too many wrong tries. Try again later.' : 'Wrong key.');
    } catch { status('Cannot reach the server. Try again.'); }
    input.value = '';
    button.disabled = false;
  };

  // Send what is waiting. A match leaves the list only when the server has answered.
  let sending = false;
  async function send() {
    if (sending) return;
    sending = true;
    try {
      while (saved.token && saved.unsent?.length) {
        const run = saved.unsent[0];
        const answer = await rpc('training_upload', { p_token: saved.token, p_meta: run.meta, p_data: run.data });
        if (answer === 'denied') { remember({ token: null, unsent: [] }); break; }   // switched off from the database
        if (answer !== 'saved') break;                                                // full: keep it for later
        remember({ unsent: saved.unsent.slice(1) });
      }
    } catch { /* offline: it stays on the device and is tried next time */ }
    sending = false;
  }
  send();

  let recorder = null;
  return {
    // every frame of the match
    update(paused) {
      const on = !!saved.token && allowed && match.started && !match.ended;
      badge.hidden = !on || paused;
      if (!on || paused) return;
      recorder ??= makeRecorder(match, info);
      recorder.update();
    },
    // once, when a match ends
    async finished() {
      const done = recorder;
      recorder = null;
      badge.hidden = true;
      if (!done || !saved.token || done.length < 50) return;      // under 5 seconds: nothing to learn
      const { meta, body } = done.result();
      const { data, gzip } = await pack(body);
      remember({ unsent: [...(saved.unsent || []), { meta: { ...meta, gzip }, data }].slice(-TRAINING.keepUnsent) });
      send();
    },
  };
}
