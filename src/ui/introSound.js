// src/ui/introSound.js
// The intro sounds are made in code (Web Audio), so there are no sound files.
import { INTRO } from '../../config/intro.js';

// An engine rev, worked out one sample at a time. An engine sound is a fast row of little bangs:
// more bangs per second = higher revs. The revs idle, blip twice, then climb high and drop.
const REVS = [[0, 35], [0.12, 40], [0.28, 120], [0.45, 55], [0.6, 150], [0.75, 70], [1.35, 210], [1.55, 195], [2.0, 35]];   // [seconds, bangs per second]
export const REV_SECONDS = REVS[REVS.length - 1][0];

export function revSamples(rate) {
  const data = new Float32Array(Math.round(rate * REV_SECONDS));
  let phase = 0, part = 1, bang = 1, rumble = 0, k = 0, peak = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    while (t > REVS[k + 1][0]) k++;
    const [t0, f0] = REVS[k], [t1, f1] = REVS[k + 1];
    const f = f0 + (f1 - f0) * (t - t0) / (t1 - t0);              // bangs per second right now
    phase += f / rate;
    if (phase >= 1) { phase -= 1; part = -part; bang = 0.75 + Math.random() * 0.5; }   // no two bangs are the same
    rumble += 0.12 * (Math.random() * 2 - 1 - rumble);            // soft hiss of the exhaust
    const pop = Math.exp(-phase * 5);                             // each bang starts loud and dies quickly
    const tone = Math.sin(2 * Math.PI * phase * 2) + 0.6 * Math.sin(2 * Math.PI * phase * 3) + 0.4 * Math.sin(2 * Math.PI * phase * 5);
    const low = Math.sin(Math.PI * (phase + (part > 0 ? 0 : 1))); // every second bang differs: the "brum" you hear
    const load = 0.35 + 0.65 * Math.min(1, (f - 30) / 150);       // louder when revving hard
    const fade = Math.min(1, t / 0.03, (REV_SECONDS - t) / 0.2);
    data[i] = Math.tanh(2.6 * bang * (pop * (tone + rumble * 6) + 0.7 * low)) * load * fade;
    peak = Math.max(peak, Math.abs(data[i]));
  }
  for (let i = 0; i < data.length; i++) data[i] *= 0.9 / peak;
  return data;
}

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
    // Engine rev (see revSamples above)
    rev() {
      const samples = revSamples(ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.start();
    },
    // Broken-computer beeps while the letters glitch out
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
