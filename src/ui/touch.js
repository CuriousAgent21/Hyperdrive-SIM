// src/ui/touch.js
// On-screen controls for phones and iPads. They do exactly what the keyboard keys do: each button calls
// input.press(action) / input.release(action), so nothing else in the game needs to know about touch.
// Only Player 1 is controlled by touch (the actions are Player 1's: forward, armUp, clawToggle, ...).

const $ = (id) => document.getElementById(id);

// Show the buttons on touch screens, or when the address has ?touch (handy for testing on a laptop).
export function wantsTouch() {
  return location.search.includes('touch') || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
}

// Buttons: label, action, where it sits, and whether it is HELD (arm) or a single TAP.
// Positions are CSS: right/bottom/left/top in pixels.
const BUTTONS = [
  // arm and claw, bottom right
  { label: 'ARM\n▲', action: 'armUp',      hold: true, css: 'right:112px; bottom:128px' },
  { label: 'ARM\n▼', action: 'armDown',    hold: true, css: 'right:112px; bottom:24px' },
  { label: 'CLAW',   action: 'clawToggle', cls: 'big', css: 'right:24px; bottom:62px' },
  { label: 'CARGO',  action: 'cargo',      css: 'right:196px; bottom:24px' },
  // Human Player and STARBURST, right edge
  { label: 'CORE',      action: 'hpCore',    cls: 'pill', css: 'right:16px; top:70px' },
  { label: 'PAYLOAD',   action: 'hpPayload', cls: 'pill', css: 'right:16px; top:118px' },
  { label: 'STAR\nBURST', action: 'starburst', cls: 'pill star', css: 'right:16px; top:166px' },
  // speed and camera, left above the stick
  { label: 'SPEED\n-', action: 'speedDown',    cls: 'pill', css: 'left:24px; bottom:196px' },
  { label: 'SPEED\n+', action: 'speedUp',      cls: 'pill', css: 'left:104px; bottom:196px' },
  { label: 'CAM',      action: 'switchCamera', cls: 'pill', css: 'left:184px; bottom:196px' },
];

export class TouchControls {
  constructor(input) {
    this.input = input;
    this.root = $('touch');
    this.root.innerHTML = '';
    for (const b of BUTTONS) this.#button(b);
    this.#stick();
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  show(visible) { if (this.root.hidden === visible) this.root.hidden = !visible; if (!visible) this.#releaseAll(); }

  #releaseAll() { for (const b of this.buttons || []) { if (b.down) { this.input.release(b.action); b.down = false; b.el.classList.remove('on'); } } }

  #button(def) {
    const el = document.createElement('div');
    el.className = `tb ${def.cls || ''}`;
    el.style.cssText = def.css;
    el.innerHTML = def.label.replace('\n', '<br>');
    const state = { el, action: def.action, down: false };
    (this.buttons ||= []).push(state);
    const on = (e) => {
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      if (state.down) return;
      state.down = true; el.classList.add('on');
      this.input.press(def.action);
      if (!def.hold) setTimeout(() => { this.input.release(def.action); }, 60);   // a tap: let go straight away
    };
    const off = (e) => {
      e.preventDefault();
      if (!state.down) return;
      state.down = false; el.classList.remove('on');
      if (def.hold) this.input.release(def.action);
    };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('lostpointercapture', off);
    this.root.appendChild(el);
  }

  // A round stick: push it up = forward, down = back, left/right = turn. Pushing diagonally does both.
  #stick() {
    const base = document.createElement('div');
    base.className = 'stick';
    const knob = document.createElement('div');
    knob.className = 'knob';
    base.appendChild(knob);
    this.root.appendChild(base);
    const dirs = { forward: false, back: false, turnLeft: false, turnRight: false };
    const set = (name, v) => { if (dirs[name] === v) return; dirs[name] = v; if (v) this.input.press(name); else this.input.release(name); };
    let id = null;
    const move = (e) => {
      const r = base.getBoundingClientRect();
      const R = r.width / 2;
      let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
      const len = Math.hypot(dx, dy);
      if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const T = 0.3 * R;                                  // small dead zone in the middle
      set('forward', dy < -T); set('back', dy > T);
      set('turnLeft', dx < -T); set('turnRight', dx > T);
    };
    const end = () => {
      id = null; knob.style.transform = '';
      for (const k of Object.keys(dirs)) set(k, false);
    };
    base.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; base.setPointerCapture(id); move(e); });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === id) { e.preventDefault(); move(e); } });
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
    base.addEventListener('lostpointercapture', end);
  }
}
