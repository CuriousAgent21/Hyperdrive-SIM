// src/ui/shards.js - the Shards box on Home (left of More) and "what you earned" on the Time! screen.
import './shards.css';
import { computeRewards } from '../game/rewards.js';
import { MULTIPLIERS } from '../../config/rewards.js';
import { rpc, signedIn } from './account.js';
import { guestId } from './board.js';

const STORE = 'hyperdrive.shards.v1';

// The crystal: one main pillar, two leaning ones and small ones at the base, with gold edges.
export const CRYSTAL = `<svg viewBox="0 0 100 94" aria-hidden="true"><g stroke="#f2c14e" stroke-width="2" stroke-linejoin="round">
<g transform="rotate(-32 40 80)"><path d="M33 42 40 32 40 46Z" fill="#dcb0f0"/><path d="M40 32 48 42 40 46Z" fill="#b57bd9"/><path d="M33 42 40 46 40 82 33 78Z" fill="#a467cc"/><path d="M40 46 48 42 48 78 40 82Z" fill="#7e42a8"/></g>
<g transform="rotate(32 60 80)"><path d="M52 40 60 30 60 44Z" fill="#dcb0f0"/><path d="M60 30 67 40 60 44Z" fill="#b57bd9"/><path d="M52 40 60 44 60 82 52 78Z" fill="#a467cc"/><path d="M60 44 67 40 67 78 60 82Z" fill="#7e42a8"/></g>
<path d="M39 22 50 4 45 27Z" fill="#c795e6"/><path d="M50 4 57 27 45 27Z" fill="#e6c4f7"/><path d="M50 4 62 22 57 27Z" fill="#a467cc"/>
<path d="M39 22 45 27 45 86 39 80Z" fill="#9b5cc4"/><path d="M45 27 57 27 57 86 45 86Z" fill="#b274d8"/><path d="M57 27 62 22 62 80 57 86Z" fill="#7a3ea3"/>
<path d="M20 74 28 68 36 76 33 88 22 85Z" fill="#a467cc"/><path d="M20 74 28 77 36 76 28 68Z" fill="#dcb0f0"/>
<path d="M64 76 73 69 81 75 77 86 66 88Z" fill="#8a4fb3"/><path d="M64 76 72 78 81 75 73 69Z" fill="#c795e6"/>
<path d="M50 68 55 62 61 67 60 89 51 89Z" fill="#a467cc"/><path d="M50 68 55 71 61 67 55 62Z" fill="#e6c4f7"/>
<path d="M34 76 41 70 47 76 45 91 36 90Z" fill="#8a4fb3"/><path d="M34 76 40 79 47 76 41 70Z" fill="#dcb0f0"/></g></svg>`;

// Totals on top, then what each thing earned, then every multiplier on its own line.
function breakdown(r, facts) {
  const x = (n) => `&times;${Math.round(n * 100) / 100}`;
  const rank = !facts.practice;                    // practice earns no ranking points
  const row = (label, a, b, cls = '') => `<tr class="${cls}"><td>${label}</td><td>${a}</td>${rank ? `<td>${b}</td>` : ''}</tr>`;
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const mult = facts.practice
    ? [['Practice', x(MULTIPLIERS.practice)]]
    : [[`${cap(facts.difficulty)} bots`, x(MULTIPLIERS.difficulty[facts.difficulty])], [cap(facts.result), x(MULTIPLIERS.result[facts.result])]];
  if (facts.assist) mult.push(['Assist Mode', x(MULTIPLIERS.assist)]);
  return `<p class="reward-total">+${r.shards} Shards${rank ? ` &middot; +${r.rank} ranking points` : ''}</p><table>`
    + row('', 'Shards', 'Points', 'head')
    + r.items.map((i) => row(i.label, i.shards, i.rank)).join('')
    + mult.map(([label, m]) => row(label, m, m, 'mult')).join('')
    + row('You earned', r.shards, r.rank, 'sum') + '</table>';
}

export function startShards() {
  // guests and the signed-in player have their own count
  const key = () => (signedIn() ? `${STORE}.me` : STORE);
  const cached = () => { try { return Number(localStorage.getItem(key())) || 0; } catch { return 0; } };
  let total = cached();

  const box = document.createElement('div');
  box.id = 'shards-box';
  box.hidden = true;
  box.innerHTML = `${CRYSTAL}<b></b>`;
  document.body.append(box);
  const earned = document.createElement('div');
  earned.id = 'reward';
  document.getElementById('results').after(earned);      // beside the score table (under it on a narrow screen)

  const set = (n) => {
    total = n;
    box.querySelector('b').textContent = n;
    box.title = `${n} Shards`;
    box.setAttribute('aria-label', `${n} Shards`);
    try { localStorage.setItem(key(), String(n)); } catch { /* ignore */ }
  };
  set(total);

  // the database holds the real count; if it cannot be reached we keep showing the last one
  async function sync() {
    set(cached());
    const me = signedIn();
    try {
      const [row] = await rpc('my_rank', { p_guest: guestId() });
      if (me !== signedIn()) return;
      if (row) set(row.shards); else if (me) set(0);
    } catch { /* offline or asleep */ }
  }
  window.addEventListener('hd-account', sync);

  return {
    screen(which) { box.hidden = which !== 'home'; if (which === 'home') sync(); },
    // facts is null for a match that earns nothing (two players, Watch bots, ended early)
    matchFinished(facts) {
      if (!facts) { earned.textContent = ''; return; }
      const r = computeRewards(facts);
      set(total + r.shards);
      // send what happened; the database works out the same numbers and keeps the totals
      rpc('submit_match', { p_guest: guestId(), p_facts: facts })
        .then(([row]) => { if (row) set(row.shards); })
        .catch(() => { earned.insertAdjacentHTML('beforeend', '<p class="reward-why">Could not reach the server, so this match is not on the leaderboard.</p>'); });
      earned.innerHTML = breakdown(r, facts);
    },
  };
}
