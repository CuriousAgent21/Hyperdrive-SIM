// src/game/keymap.js
// Your key choices: load, save, and change one key. No Three.js here, so it can be tested alone.
// If you give an action a key that another action already uses, the two actions swap keys.

import { KEYSETS } from '../../config/controls.js';

// 'one' = 1-player keys (the old save name, so your saved keys are kept), 'two' = 2-player keys
const STORES = { one: 'hyperdrive.keys.v1', two: 'hyperdrive.keys2p.v1' };

export function loadKeys(storage = globalThis.localStorage, set = 'one') {
  const KEYS = KEYSETS[set];
  const STORE = STORES[set];
  const keys = { ...KEYS };
  try {
    const saved = JSON.parse(storage.getItem(STORE) || '{}');
    for (const action of Object.keys(KEYS)) if (typeof saved[action] === 'string') keys[action] = saved[action];
  } catch { /* storage blocked or empty: use the defaults */ }
  // A saved file could contain the same key twice. Fall back to the defaults if so.
  // 1-player set: only Player 1's keys count (the Player 2 keys are not used there, so they may repeat a Player 1 key).
  const used = Object.values(set === 'one' ? p1Only(keys) : keys);
  return new Set(used).size === used.length ? keys : { ...KEYS };
}

export function saveKeys(keys, storage = globalThis.localStorage, set = 'one') {
  try { storage.setItem(STORES[set], JSON.stringify(keys)); } catch { /* ignore */ }
}

// What the Input listens to for a set: the 1-player set has no Player 2, so its hidden p2_ keys are left out.
export const listenKeys = (keys, set) => (set === 'one' ? p1Only(keys) : keys);

// A 1-player match only uses Player 1's keys (the hidden Player 2 keys must not steal a key from Player 1).
export function p1Only(keys) { return Object.fromEntries(Object.entries(keys).filter(([a]) => !a.startsWith('p2_'))); }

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
