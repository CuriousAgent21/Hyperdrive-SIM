// src/ui/sound.js
// All sounds and music are MADE IN CODE with the browser's Web Audio API: no audio files, so nothing to download or license.
// It only WATCHES the game (score, timer, keys, screens). It does not change any game rule.
import './sound.css';
import { actionFor } from '../../config/controls.js';

const STORE = 'hyperdrive.sound.v1';
const vol = { music: 0.35, crowd: 0.5, effects: 0.7, mute: false };
try { Object.assign(vol, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* defaults */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(vol)); } catch { /* not saved */ } };

let ctx = null, bus = {}, noiseBuf = null;

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const master = ctx.createGain(); master.connect(ctx.destination);
  bus = { master };
  for (const k of ['music', 'crowd', 'effects']) { bus[k] = ctx.createGain(); bus[k].connect(master); }
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  apply();
  return ctx;
}
function apply() {
  if (!ctx) return;
  bus.master.gain.value = vol.mute ? 0 : 1;
  for (const k of ['music', 'crowd', 'effects']) bus[k].gain.value = vol[k];
}

// ---------- two building blocks: a tone and a burst of filtered noise ----------
function tone(freq, { at = 0, dur = 0.15, type = 'square', gain = 0.15, to = null, out = 'effects' } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus[out]); o.start(t); o.stop(t + dur + 0.02);
}
function noise({ at = 0, dur = 0.3, gain = 0.2, freq = 1000, to = null, q = 0.8, out = 'effects', attack = 0.02 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus[out]); s.start(t); s.stop(t + dur + 0.05);
}

// ---------- the game's sounds ----------
export const sfx = {
  click: () => tone(660, { dur: 0.06, gain: 0.09, to: 990 }),
  hover: () => tone(440, { dur: 0.03, gain: 0.03 }),
  claw: () => { tone(220, { dur: 0.09, gain: 0.1, to: 130 }); noise({ dur: 0.07, freq: 3000, gain: 0.08 }); },
  go: () => [392, 523, 784].forEach((f, i) => tone(f, { at: i * 0.11, dur: 0.18 })),
  beep: (hi) => tone(hi ? 1175 : 880, { dur: 0.12, gain: 0.14 }),
  score: () => [784, 988, 1319].forEach((f, i) => tone(f, { at: i * 0.07, dur: 0.14, gain: 0.12 })),
  starburst: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, { at: i * 0.08, dur: 0.3, type: 'sawtooth', gain: 0.09 })); noise({ dur: 1.2, freq: 500, to: 6000, gain: 0.12 }); },
  levelUp: () => [440, 554, 659, 880].forEach((f, i) => tone(f, { at: i * 0.12, dur: 0.22 })),
  win: () => [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, i) => tone(f, { at: i * 0.13, dur: 0.22, gain: 0.13 })),
  whoosh: () => noise({ dur: 1.4, freq: 200, to: 2500, gain: 0.18, attack: 0.5 }),
  sweep: () => { noise({ dur: 0.7, freq: 4000, to: 400, gain: 0.2 }); tone(110, { at: 0.6, dur: 0.6, type: 'sawtooth', gain: 0.14, to: 55 }); },
  static: () => noise({ dur: 0.5, freq: 3500, q: 0.2, gain: 0.08 }),
  cheer: (big = false) => {                       // a crowd: a swell of noise plus a few "whoo" voices and claps
    const len = big ? 3 : 1.6;
    noise({ dur: len, freq: 900, to: 1400, q: 0.6, gain: big ? 0.45 : 0.3, out: 'crowd', attack: 0.25 });
    for (let i = 0; i < (big ? 14 : 6); i++) { const f = 500 + Math.random() * 500; tone(f, { at: Math.random() * len * 0.6, dur: 0.35, type: 'triangle', gain: 0.03, to: f * 1.35, out: 'crowd' }); }
    for (let i = 0; i < (big ? 40 : 16); i++) noise({ at: Math.random() * len * 0.8, dur: 0.03, freq: 2000 + Math.random() * 1500, gain: 0.12, out: 'crowd', attack: 0.003 });
  },
};

