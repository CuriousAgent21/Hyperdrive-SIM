// src/game/input.js
// Keeps track of which actions are held, and calls functions when a key is pressed once.

export class Input {
  constructor(keymap, target = window) {
    this.setKeymap(keymap);
    this.held = new Set();
    this.enabled = true;            // false on the menus and after the match: keys do nothing
    this.capture = null;            // set to a function while the Button Mapping page waits for a key
    this.onPress = new Map(); // action -> function

    target.addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); if (!e.repeat) this.capture(e.code); return; }
      if (!this.enabled) return;
      const action = this.codeToAction.get(e.code);
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      this.held.add(action);
      const fn = this.onPress.get(action);
      if (fn) fn();
    });
    target.addEventListener('keyup', (e) => {
      const action = this.codeToAction.get(e.code);
      if (action) this.held.delete(action);
    });
    target.addEventListener('blur', () => this.held.clear());
  }

  setKeymap(keymap) {
    this.codeToAction = new Map(Object.entries(keymap).map(([action, code]) => [code, action]));
    if (this.held) this.held.clear();
  }
  down(action) { return this.enabled && this.held.has(action); }
  whenPressed(action, fn) { this.onPress.set(action, fn); }
}
