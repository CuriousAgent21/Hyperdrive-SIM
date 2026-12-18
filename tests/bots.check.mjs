// tests/bots.check.mjs
// Stage 3 + 4: four bots play a whole match on their own. Run with:  npm run check
import * as THREE from 'three';
import { createWorld } from '../src/game/world.js';
import { buildField } from '../src/game/fieldBuild.js';
import { Match } from '../src/game/match.js';
import { PHYSICS } from '../config/physics.js';
import { loadRobotModel } from './lib/loadModel.mjs';

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); if (!ok) failures++; };
let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const base = await loadRobotModel();

async function play(mode, seconds, setup = 'bots') {
  const { RAPIER, world } = await createWorld();
  const hz = mode === 'realistic' ? PHYSICS.realistic.stepRateHz : PHYSICS.world.stepRateHz;
  world.timestep = 1 / hz;
  const scene = new THREE.Scene();
  buildField({ scene, RAPIER, world });
  const m = new Match({ scene, RAPIER, world, makeModel: () => base.clone(true), mode, setup });
  m.start();
  const per = Math.round(hz / 60);
  while (m.time < seconds && !m.ended) { for (let i = 0; i < per; i++) m.step(1 / hz); m.frame(per / hz); }
  return m;
}

const t0 = Date.now();
const a = await play('arcade', 150);
check('arcade: a full 2:30 bot match runs to the end', a.ended);
check('arcade: both Squads score CORE', a.score.red.coresScored > 0 && a.score.blue.coresScored > 0, `red ${a.score.red.coresScored}, blue ${a.score.blue.coresScored}`);
const parked = [...a.score.red.stations, ...a.score.blue.stations].filter((s) => s.status === 'dock' || s.status === 'balance').length;
check('arcade: bots Dock or Balance at the end', parked >= 2, `${parked} of 4`);
console.log(`      score red ${a.score.red.total} - blue ${a.score.blue.total}, fouls: ${a.fouls.list.map((f) => f.id).join(' ') || 'none'}`);
const r = await play('realistic', 75);
check('realistic: bots score CORE in 75 s', r.score.red.coresScored + r.score.blue.coresScored > 0, `red ${r.score.red.coresScored}, blue ${r.score.blue.coresScored}`);
check('realistic: no robot has flipped over', r.robots.every((b) => { const q = b.body.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z) > 0.5; }));
console.log(`      (took ${((Date.now() - t0) / 1000).toFixed(0)} s)`);

console.log(failures === 0 ? '\nAll bot checks passed.' : `\n${failures} bot check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