// ---------- music: a short original chiptune loop. Calm on the menu, a bit faster with drums in a match ----------
const hz = (semi) => 220 * 2 ** (semi / 12);
const CHORDS = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];         // A minor, F, C, G
const TUNE = [12, null, 15, null, 19, 17, 15, null, 12, null, 8, null, 12, 15, 12, null,
  19, null, 22, null, 19, 15, 19, null, 17, null, 14, null, 10, 14, 17, null];
let step = 0, nextAt = 0, mode = 'menu';
function scheduleMusic() {
  if (!ctx || ctx.state !== 'running') return;
  const beat = 60 / (mode === 'match' ? 116 : 92) / 2;                   // eighth notes
  if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.05;
  while (nextAt < ctx.currentTime + 0.25) {
    const at = nextAt - ctx.currentTime;
    const chord = CHORDS[Math.floor(step / 8) % 4];
    if (step % 4 === 0) tone(hz(chord[0] - 12), { at, dur: beat * 3, type: 'triangle', gain: 0.22, out: 'music' });      // bass
    tone(hz(chord[step % 3] + 12), { at, dur: beat * 0.7, type: 'square', gain: 0.025, out: 'music' });                  // arpeggio
    const n = TUNE[step % TUNE.length];
    if (n !== null && Math.floor(step / 32) % 2 === 1) tone(hz(n), { at, dur: beat * 1.6, type: 'square', gain: 0.05, out: 'music' });
    if (mode === 'match') {
      noise({ at, dur: 0.03, freq: 8000, gain: step % 2 ? 0.05 : 0.025, out: 'music', attack: 0.002 });                  // hi-hat
      if (step % 4 === 0) tone(130, { at, dur: 0.12, type: 'sine', gain: 0.25, to: 45, out: 'music' });                   // kick
    }
    nextAt += beat; step++;
  }
}

// ---------- the sound controls (in the More sidebar if it exists, else a small button) ----------
function buildControls() {
  const box = document.createElement('div');
  box.id = 'sound-box';
  box.innerHTML = '<div class="optlabel">Sound</div><div class="opts"><button data-m="0">Sound on</button><button data-m="1">Muted</button></div>'
    + ['music', 'crowd', 'effects'].map((k) => `<label>${k[0].toUpperCase() + k.slice(1)}<input type="range" min="0" max="1" step="0.05" data-k="${k}"></label>`).join('');
  const paint = () => box.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('sel', (b.dataset.m === '1') === vol.mute));
  box.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { vol.mute = b.dataset.m === '1'; ensure(); apply(); save(); paint(); }; });
  box.querySelectorAll('input').forEach((r) => { r.value = vol[r.dataset.k]; r.oninput = () => { vol[r.dataset.k] = Number(r.value); ensure(); apply(); save(); }; });
  paint();

  const side = document.getElementById('sidebar-body');
  if (side) { box.className = 'side-section'; side.prepend(box); return; }
  const btn = Object.assign(document.createElement('button'), { id: 'sound-float-btn', className: 'btn small', textContent: '\u266a Sound' });
  const pop = Object.assign(document.createElement('div'), { id: 'sound-float', hidden: true });
  pop.appendChild(box);
  document.body.append(btn, pop);
  btn.onclick = () => { pop.hidden = !pop.hidden; btn.blur(); };
  const home = document.getElementById('home');
  const sync = () => { btn.hidden = home.hidden; if (home.hidden) pop.hidden = true; };
  new MutationObserver(sync).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  sync();
}

// ---------- "Tap to start", then the intro with sound ----------
export function tapToStart(then) {
  const b = Object.assign(document.createElement('button'), { id: 'tapstart' });
  b.innerHTML = '<b>TAP TO START</b><span>sound on</span>';
  document.body.appendChild(b);
  const go = (e) => {
    e.preventDefault();
    window.removeEventListener('keydown', go);
    ensure(); sfx.click();
    b.remove(); then();
  };
  b.addEventListener('click', go);
  window.addEventListener('keydown', go);
}

