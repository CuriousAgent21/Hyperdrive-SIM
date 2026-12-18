// src/ui/hud.js
// The Keys button and its pop-out controls list (hidden until you click the button).

import { KEY_LABELS, PLAYER_ACTIONS } from '../../config/controls.js';
import { MODELS } from '../../config/models.js';
import { keyName } from '../game/keymap.js';

const $ = (id) => document.getElementById(id);

export function modelsSummary(robotStatus, arenaStatus) {
  const notSet = Object.entries(MODELS).filter(([k, m]) => !['robot', 'arena'].includes(k) && !m.file).map(([k]) => k);
  return `Robot: ${robotStatus}. Arena: ${arenaStatus}.${notSet.length ? ` Not loaded: ${notSet.join(', ')}.` : ''}`;
}

export class Hud {
  constructor({ robot, arena, keys }) {
    this.keys = keys;
    this.players = [1];
    this.showKeys(keys);
    const toggle = () => $('panel').classList.toggle('hidden-panel');
    window.addEventListener('keydown', (e) => { if (e.code === 'Tab') { e.preventDefault(); toggle(); } });
    $('keys-btn').onclick = (e) => { toggle(); e.currentTarget.blur(); };
  }

  showKeys(keys, players = this.players) {
    this.keys = keys; this.players = players;
    const list = $('keys');
    list.innerHTML = '';
    for (const p of players) {
      if (players.length > 1) { const h = document.createElement('div'); h.className = 'sub'; h.textContent = `Player ${p}`; list.appendChild(h); }
      for (const action of [...PLAYER_ACTIONS, ...(p === 1 ? ['switchCamera'] : [])]) {
        const code = keys[p === 1 ? action : `p2_${action}`];
        const row = document.createElement('div');
        row.className = 'key-row';
        row.innerHTML = `<kbd>${keyName(code)}</kbd><span>${KEY_LABELS[action]}</span>`;
        list.appendChild(row);
      }
    }
  }

  update({ match }) {
    for (const n of [1, 2]) { const r = match.players[n]; const el = document.getElementById(`split-${n}`); if (r && el) { el.textContent = `PLAYER ${n} - ${r.squad.toUpperCase()}`; el.style.borderLeft = `4px solid ${r.squad === 'red' ? '#e2463d' : '#3d6fe2'}`; } }
  }
}
