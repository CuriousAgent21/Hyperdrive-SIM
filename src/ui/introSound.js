// src/ui/introSound.js
// The intro sounds are made in code (Web Audio), so there are no sound files.
import { INTRO } from '../../config/intro.js';

// An engine rev, worked out one sample at a time. It is one smooth note with overtones;
// a higher note = higher revs. Nothing is pushed past full volume, so it does not crackle.
const REVS = [[0, 50], [0.2, 55], [0.4, 120], [0.65, 65], [0.85, 145], [1.1, 80], [1.7, 175], [1.9, 165], [2.3, 55]];   // [seconds, pitch in Hz]
export const REV_SECONDS = REVS[REVS.length - 1][0];

export function revSamples(rate) {
  const data = new Float32Array(Math.round(rate * REV_SECONDS));
  let f = REVS[0][1], phase = 0, soft = 0, hiss = 0, k = 0, peak = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    while (t > REVS[k + 1][0]) k++;
    const [t0, f0] = REVS[k], [t1, f1] = REVS[k + 1];
    f += (f0 + (f1 - f0) * (t - t0) / (t1 - t0) - f) * 30 / rate;   // the revs follow smoothly, like a heavy engine
    phase += f / rate;
    let note = 0;
    for (let h = 1; h <= 8; h++) note += Math.sin(2 * Math.PI * phase * h) / h;   // the note and its overtones
    note += 0.5 * Math.sin(Math.PI * phase);                        // a note one octave down: the deep "brum"
    const throb = 1 + 0.25 * Math.sin(Math.PI * phase);             // gentle pulsing
    hiss += 0.05 * (Math.random() * 2 - 1 - hiss);                  // a little exhaust air
    soft += (note * throb + hiss - soft) * Math.min(1, 2 * Math.PI * (500 + f * 6) / rate);   // takes off the sharp edge
    const load = 0.45 + 0.55 * Math.min(1, Math.max(0, (f - 50) / 110));
    const fade = Math.min(1, t / 0.06, (REV_SECONDS - t) / 0.3);
    data[i] = soft * load * fade;
    peak = Math.max(peak, Math.abs(data[i]));
  }
  for (let i = 0; i < data.length; i++) data[i] *= 0.8 / peak;      // loudest point stays below the limit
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
