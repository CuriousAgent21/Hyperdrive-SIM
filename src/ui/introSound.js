// src/ui/introSound.js - the four recorded sounds of the intro (public/sfx).
// The files download while "Touch to play" is showing. Browsers only let us make sound after a tap, click or key.
import { INTRO } from '../../config/intro.js';

export const loadIntroSounds = () => Object.fromEntries(['click', 'skid', 'riser', 'glitch'].map((name) =>
  [name, fetch(`sfx/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)]));

export function createIntroSound(files) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx || !INTRO.sfxVolume) return { play() {}, stop() {} };
  const ctx = new Ctx();
  const out = ctx.createGain();
  out.gain.value = INTRO.sfxVolume;
  out.connect(ctx.destination);
  ctx.resume?.();
  const ready = {};
  for (const [name, file] of Object.entries(files)) {
    file.then((data) => data && ctx.decodeAudioData(data, (buffer) => { ready[name] = buffer; }, () => {}));
  }
  return {
    // from: where in the file to start.  length: stop after this many seconds (with a tiny fade, so it does not click)
    play(name, { from = 0, length = 0, volume = 1 } = {}) {
      if (!ready[name]) return;                    // still loading: the picture goes on without it
      const source = ctx.createBufferSource(), level = ctx.createGain(), now = ctx.currentTime;
      source.buffer = ready[name];
      level.gain.value = volume;
      source.connect(level).connect(out);
      source.start(now, from);
      if (length) {
        level.gain.setValueAtTime(volume, now + Math.max(0, length - 0.05));
        level.gain.linearRampToValueAtTime(0, now + length);
        source.stop(now + length);
      }
    },
    stop() {
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      setTimeout(() => ctx.close().catch(() => {}), 400);
    },
  };
}
