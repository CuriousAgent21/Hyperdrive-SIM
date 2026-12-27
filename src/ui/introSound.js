// src/ui/introSound.js
// The intro sounds are made in code (Web Audio), so there are no sound files.
import { INTRO } from '../../config/intro.js';

export function createIntroSound() {
  let muted = false;
  try { muted = !!JSON.parse(localStorage.getItem('hyperdrive.music.v1') || '{}').muted; } catch { /* storage blocked */ }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (muted || !AC) return { rev() {}, glitch() {}, ding() {}, stop() {} };

  const ctx = new AC();               // made inside the first tap, so the browser allows sound
  ctx.resume().catch(() => {});
  const out = ctx.createGain();
  out.gain.value = INTRO.sfxVolume;
  out.connect(ctx.destination);

  // One note: it starts at `at` seconds from now, slides through `freqs`, and fades away.
  const tone = (type, freqs, at, length, volume, target = out) => {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqs[0], t);
    freqs.slice(1).forEach((f, i) => osc.frequency.exponentialRampToValueAtTime(f, t + length * (i + 1) / (freqs.length - 1)));
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(target);
    osc.start(t); osc.stop(t + length + 0.05);
  };

  return {
    // Engine rev: two blips and a long climb. A low-pass filter takes the harsh edge off.
    rev() {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 900;
      filter.connect(out);
      for (const [at, length, freqs] of [[0, 0.28, [55, 140, 70]], [0.3, 0.8, [65, 90, 230, 110]]]) {
        tone('sawtooth', freqs, at, length, 0.5, filter);
        tone('square', freqs.map((f) => f * 0.5), at, length, 0.3, filter);
      }
    },
    // Broken-computer beeps while the letters glitch
    glitch(length) {
      for (let at = 0; at < length; at += 0.07) {
        const f = 120 + Math.random() * 1800;
        tone('square', [f, f * (Math.random() < 0.5 ? 0.5 : 1.5)], at, 0.05, 0.07);
      }
    },
    // Short intro: a deep thump, then a bright ding that rings out
    ding() {
      tone('sine', [110, 42], 0, 0.5, 0.9);
      tone('sine', [880, 880], 0.14, 1.3, 0.35);
      tone('sine', [1318.5, 1318.5], 0.14, 1.1, 0.2);
      tone('triangle', [2637, 2637], 0.14, 0.5, 0.07);
    },
    stop() { ctx.close().catch(() => {}); },
  };
}
