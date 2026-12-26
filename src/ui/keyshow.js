// src/ui/keyshow.js
// Shows each key you press, lit in your Squad colour. On/off switch in the More sidebar (saved in this browser).
import './keyshow.css';
import { KEY_LABELS, actionFor, PLAYER_ACTIONS } from '../../config/controls.js';
import { keyName } from '../game/keymap.js';

const STORE = 'hyperdrive.keyshow.v1';
const LINGER = 600;   // ms a key stays lit after you let go

export function startKeyShow({ input, match, keys }) {
  let on = true;
  try { on = localStorage.getItem(STORE) !== 'off'; } catch { /* default on */ }

  const box = Object.assign(document.createElement('div'), { id: 'keyshow' });
  document.body.appendChild(box);

  // The switch in the sidebar
  const section = document.createElement('div');
  section.className = 'side-section';
  section.innerHTML = '<div class="optlabel">Show the keys I press</div><div class="opts"><button data-v="on">On</button><button data-v="off">Off</button></div>';
  const paint = () => section.querySelectorAll('button').forEach((b) => b.classList.toggle('sel', (b.dataset.v === 'on') === on));
  section.querySelectorAll('button').forEach((b) => {
    b.onclick = () => { on = b.dataset.v === 'on'; try { localStorage.setItem(STORE, on ? 'on' : 'off'); } catch { /* not saved */ } paint(); };
  });
  paint();
  document.getElementById('sidebar-body')?.prepend(section);

  const players = Object.entries(match.players).map(([n, robot]) => {
    const line = document.createElement('div');
    line.className = `kline ${robot.squad}`;
    box.appendChild(line);
    return { n: Number(n), line, chips: new Map() };
  });

  function tick(now) {
    box.hidden = !on;
    for (const p of players) {
      for (const base of [...PLAYER_ACTIONS, ...(p.n === 1 ? ['switchCamera'] : [])]) {
        const action = base === 'switchCamera' ? base : actionFor(p.n, base);
        let chip = p.chips.get(base);
        if (input.down(action)) {
          if (!chip) {
            chip = document.createElement('div');
            chip.className = 'kchip';
            chip.innerHTML = '<b></b><span></span>';
            p.line.appendChild(chip);
            p.chips.set(base, chip);
          }
          // window.hdPadGlyph is set by the controller code (if present) to draw the controller button instead
          const glyph = window.hdPadGlyph?.(base);
          if (glyph) chip.firstChild.innerHTML = glyph; else chip.firstChild.textContent = keyName(keys[action]);
          chip.lastChild.textContent = KEY_LABELS[base];
          chip.style.opacity = 1;
          chip.seen = now;
        } else if (chip) {
          if (now - chip.seen > LINGER) { chip.remove(); p.chips.delete(base); }
          else chip.style.opacity = 0.45;
        }
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
