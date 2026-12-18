// src/ui/tuner.js
// A live tuning box (lil-gui): one slider for every number in config/physics.js and config/bots.js.
// Open the game with ?tune on the end of the address, e.g. http://localhost:5173/?tune
// Not every value reacts instantly: some are only read when something is created (a ring's friction when
// the ring is made, the robot's mass when the robot is made). Those need "Copy values", paste into the
// config file, then refresh the page.

import GUI from 'lil-gui';
import { PHYSICS } from '../../config/physics.js';
import { BOT } from '../../config/bots.js';

const SOURCES = [['physics.js', 'PHYSICS', PHYSICS], ['bots.js', 'BOT', BOT]];

// Give a number a sensible slider range from its own size.
function range(v) {
  if (v === 0) return [-1, 1, 0.01];
  const hi = Math.abs(v) * 3, lo = v > 0 ? 0 : -hi;
  const step = Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 10 ? 0.1 : Math.abs(v) >= 1 ? 0.01 : 0.001;
  return [lo, v > 0 ? hi : 0, step];
}

export function startTuner() {
  const gui = new GUI({ title: 'Tuning (live)' });
  const originals = [];        // [label, object, key, startValue]

  const addFolder = (parent, name, obj, path) => {
    const folder = parent.addFolder(name);
    for (const [key, val] of Object.entries(obj)) {
      if (typeof val === 'number') {
        const [min, max, step] = range(val);
        folder.add(obj, key, min, max, step);
        originals.push([`${path}.${key}`, obj, key, val]);
      } else if (typeof val === 'boolean') {
        folder.add(obj, key);
        originals.push([`${path}.${key}`, obj, key, val]);
      } else if (val && typeof val === 'object' && !Array.isArray(val)) {
        addFolder(folder, key, val, `${path}.${key}`);
      }
    }
    folder.close();
    return folder;
  };

  for (const [file, name, obj] of SOURCES) addFolder(gui, `${file}`, obj, name);

  // Copy values: only the numbers you changed, one per line, with the old value so you can find it.
  const actions = {
    copy() {
      const lines = originals
        .filter(([, o, k, start]) => o[k] !== start)
        .map(([label, o, k, start]) => `${label} = ${o[k]}   // was ${start}`);
      const text = lines.length ? lines.join('\n') : '(nothing changed yet)';
      navigator.clipboard?.writeText(text).catch(() => {});
      console.log(text);
      actions.copy.label = `Copied ${lines.length} change(s)`;
      btn.name(actions.copy.label);
      setTimeout(() => btn.name('Copy values'), 1500);
    },
    reset() { for (const [, o, k, start] of originals) o[k] = start; gui.controllersRecursive().forEach((c) => c.updateDisplay()); },
  };
  const btn = gui.add(actions, 'copy').name('Copy values');
  gui.add(actions, 'reset').name('Reset all');
  gui.domElement.style.zIndex = 30;
  return gui;
}