// ---------- watch the game ----------
export function startSound({ input, match }) {
  setTimeout(buildControls, 0);                     // after the sidebar (if any) has been built
  const unlock = () => ensure();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  document.addEventListener('pointerdown', (e) => { if (e.target.closest('button, .tb')) { ensure(); sfx.click(); } });
  document.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && e.target.closest('button') && !e.target.closest('button').contains(e.relatedTarget)) sfx.hover(); });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else ctx.resume(); });

  // the intro's moments
  const watch = (id, attr, fn) => { const n = document.getElementById(id); if (n) new MutationObserver(() => fn(n)).observe(n, { attributes: true, attributeFilter: [attr] }); };
  watch('intro', 'hidden', (n) => { if (!n.hidden) sfx.whoosh(); });
  watch('intro-title', 'class', (n) => { if (n.classList.contains('sweep') && !n.classList.contains('gone')) sfx.sweep(); if (n.classList.contains('gone') && !n.dataset.zz) { n.dataset.zz = '1'; sfx.static(); } });

  // motor and arm hum: two quiet oscillators that are turned up while you move
  let motor = null;
  const hum = () => {
    if (motor || !ctx) return motor;
    const make = (type, f) => { const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter(); o.type = type; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 900; g.gain.value = 0; o.connect(lp).connect(g).connect(bus.effects); o.start(); return { o, g }; };
    const crowdSrc = ctx.createBufferSource(); crowdSrc.buffer = noiseBuf; crowdSrc.loop = true;
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 500; cf.Q.value = 0.7;
    const cg = ctx.createGain(); cg.gain.value = 0; crowdSrc.connect(cf).connect(cg).connect(bus.crowd); crowdSrc.start();
    motor = { drive: make('sawtooth', 60), arm: make('square', 180), murmur: cg };
    return motor;
  };

  const last = { cores: { red: 0, blue: 0 }, sb: { red: false, blue: false }, started: false, ended: false, levelUp: false, sec: null, claw: {} };
  function tick() {
    const playing = input.enabled && !match.ended;
    mode = playing ? 'match' : 'menu';
    const m = hum();
    if (m) {
      let speed = 0, armOn = false;
      for (const [n, r] of Object.entries(match.players)) {
        const v = r.body.linvel(), w = r.body.angvel();
        speed = Math.max(speed, Math.hypot(v.x, v.z) + Math.abs(w.y) * 0.15);
        if (playing && (input.down(actionFor(Number(n), 'armUp')) || input.down(actionFor(Number(n), 'armDown')))) armOn = true;
        const c = playing && input.down(actionFor(Number(n), 'clawToggle'));
        if (c && !last.claw[n]) sfx.claw();
        last.claw[n] = c;
      }
      const t = ctx.currentTime;
      m.drive.g.gain.setTargetAtTime(playing && speed > 0.04 ? 0.035 : 0, t, 0.08);
      m.drive.o.frequency.setTargetAtTime(55 + speed * 90, t, 0.08);
      m.arm.g.gain.setTargetAtTime(armOn ? 0.018 : 0, t, 0.04);
      m.murmur.gain.setTargetAtTime(playing && !match.tutorial ? 0.05 + Math.random() * 0.02 : 0, t, 0.5);
    }
    if (!match.tutorial) {
      if (match.started && !last.started) { last.started = true; sfx.go(); sfx.cheer(); }
      for (const sq of ['red', 'blue']) {
        const c = match.score[sq].coresScored;
        if (c > last.cores[sq] && match.started) { sfx.score(); sfx.cheer(); }
        last.cores[sq] = c;
        if (match.starburst[sq].active && !last.sb[sq]) { last.sb[sq] = true; sfx.starburst(); sfx.cheer(true); }
      }
      const tm = match.timer;
      if (tm.levelUp && !last.levelUp) { last.levelUp = true; sfx.levelUp(); }
      const sec = Math.ceil(tm.remaining);
      if (playing && tm.state === 'running' && sec <= 10 && sec > 0 && sec !== last.sec) sfx.beep(sec <= 3);
      last.sec = sec;
      if (match.ended && !last.ended) { last.ended = true; sfx.win(); sfx.cheer(true); }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  setInterval(scheduleMusic, 100);
}
