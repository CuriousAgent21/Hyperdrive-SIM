// src/ui/introSound.js
// The intro sounds are made in code, one sample at a time, so there are no sound files.
// Each function in CUES returns the samples of one sound. `rate` = samples per second.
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
  // Robot turns solid: metal "clunk-click"
  clunk: (rate) => strip(rate, 0.5, (add) => {
    for (const [at, loud] of [[0, 0.55], [0.16, 0.4]]) {
      let n = 0;
      add(at, 0.3, (t) => {
        n += 0.5 * (noise() - n);
        const metal = [310, 523, 877, 1409, 2210].reduce((sum, f, i) => sum + S(f * t) * Math.exp(-t * (18 + i * 7)), 0);
        return (n * Math.exp(-t * 90) * 1.2 + metal * 0.35) * loud * Math.min(1, t / 0.002);
      });
    }
  }),
  // TEMPORARY rev, until the real sound file arrives: an electric motor that speeds up twice, once for each stretch
  rev: (rate, length) => strip(rate, length, (add) => {
    let phase = 0;
    add(0, length, (t) => {
      const k = t / length;
      const go = Math.max(Math.sin(Math.PI * Math.min(1, k / 0.32)), k > 0.36 ? Math.sin(Math.PI * Math.min(1, (k - 0.36) / 0.36)) : 0, k > 0.8 ? 0.5 * Math.sin(Math.PI * (k - 0.8) / 0.2) : 0);
      phase += (70 + 190 * go) / rate;
      const hum = S(phase) + 0.5 * S(2 * phase) + 0.35 * S(3 * phase) + 0.2 * S(6.02 * phase);
      return hum * (0.03 + 0.13 * go) * Math.min(1, t / 0.05, (length - t) / 0.1);
    });
  }),
  // TEMPORARY skid, until the real sound file arrives: tyres squealing
  skid: (rate, length) => strip(rate, length + 0.15, (add) => {
    let a = 0, b = 0, p = 0;
    add(0, length + 0.15, (t) => {
      const k = t / (length + 0.15);
      a += 0.35 * (noise() - a); b += 0.12 * (a - b);
      p += (1150 - 330 * k + 45 * S(23 * t) + a * 260) / rate;
      return ((a - b) * 0.55 + (S(p) + 0.5 * S(1.51 * p)) * 0.12) * Math.min(1, t / 0.04) * (1 - k) ** 0.7;
    });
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
  // Text glitches out: short digital stutters
  stutter: (rate) => strip(rate, 1.2, (add) => {
    for (let at = 0; at < 1.15; at += 0.085) {
      const f = 300 + Math.random() * 1800, length = 0.025 + Math.random() * 0.03;
      add(at, length, (t) => Math.sign(S(f * t)) * 0.09 * env(t, length, 10));
    }
  }),
};

export function createIntroSound() {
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
    play(name, seconds) {
      const samples = CUES[name](ctx.sampleRate, seconds);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.start();
    },
    stop() { ctx.close().catch(() => {}); },
  };
}
