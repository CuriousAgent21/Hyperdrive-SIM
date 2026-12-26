// src/ui/board.js - the leaderboard (ranking points). Guests are on it too, under a name they choose.
import './board.css';
import { rpc, signedIn } from './account.js';

const STORE = 'hyperdrive.guest.v1';
let id = null;
// a random number that says "this browser" for a guest. It is never shown to anyone.
export function guestId() {
  if (id) return id;
  try { id = localStorage.getItem(STORE); } catch { /* storage blocked */ }
  if (!id) {
    id = crypto.randomUUID();
    try { localStorage.setItem(STORE, id); } catch { /* ignore */ }
  }
  return id;
}

export function startBoard() {
  const btn = document.createElement('button');
  btn.id = 'board-btn';
  btn.className = 'btn small';
  btn.textContent = 'Leaderboard';
  btn.hidden = true;
  const pop = document.createElement('div');
  pop.id = 'board-pop';
  pop.className = 'social-pop';
  pop.hidden = true;
  pop.innerHTML = `<div class="social-box glass" role="dialog" aria-modal="true" aria-label="Leaderboard">
    <h3>Leaderboard</h3>
    <p class="social-note">Ranking points from 1 player matches.</p>
    <ol class="board-list"></ol>
    <form class="board-name">
      <input name="nick" maxlength="20" required placeholder="Your leaderboard name" autocomplete="nickname">
      <button class="btn">Save name</button>
    </form>
    <div class="social-status" aria-live="polite"></div>
    <button class="btn small" data-close>Close</button></div>`;
  document.body.append(btn, pop);

  const $ = (q) => pop.querySelector(q);
  const status = (text) => { $('.social-status').textContent = text; };

  async function load() {
    $('.board-name').hidden = signedIn();
    $('.board-list').textContent = '';
    status('Loading...');
    try {
      const [rows, mine] = await Promise.all([rpc('leaderboard', { p_guest: guestId() }), rpc('my_rank', { p_guest: guestId() })]);
      $('.board-list').textContent = '';
      for (const r of rows) {
        const li = document.createElement('li');
        li.classList.toggle('me', r.me);
        for (const text of [r.place, r.me ? `${r.name} (you)` : r.name, r.points]) {
          const cell = document.createElement('span');
          cell.textContent = text;              // names are typed by players: always as plain text
          li.append(cell);
        }
        $('.board-list').append(li);
      }
      if (!signedIn()) $('[name=nick]').value = mine[0]?.name || '';
      const nameless = !signedIn() && !mine[0]?.name;
      status(nameless ? 'Type a name to appear here.' : rows.length ? '' : 'No one yet. Play a match!');
    } catch (e) { status(e.message); }
  }

  const close = () => { pop.hidden = true; };
  btn.onclick = () => { pop.hidden = false; load(); };
  $('[data-close]').onclick = close;
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape') close(); });
  $('.board-name').onsubmit = async (e) => {
    e.preventDefault();
    try { await rpc('set_guest_name', { p_guest: guestId(), p_name: $('[name=nick]').value }); await load(); }
    catch (err) { status(err.message); }
  };

  return {
    screen(which) { btn.hidden = which !== 'home'; if (which !== 'home') close(); },
  };
}
