// src/ui/settings.js
// The in-game Settings panel: a few sliders for the values you change most (speed, arm, grip, bots...).
// Your choices are saved in this browser (localStorage) and applied again every time the game starts.
// Every slider changes a number in config/physics.js (PHYSICS) or config/bots.js (BOT) while the game runs.
// "All values..." opens the long lil-gui list (every number in both files, same as ?tune).

import { PHYSICS } from '../../config/physics.js';
import { BOT } from '../../config/bots.js';
import { startTuner } from './tuner.js';

const STORE = 'hyperdrive.settings.v1';
const ROOTS = { PHYSICS, BOT };

// [path, label, min, max, step, note]. note 'new' = only read when a match starts (press Play again).
export const SETTINGS = [
  ['Driving', [
    ['PHYSICS.drive.maxWheelSpeed', 'Top speed at 100% (m/s)', 0.3, 3, 0.05],
    ['PHYSICS.drive.startSpeedPercent', 'Starting speed (%)', 25, 100, 25, 'new'],
    ['PHYSICS.drive.accel', 'Speeding up (m/s per s)', 0.5, 10, 0.1],
    ['PHYSICS.drive.brake', 'Braking (m/s per s)', 1, 20, 0.5],
    ['PHYSICS.realistic.motorForce', 'Realistic: motor force (N)', 5, 100, 1],
    ['PHYSICS.realistic.wheelFriction', 'Realistic: forward grip', 0.3, 3, 0.05],
    ['PHYSICS.realistic.sideFriction', 'Realistic: sideways grip', 0.3, 3, 0.05],
  ]],
  ['Arm, claw and cargo', [
    ['PHYSICS.arm.speedDegPerSec', 'Arm speed (deg/s)', 30, 400, 5],
    ['PHYSICS.claw.speedDegPerSec', 'Claw speed (deg/s)', 60, 600, 10],
    ['PHYSICS.cargo.speedDegPerSec', 'Cargo tray speed (deg/s)', 40, 400, 5],
    ['PHYSICS.claw.grabRadius', 'Claw grab reach (m)', 0.02, 0.1, 0.005],
    ['PHYSICS.core.placeAssist', 'Snap onto pole when released (m)', 0, 0.08, 0.005],
  ]],
  ['Robot and rings', [
    ['PHYSICS.robot.mass', 'Robot mass (kg)', 2, 8, 0.1, 'new'],
    ['PHYSICS.core.friction', 'Ring friction', 0.1, 1.5, 0.05, 'new'],
    ['PHYSICS.core.linearDamping', 'Ring slowing down', 0.5, 10, 0.1, 'new'],
  ]],
  ['Bots', [
    ['BOT.speedPercent', 'Bot speed (%)', 20, 100, 5],
    ['BOT.humanSpace', 'Space bots give your robot (m)', 0.3, 1.5, 0.05],
  ]],
];

const get = (path) => { const [r, ...k] = path.split('.'); let o = ROOTS[r]; for (const p of k.slice(0, -1)) o = o[p]; return [o, k[k.length - 1]]; };
const all = () => SETTINGS.flatMap(([, rows]) => rows);
const defaults = {};            // path -> value from the config files
for (const [path] of all()) { const [o, k] = get(path); defaults[path] = o[k]; }

const read = () => { try { return JSON.parse(globalThis.localStorage.getItem(STORE)) || {}; } catch { return {}; } };
const write = (v) => { try { globalThis.localStorage.setItem(STORE, JSON.stringify(v)); } catch { /* private mode: not saved */ } };

// Call once at start, AFTER setBotLevel (so a saved bot speed wins over the level's speed).
export function applySavedSettings() {
  const saved = read();
  for (const [path] of all()) {
    const v = saved[path];
    if (typeof v === 'number' && Number.isFinite(v)) { const [o, k] = get(path); o[k] = v; }
  }
}

// Who may see the Settings button: everyone before and after a match (Home / Match over screens),
// but DURING a match only in test mode. Normal matches never show it, and an open panel is closed.
export function settingsAccess(playing, testMode) {
  const show = !playing || testMode;
  document.getElementById('settings-btn').hidden = !show;
  if (!show) document.getElementById('settings').classList.add('hidden-panel');
}

export function startSettings() {
  const $ = (id) => document.getElementById(id);
  const panel = $('settings'), body = $('settings-body');
  const saved = read();
  const inputs = [];
  body.innerHTML = '';
  for (const [group, rows] of SETTINGS) {
    const h = document.createElement('div'); h.className = 'sub'; h.textContent = group; body.appendChild(h);
    for (const [path, label, min, max, step, note] of rows) {
      const [o, k] = get(path);
      const row = document.createElement('label'); row.className = 'set-row';
      row.innerHTML = `<span>${label}${note ? ' <i title="Applies when a match starts: press Play again">*</i>' : ''}</span><input type="range"><output></output>`;
      const range = row.querySelector('input'), out = row.querySelector('output');
      range.min = min; range.max = max; range.step = step; range.value = o[k];
      const show = () => { out.textContent = Number(o[k]).toFixed(step < 0.01 ? 3 : step < 1 ? 2 : 0); row.classList.toggle('changed', o[k] !== defaults[path]); };
      range.oninput = () => { o[k] = Number(range.value); saved[path] = o[k]; write(saved); show(); };
      range.onchange = () => range.blur();   // so the arrow keys keep driving the robot, not the slider
      show(); inputs.push({ path, range, show, o, k });
      body.appendChild(row);
    }
  }
  const note = document.createElement('div'); note.className = 'sub';
  note.textContent = '* applies when a match starts (press Play again). Highlighted = different from the config file. Saved in this browser.';
  body.appendChild(note);

  $('settings-reset').onclick = () => {
    for (const s of inputs) { s.o[s.k] = defaults[s.path]; s.range.value = defaults[s.path]; s.show(); }
    for (const k of Object.keys(saved)) delete saved[k];
    write(saved);
  };
  $('settings-all').onclick = () => { startTuner(); $('settings-all').hidden = true; };
  const toggle = () => panel.classList.toggle('hidden-panel');
  $('settings-btn').onclick = (e) => { toggle(); e.currentTarget.blur(); };
  $('settings-close').onclick = () => panel.classList.add('hidden-panel');
}
