// src/ui/gamepad.js
// Controller support through the browser's standard Gamepad API. A controller does what the keys do:
// it calls input.press(action) / input.release(action), so the game itself does not change.
// Controller 1 drives Player 1, controller 2 drives Player 2.
import './gamepad.css';
import { KEY_LABELS, actionFor } from '../../config/controls.js';

const STORE = 'hyperdrive.pad.v1';
// Button numbers of the "standard" layout: 0 bottom face, 1 right face, 2 left face, 3 top face, 4/5 bumpers, 6/7 triggers,
// 8 select, 9 start, 10/11 stick clicks, 12-15 d-pad. The left stick always drives.
const DEFAULTS = { armUp: 7, armDown: 6, clawToggle: 0, cargo: 1, hpCore: 2, hpPayload: 3, starburst: 12, switchCamera: 8 };
let map = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
  for (const a of Object.keys(DEFAULTS)) if (a in saved) map[a] = saved[a];     // old saved speed buttons are dropped
} catch { /* defaults */ }

// Two players, one pair of Joy-Cons. Chrome joins the left and right Joy-Con into ONE controller,
// so we cut it in half again: left half = Player 1, right half = Player 2, each held upright.
//   skip = Skip / Next in the tutorial (the same button does camera or menu in a match)
const HALVES = [
  { axes: [0, 1], skip: 8, other: 'switchCamera', stickName: 'L',
    map: { armUp: 6, armDown: 4, clawToggle: 13, cargo: 14, starburst: 12, hpCore: 15, hpPayload: 10, switchCamera: 8 } },
  { axes: [2, 3], skip: 9, other: 'menu', stickName: 'R',
    map: { armUp: 7, armDown: 5, clawToggle: 0, cargo: 1, starburst: 3, hpCore: 2, hpPayload: 11 } },
];
const SPLIT = 'hyperdrive.padsplit.v1';
let splitMode = 'auto';                        // 'auto' (a Joy-Con pair), 'on' (any controller) or 'off'
try { splitMode = localStorage.getItem(SPLIT) || 'auto'; } catch { /* default */ }
let splitting = false;                         // true while two players share one controller
const isPair = (g) => /joy-?con/i.test(g.id) && !/200[67]\)/.test(g.id) && g.axes.length >= 4;   // 2006/2007 = a single Joy-Con

const pads = () => Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean);

