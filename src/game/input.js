// src/game/input.js
// Keeps track of which actions are held, and calls functions when a key is pressed once.

export class Input {
  constructor(keymap, target = window) {
    this.setKeymap(keymap);
    this.held = new Set();
    this.sticks = {};               // controller sticks by player number: { x, y }
    this.enabled = true;            // false on the menus and after the match: keys do nothing
    this.capture = null;            // set to a function while the Button Mapping page waits for a key
    this.onPress = new Map(); // action -> function
    this.onAny = null;        // optional: called with the action name on every key press (the tutorial listens here)

    target.addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); if (!e.repeat) this.capture(e.code); return; }
      if (!this.enabled) return;
      const action = this.codeToAction.get(e.code);
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      this.press(action);
    });
    target.addEventListener('keyup', (e) => {
      const action = this.codeToAction.get(e.code);
      if (action) this.release(action);
    });
    target.addEventListener('blur', () => this.held.clear());
  }

  // The same thing a key press does. The touch buttons call these too.
  press(action) {
    if (!this.enabled || this.held.has(action)) return;
    this.held.add(action);
    const fn = this.onPress.get(action);
    if (fn) fn();
    if (this.onAny) this.onAny(action);
  }
  release(action) { this.held.delete(action); }

  setKeymap(keymap) {
    this.codeToAction = new Map(Object.entries(keymap).map(([action, code]) => [code, action]));
    if (this.held) this.held.clear();
  }
  down(action) { return this.enabled && this.held.has(action); }
  whenPressed(action, fn) { this.onPress.set(action, fn); }
}
