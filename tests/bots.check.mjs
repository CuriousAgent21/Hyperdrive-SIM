// tests/bots.check.mjs
// Stage 3 + 4: four bots play a whole match on their own. Run with:  npm run check
import * as THREE from 'three';
import { createWorld } from '../src/game/world.js';
import { buildField } from '../src/game/fieldBuild.js';
import { Match } from '../src/game/match.js';
import { PHYSICS } from '../config/physics.js';
import { stationRects } from '../src/game/geometry.js';
import { MATCH } from '../config/rules.js';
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
  m.stationGap = 9;   // closest any robot gets to a Space Station before the bots are told to dock
  while (m.time < seconds && !m.ended) {
    for (let i = 0; i < per; i++) m.step(1 / hz); m.frame(per / hz);
    if (m.timer.remaining > MATCH.levelUpSeconds) for (const r of m.robots) {
      const p = r.body.translation();
      for (const sq of ['red', 'blue']) {
        const c = stationRects(sq).whole;
        m.stationGap = Math.min(m.stationGap, Math.hypot(Math.max(c.x0 - p.x, 0, p.x - c.x1), Math.max(c.z0 - p.z, 0, p.z - c.z1)));
      }
    }
  }
  return m;
}

const t0 = Date.now();
const a = await play('arcade', 150);
check('arcade: a full 2:30 bot match runs to the end', a.ended);
check('arcade: both Squads score CORE', a.score.red.coresScored > 0 && a.score.blue.coresScored > 0, `red ${a.score.red.coresScored}, blue ${a.score.blue.coresScored}`);
check('arcade: bots stay off the Space Stations until LEVEL UP', a.stationGap > 0.03, `closest ${a.stationGap.toFixed(2)} m`);
const parked = [...a.score.red.stations, ...a.score.blue.stations].filter((s) => s.status === 'dock' || s.status === 'balance').length;
check('arcade: bots Dock or Balance at the end (no bot just sits there)', parked >= 3, `${parked} of 4`);
check('arcade: a Squad scores a double Payload (both robots score their Payload)', a.score.red.payloadBonus + a.score.blue.payloadBonus > 0, `bonus red ${a.score.red.payloadBonus}, blue ${a.score.blue.payloadBonus}`);
console.log(`      score red ${a.score.red.total} - blue ${a.score.blue.total}, fouls: ${a.fouls.list.map((f) => f.id).join(' ') || 'none'}`);
// Golden CORE: bots can take them out of the Vault box through its opening
{
  const { RAPIER, world } = await createWorld();
  const hz = PHYSICS.world.stepRateHz; world.timestep = 1 / hz;
  const scene = new THREE.Scene(); buildField({ scene, RAPIER, world });
  const g = new Match({ scene, RAPIER, world, makeModel: () => base.clone(true), mode: 'arcade', setup: 'bots' });
  g.start();
  g.starburst.red = { active: true, at: g.timer.remaining }; g.elements.openVault('red');
  const v = g.elements.vaults.red;
  const bot = g.robots.find((r) => r.squad === 'red' && r.slot === 1);
  bot.body.setTranslation({ x: -0.8, y: bot.body.translation().y, z: 1.25 }, true);   // start near the Vault (the walk across the field is not what is tested)
  const per = Math.round(hz / 60);
  const left = () => v.rings.filter((r) => r.state === 'floor' && Math.hypot(r.body.translation().x - v.x, r.body.translation().z - v.z) < 0.03).length;
  while (g.time < 45 && left() === 6) { for (let i = 0; i < per; i++) g.step(1 / hz); g.frame(per / hz); }
  check('a bot takes a Golden CORE out of the Vault box through the opening', left() < 6, `${6 - left()} taken after ${g.time.toFixed(0)} s`);
  check('the rest of the stack stays in the box and has dropped down', left() === 0 || v.rings.filter((r) => r.state === 'floor' && Math.hypot(r.body.translation().x - v.x, r.body.translation().z - v.z) < 0.03).every((r) => r.body.translation().y < 0.2));
}
const own = await play('arcade', 75, 'onePlayer');     // a person's Squad (nobody is pressing keys here)
const ownBot = own.robots.find((x) => x.bot && x.squad === 'red');
check('your Squad: the Human Player puts CORE out by itself', own.elements.hpReserve.red < 20, `${20 - own.elements.hpReserve.red} CORE placed`);
check('your Squad: the teammate bot fetches its Payload by itself', ownBot.payload.state !== 'reserve' || !!ownBot.cargo, `payload ${ownBot.payload.state}`);
const r = await play('realistic', 75);
check('realistic: bots score CORE in 75 s', r.score.red.coresScored + r.score.blue.coresScored > 0, `red ${r.score.red.coresScored}, blue ${r.score.blue.coresScored}`);
check('realistic: no robot has flipped over', r.robots.every((b) => { const q = b.body.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z) > 0.5; }));
console.log(`      (took ${((Date.now() - t0) / 1000).toFixed(0)} s)`);

console.log(failures === 0 ? '\nAll bot checks passed.' : `\n${failures} bot check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