export function padBrand(id = '') {
  if (/045e|xbox|xinput/i.test(id)) return 'xbox';      // first: its name also says "Wireless Controller"
  if (/054c|dualsense|dualshock|playstation|wireless controller/i.test(id)) return 'ps';
  if (/057e|nintendo|switch|joy-?con|pro controller/i.test(id)) return 'switch';
  return 'xbox';
}
const FACE = { xbox: ['A', 'B', 'X', 'Y'], ps: ['\u2715', '\u25CB', '\u25A1', '\u25B3'], switch: ['B', 'A', 'Y', 'X'] };
const OTHER = {
  xbox: { 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'View', 9: 'Menu' },
  ps: { 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', 8: 'Create', 9: 'Options' },
  switch: { 4: 'L', 5: 'R', 6: 'ZL', 7: 'ZR', 8: '\u2212', 9: '+' },
};
const COMMON = { 10: 'L3', 11: 'R3', 12: 'D\u25B2', 13: 'D\u25BC', 14: 'D\u25C0', 15: 'D\u25B6' };

export function buttonPicture(i, brand) {
  if (i < 4) return `<i class="pad ${brand}-${i}">${FACE[brand][i]}</i>`;
  return `<i class="pad sq">${OTHER[brand][i] ?? COMMON[i] ?? i}</i>`;
}
const STICK = { forward: '\u2191', back: '\u2193', turnLeft: '\u2190', turnRight: '\u2192' };

// The names on the on-screen buttons of a phone or tablet (see touch.js)
const TOUCH = { forward: 'STICK \u2191', back: 'STICK \u2193', turnLeft: 'STICK \u2190', turnRight: 'STICK \u2192', armUp: 'ARM \u25B2', armDown: 'ARM \u25BC',
  clawToggle: 'CLAW', cargo: 'CARGO', hpCore: 'CORE', hpPayload: 'PAYLOAD', starburst: 'STAR BURST', speedDown: 'SPEED \u2212', speedUp: 'SPEED +', switchCamera: 'CAM' };

// What each player is using right now: 'keys', 'touch', 'ps', 'switch' or 'xbox'. It changes as soon as they use something else.
const touchScreen = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const device = { 1: touchScreen ? 'touch' : 'keys', 2: 'keys' };
let brand = 'xbox';                       // the last controller used (for the settings list)

export function glyphFor(action, n = 1) {
  const d = device[n];
  if (d === 'keys') return null;           // keyboard: the game already shows key names
  if (d === 'touch') return TOUCH[action] ? `<i class="pad sq">${TOUCH[action]}</i>` : null;
  const half = splitting ? HALVES[n - 1] : null;
  if (STICK[action]) return `<i class="pad stick">${half ? half.stickName : 'L'}</i>${STICK[action]}`;
  const i = (half ? half.map : map)[action];
  return i == null ? null : buttonPicture(i, d);
}

// Words in the tutorial that only make sense for a keyboard
function adapt(text, d) {
  if (d === 'keys') return text;
  const stick = d === 'touch' ? 'Drag the on-screen stick' : 'Push the left stick';
  return text.replace('Hold a key and', `${stick} and`).replace(/\b([Oo])ne key\b/g, '$1ne button').replace(/claw key/g, 'claw button');
}

export function startGamepad({ input, match }) {
  window.hdPadGlyph = (action, n = 1) => glyphFor(action, n);   // used by the key display and the tutorial
  const two = () => !!match.players[2];
  const keyboardOrTouch = (d) => { device[1] = d === 'keys' || !two() ? d : device[1]; if (two() && !pads()[0]) device[1] = d; if (two() && !pads()[1]) device[2] = d; };
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') keyboardOrTouch('touch'); }, true);
  const toast = Object.assign(document.createElement('div'), { id: 'pad-toast', hidden: true });
  document.body.appendChild(toast);
  const say = (t) => { toast.textContent = t; toast.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => { toast.hidden = true; }, 3000); };
  const NAMES = { ps: 'PlayStation', switch: 'Nintendo Switch', xbox: 'Xbox-style' };
  window.addEventListener('gamepadconnected', (e) => {
    brand = padBrand(e.gamepad.id);
    const k = pads().findIndex((g) => g.index === e.gamepad.index);
    if (k === 0 || k === 1) device[k + 1] = brand;
    say(e.gamepad.mapping === 'standard' ? `${NAMES[brand]} controller connected` : 'This controller has an unusual button layout. Try Chrome, or both Joy-Cons together.');
    draw();
  });
  window.addEventListener('gamepaddisconnected', () => {
    for (const n of [1, 2]) if (!pads()[n - 1] && !['keys', 'touch'].includes(device[n])) device[n] = 'keys';
    say('Controller disconnected');
  });
  window.addEventListener('keydown', () => keyboardOrTouch('keys'));

  // ---------- settings: see and change the controller buttons ----------
  const box = Object.assign(document.createElement('div'), { id: 'pad-box' });
  let waiting = null;
  function draw() {
    box.innerHTML = '<div class="optlabel">Controller buttons</div><div class="prow"><span>Drive and turn</span><i class="pad stick">L</i></div>'
      + Object.keys(DEFAULTS).map((a) => `<div class="prow"><span>${KEY_LABELS[a]}</span><button class="btn small" data-a="${a}">${waiting === a ? 'press a button...' : buttonPicture(map[a], brand)}</button></div>`).join('')
      + '<button class="btn small" data-a="reset">Reset controller buttons</button>'
      + `<div class="prow"><span>2 players share one controller</span><button class="btn small" data-a="split">${{ auto: 'Auto (Joy-Cons)', on: 'On', off: 'Off' }[splitMode]}</button></div>`;
    box.querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.a === 'split') {
          splitMode = { auto: 'on', on: 'off', off: 'auto' }[splitMode];
          try { localStorage.setItem(SPLIT, splitMode); } catch { /* not saved */ }
        } else if (b.dataset.a === 'reset') { map = { ...DEFAULTS }; try { localStorage.removeItem(STORE); } catch { /* ignore */ } waiting = null; }
        else { waiting = b.dataset.a; if (!pads().length) { say('Connect a controller and press any button on it first'); waiting = null; } }
        draw();
      };
    });
  }
  draw();
  setTimeout(() => {                               // into the More sidebar if it exists, else at the end of the More menu
    const side = document.getElementById('sidebar-body');
    if (side) { box.className = 'side-section'; side.appendChild(box); } else document.getElementById('more-menu').appendChild(box);
  }, 0);

  // ---------- reading the controller every frame ----------
  const held = new Set();                          // actions the CONTROLLER is holding (so it never releases your keyboard keys)
  const prev = [];                                 // last button states per pad
  const set = (action, on) => {
    if (on && !held.has(action)) { if (!input.enabled) return; held.add(action); input.press(action); }
    else if (!on && held.has(action)) { held.delete(action); input.release(action); }
  };

  // In the menus: d-pad or stick moves a highlight over the visible buttons, the bottom button presses it.
  let focus = null, navWait = 0;
  const visibleButtons = () => {
    const intro = document.querySelector('#intro:not([hidden]) button');   // Touch to play, then skip
    if (intro) return [intro];
    const side = document.body.classList.contains('side-open') ? document.getElementById('sidebar') : null;
    const pop = document.querySelector('.social-pop:not([hidden])');   // a Share or Feedback pop-up is on top
    const scope = document.getElementById('tapstart') || pop || side || document.querySelector('.screen:not([hidden])') || document.getElementById('tutorial');
    if (!scope) return [];
    if (scope.id === 'tapstart') return [scope];
    const extra = !side && scope.id === 'home' ? [document.getElementById('more-btn'), ...document.querySelectorAll('#social button, #account-btn, #board-btn')] : [];
    return [...new Set([...scope.querySelectorAll("button"), ...extra])].filter((b) => b && !b.disabled && b.getClientRects().length && !b.closest('[hidden]'));
  };
  const highlight = (b) => { focus?.classList.remove('pad-focus'); focus = b; if (b) { b.classList.add('pad-focus'); b.scrollIntoView({ block: 'nearest' }); } };

  let last = performance.now();
  // one player's buttons in a match. `buttons` says which button does what for this player.
  function play(n, b, was, ax, ay, buttons, skip, other) {
    const edge = (i) => b[i] && !was[i];
    input.sticks[n] = { x: ax, y: ay };           // how far the stick is pushed sets the speed
    set(actionFor(n, 'forward'), ay < -0.35); set(actionFor(n, 'back'), ay > 0.35);
    set(actionFor(n, 'turnLeft'), ax < -0.35); set(actionFor(n, 'turnRight'), ax > 0.35);
    const tutorial = document.getElementById('tutorial').hidden === false;
    for (const [a, i] of Object.entries(buttons)) {
      if (i === skip && tutorial) continue;
      if (a === 'switchCamera') { if (n === 1) set(a, !!b[i]); }
      else set(actionFor(n, a), !!b[i]);
    }
    if (other === 'menu' && !tutorial && edge(skip)) document.getElementById('menu-btn')?.click();
    if (tutorial && edge(skip)) {                  // Skip / Next (or Skip demo)
      const demo = document.querySelector(`.mentor-frame.solo:not([hidden]) button, .mentor-frame.p${n}-half:not([hidden]) button`);
      (demo || document.querySelector('.strategy [data-s="done"]') || document.querySelector(`#tutorial button[data-p="${n}"]`))?.click();
    }
  }

  function tick(now) {
    const dt = (now - last) / 1000; last = now; navWait -= dt;
    const list = pads();
    input.sticks = {};                             // filled again below for whoever is playing
    splitting = !!(two() && list.length === 1 && list[0].mapping === 'standard' && (splitMode === 'on' || (splitMode === 'auto' && isPair(list[0]))));
    list.slice(0, 2).forEach((g, k) => {
      const b = g.buttons.map((x) => x.pressed || x.value > 0.4);
      const was = prev[k] || [];
      const edge = (i) => b[i] && !was[i];
      const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
      if (b.some(Boolean) || g.axes.some((v) => Math.abs(v) > 0.5)) {
        const br = padBrand(g.id);
        device[k + 1] = br; if (splitting) device[2] = br;
        if (br !== brand) { brand = br; draw(); }
      }
      prev[k] = b;

      if (waiting) {
        const i = b.findIndex((v, idx) => v && !was[idx] && idx !== 9);
        if (i >= 0) {
          const other = Object.keys(map).find((a) => a !== waiting && map[a] === i);
          if (other) map[other] = map[waiting];            // two actions swap, like the keyboard page
          map[waiting] = i; waiting = null;
          try { localStorage.setItem(STORE, JSON.stringify(map)); } catch { /* not saved */ }
          draw();
        }
        return;
      }
      const n = k + 1;
      const playing = input.enabled && !match.ended && match.players[n];
      if (playing) {
        highlight(null);
        if (splitting) {
          HALVES.forEach((h, i) => play(i + 1, b, was, g.axes[h.axes[0]] || 0, g.axes[h.axes[1]] || 0, h.map, h.skip, h.other));
        } else {
          play(n, b, was, ax, ay, map, 13, null);    // d-pad down = Skip / Next
          if (edge(9)) document.getElementById('menu-btn')?.click();
        }
      } else if (k === 0) {
        for (const a of [...held]) set(a, false);
        const items = visibleButtons();
        const dir = (b[13] || b[15] || ay > 0.5 || ax > 0.5) ? 1 : (b[12] || b[14] || ay < -0.5 || ax < -0.5) ? -1 : 0;
        if (dir && navWait <= 0 && items.length) {
          const at = items.indexOf(focus);
          highlight(items[at < 0 ? 0 : (at + dir + items.length) % items.length]);
          navWait = 0.22;
        }
        if (!dir) navWait = 0;
        const nintendo = padBrand(g.id) === 'switch';          // Nintendo: A (right) confirms, B (bottom) goes back
        if (edge(nintendo ? 1 : 0)) { const t = focus && items.includes(focus) ? focus : items[0]; highlight(t); t?.click(); }
        if (edge(nintendo ? 0 : 1)) (document.querySelector('.social-pop:not([hidden]) [data-close]') || document.getElementById('side-close'))?.click();
      }
    });
    skipSpeedLesson();
    paintLabels();   // tutorial cards and the Keys list follow whatever you are using
    requestAnimationFrame(tick);
  }
  // Controllers have no speed buttons, so a controller player moves straight past the Speed lesson
  function skipSpeedLesson() {
    for (const card of document.querySelectorAll('#tutorial .tcard')) {
      const n = card.classList.contains('p2') ? 2 : 1;
      if (['keys', 'touch'].includes(device[n]) || !/^Speed\b/.test(card.querySelector('.ttitle')?.textContent.trim() || '')) continue;
      document.querySelector(`#tutorial button[data-p="${n}"]`)?.click();
    }
  }
  const actionOf = Object.fromEntries(Object.entries(KEY_LABELS).map(([a, l]) => [l, a]));
  // Swap the inside of an element for another version, remembering the keyboard one so it can come back
  const swap = (el, html) => {
    if (el.dataset.keys === undefined) { if (html == null) return; el.dataset.keys = el.innerHTML; }
    const want = html ?? el.dataset.keys;
    if (el.dataset.shown !== want) { el.dataset.shown = want; el.innerHTML = want; }
  };
  function paintLabels() {
    for (const row of document.querySelectorAll('.tkey, .key-row')) {
      const k = row.querySelector('kbd'), s = row.querySelector('span');
      const a = s && actionOf[(s.firstChild?.textContent || '').trim()];
      const n = row.closest('.tcard.p2') ? 2 : 1;
      if (k && a) swap(k, glyphFor(a, n));
    }
    for (const t of document.querySelectorAll('.tcard .ttext, .mentor-say')) {
      const n = t.closest('.tcard.p2, .mentor-frame.p2-half') ? 2 : 1;
      if (!t.textContent) continue;
      if (t.textContent !== t.dataset.said) t.dataset.words = t.textContent;   // new words (the mentor reuses one box)
      const from = t.dataset.words;
      let to = adapt(from, device[n]);
      const g = device[n] !== 'keys' && glyphFor('hpCore', n);
      if (g) to = to.replace(/Use .+? to get a fresh CORE/, `Use ${g.replace(/<[^>]+>/g, '')} to get a fresh CORE`);
      if (t.textContent !== to) t.textContent = to;
      t.dataset.said = to;
    }
  }
  requestAnimationFrame(tick);
}
