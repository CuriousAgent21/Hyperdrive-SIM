// src/ui/hud.js
// The Keys button and its pop-out controls list (hidden until you click the button).

import { KEY_LABELS, PLAYER_ACTIONS } from '../../config/controls.js';
import { MODELS } from '../../config/models.js';
import { keyName } from '../game/keymap.js';
import { EASY } from '../../config/easy.js';

const $ = (id) => document.getElementById(id);

export function modelsSummary(robotStatus, arenaStatus) {
  const notSet = Object.entries(MODELS).filter(([k, m]) => !['robot', 'arena'].includes(k) && !m.file).map(([k]) => k);
  return `Robot: ${robotStatus}. Arena: ${arenaStatus}.${notSet.length ? ` Not loaded: ${notSet.join(', ')}.` : ''}`;
}

export class Hud {
  // keysets = { one, two }; players = the player numbers in this match, e.g. [1] or [1, 2]
  constructor({ robot, arena, keysets, players = [1], easy = false }) {
    this.easy = easy; this.showAll = !easy;     // Easy mode shows only the main keys until "Show all keys" is pressed
    this.keysets = keysets;
    this.players = players;
    this.thisMatch = players.length > 1 ? 'two' : 'one';     // the key set this match really uses
    this.view = this.thisMatch;                              // the key set the panel is showing
    for (const b of $('keys-mode').querySelectorAll('button')) b.onclick = () => { this.view = b.dataset.v; this.showKeys(); b.blur(); };
    this.showKeys();
    const toggle = () => $('panel').classList.toggle('hidden-panel');
    window.addEventListener('keydown', (e) => { if (e.code === 'Tab' && !e.target.closest?.('input, textarea')) { e.preventDefault(); toggle(); } });
    $('keys-btn').onclick = (e) => { toggle(); e.currentTarget.blur(); };
  }

  // Draw the list for the key set being viewed: 1 player (Player 1 only) or 2 players (both halves of the keyboard).
  showKeys() {
    const keys = this.keysets[this.view];
    for (const b of $('keys-mode').querySelectorAll('button')) b.classList.toggle('sel', b.dataset.v === this.view);
    const list = $('keys');
    list.innerHTML = '';
    const note = document.createElement('div'); note.className = 'sub';
    note.textContent = (this.view === this.thisMatch ? 'These keys are used in this match.' : 'Not used in this match - just for checking.')
      + (this.view === 'two' ? ' Player 1: left half of the keyboard. Player 2: right half.' : '');
    list.appendChild(note);
    const players = this.view === 'two' ? [1, 2] : [1];
    for (const p of players) {
      if (players.length > 1) { const h = document.createElement('div'); h.className = 'sub'; h.textContent = `Player ${p}`; list.appendChild(h); }
      const all = [...PLAYER_ACTIONS, ...(p === 1 ? ['switchCamera'] : [])];
      for (const action of this.showAll ? all : all.filter((a) => EASY.essentialKeys.includes(a))) {
        const code = keys[p === 1 ? action : `p2_${action}`];
        const row = document.createElement('div');
        row.className = 'key-row';
        row.innerHTML = `<kbd>${keyName(code)}</kbd><span>${KEY_LABELS[action]}</span>`;
        list.appendChild(row);
      }
    }
    if (this.easy) {
      const more = document.createElement('button'); more.className = 'btn small';
      more.textContent = this.showAll ? 'Show fewer keys' : 'Show all keys';
      more.onclick = () => { this.showAll = !this.showAll; this.showKeys(); more.blur(); };
      list.appendChild(more);
    }
  }

  update({ match }) {
    for (const n of [1, 2]) { const r = match.players[n]; const el = document.getElementById(`split-${n}`); if (r && el) { el.textContent = `PLAYER ${n} - ${r.squad.toUpperCase()}`; el.style.borderLeft = `4px solid ${r.squad === 'red' ? '#e2463d' : '#3d6fe2'}`; } }
  }
}
