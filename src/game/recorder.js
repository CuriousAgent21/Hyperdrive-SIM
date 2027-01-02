// src/game/recorder.js
// Notes down what happens in a match, for training mode. It only reads the match; it never changes it.

import { TRAINING } from '../../config/training.js';

const cm = (v) => Math.round(v * 100);

export function makeRecorder(match, info) {
  const samples = [], rings = [];
  let nextSample = 0, nextRings = 0;
  return {
    get length() { return samples.length; },
    // call once per frame while the match is running
    update() {
      if (match.time >= nextSample) {
        nextSample = match.time + 1 / TRAINING.sampleHz - 0.001;
        samples.push([Math.round(match.time * 10), ...match.robots.map((r) => {
          const p = r.body.translation();
          return [cm(p.x), cm(p.z), Math.round(r.yaw() * 180 / Math.PI), cm(r.cmd?.left || 0), cm(r.cmd?.right || 0),
            Math.round(r.armDeg), r.clawIsClosing ? 1 : 0, r.claw?.held ? 1 : 0, r.cargo ? 1 : 0, Math.round((r.speedScale || 0) * 100)];
        })]);
      }
      if (match.time >= nextRings) {
        nextRings = match.time + TRAINING.ringsEverySeconds;
        rings.push([Math.round(match.time * 10), match.elements.rings.filter((g) => g.state === 'floor').map((g) => {
          const p = g.body.translation();
          return [g.squad[0], g.kind === 'gold' ? 1 : 0, cm(p.x), cm(p.y), cm(p.z)];
        })]);
      }
    },
    // the finished recording
    result() {
      const sq = (s) => ({ total: match.score[s].total, cores: match.score[s].coresScored });
      const meta = { v: 1, ...info, seconds: Math.round(match.time), endedEarly: match.endedEarly,
        robots: match.robots.map((r) => ({ squad: r.squad, slot: r.slot, bot: !!r.bot })),
        red: sq('red'), blue: sq('blue'), fouls: match.fouls.list.map((f) => f.id).slice(0, 60) };
      return { meta, body: { starMap: match.starMap, columns: ['x cm', 'z cm', 'yaw deg', 'left %', 'right %', 'arm deg', 'claw closed', 'holding', 'cargo', 'speed %'], samples, rings } };
    },
  };
}

// Text -> gzip -> base64 (or plain base64 if the browser cannot compress; meta.gzip says which)
export async function pack(body) {
  let bytes = new TextEncoder().encode(JSON.stringify(body));
  const gzip = typeof CompressionStream !== 'undefined';
  if (gzip) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { data: btoa(binary), gzip };
}
