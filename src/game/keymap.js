// src/game/keymap.js
// Your key choices: load, save, and change one key. No Three.js here, so it can be tested alone.
// If you give an action a key that another action already uses, the two actions swap keys.

import { KEYS } from '../../config/controls.js';

const STORE = 'hyperdrive.keys.v1';

export function loadKeys(storage = globalThis.localStorage) {
  const keys = { ...KEYS };
  try {
    const saved = JSON.parse(storage.getItem(STORE) || '{}');
    for (const action of Object.keys(KEYS)) if (typeof saved[action] === 'string') keys[action] = saved[action];
  } catch { /* storage blocked or empty: use the defaults */ }
  // A saved file could contain the same key twice. Fall back to the defaults if so.
  return new Set(Object.values(keys)).size === Object.keys(keys).length ? keys : { ...KEYS };
}

export function saveKeys(keys, storage = globalThis.localStorage) {
  try { storage.setItem(STORE, JSON.stringify(keys)); } catch { /* ignore */ }
}

// Returns a new map plus the action that got swapped (or null).
export function rebind(keys, action, code) {
  const next = { ...keys };
  const other = Object.keys(next).find((a) => a !== action && next[a] === code) ?? null;
  if (other) next[other] = next[action];
  next[action] = code;
  return { keys: next, swappedWith: other };
}

const NAMES = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Space: 'Space', Enter: 'Enter', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', Tab: 'Tab', Backspace: 'Backspace',
};
export function keyName(code) { return NAMES[code] ?? code.replace(/^Key|^Digit|^Numpad/, (m) => (m === 'Numpad' ? 'Num ' : '')); }
