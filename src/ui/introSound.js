// src/ui/introSound.js
// Two sounds are made in code, one sample at a time: each function in CUES returns the samples of one sound.
// The others are recordings in public/sfx/. `rate` = samples per second.
import { INTRO } from '../../config/intro.js';

const S = (x) => Math.sin(2 * Math.PI * x);
const noise = () => Math.random() * 2 - 1;
// quick start, then fades away: bigger `decay` = shorter sound
const env = (t, length, decay) => Math.max(0, Math.min(1, t / 0.003, (length - t) / 0.01)) * Math.exp(-t * decay);
// make an empty strip of `length` seconds, then add parts into it: add(start, length, (t) => value)
function strip(rate, length, build) {
  const data = new Float32Array(Math.round(rate * length));
  build((at, dur, fn) => {
    const start = Math.round(at * rate);
    for (let i = 0; i < dur * rate && start + i < data.length; i++) data[start + i] += fn(i / rate);
  });
  return data;
}

export const CUES = {
  // Green lines draw: soft ticks that climb in pitch
  ticks: (rate) => strip(rate, 1.75, (add) => {
    for (let i = 0; i < 15; i++) {
      const f = 700 * 2 ** (i / 9);
      add(i * 0.115, 0.06, (t) => (S(f * t) + 0.3 * S(2.7 * f * t)) * env(t, 0.06, 70) * 0.22);
    }
  }),
  // The signature: three rising notes and a bright hit
  signature: (rate) => strip(rate, 1.7, (add) => {
    [659.25, 830.61, 1318.5].forEach((f, i) => {
      const length = i === 2 ? 1.4 : 0.5;
      add(i * 0.13, length, (t) => (S(f * t) + 0.5 * S(2 * f * t) * Math.exp(-t * 5) + 0.2 * S(3 * f * t) * Math.exp(-t * 9))
        * env(t, length, i === 2 ? 2.6 : 7) * 0.28);
    });
    let n = 0;
    add(0.26, 0.6, (t) => {
      n += 0.7 * (noise() - n);
      return (n * 0.25 * Math.exp(-t * 14) + S(220 * t) * 0.45 * Math.exp(-t * 7)) * Math.min(1, t / 0.003);
    });
  }),
};

const FILES = ['click', 'skid', 'riser', 'glitch'];
// Start downloading the recordings. A file that fails to load is simply silent.
export function loadSoundFiles() {
  return Object.fromEntries(FILES.map((name) => [name,
    fetch(`./sfx/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)]));
}

export function createIntroSound(files) {
  let muted = false;
  try { muted = !!JSON.parse(localStorage.getItem('hyperdrive.music.v1') || '{}').muted; } catch { /* storage blocked */ }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (muted || !AC) return { play() {}, stop() {} };

  const ctx = new AC();               // made inside the first tap, so the browser allows sound
  ctx.resume().catch(() => {});
  const out = ctx.createGain();
  out.gain.value = INTRO.sfxVolume;
  out.connect(ctx.destination);

  return {
    play(name) {
      const start = (buffer) => {
        if (ctx.state === 'closed') return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(out);
        source.start();
      };
      if (CUES[name]) {
        const samples = CUES[name](ctx.sampleRate);
        const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
        buffer.copyToChannel(samples, 0);
        start(buffer);
        return;
      }
      files[name].then((data) => data && ctx.decodeAudioData(data.slice(0))).then((b) => b && start(b)).catch(() => {});
    },
    stop() { ctx.close().catch(() => {}); },
  };
}
