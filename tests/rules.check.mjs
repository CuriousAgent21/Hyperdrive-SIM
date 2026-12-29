// tests/rules.check.mjs
// Scoring (Table 4.5.1), STARBURST, Payload, Space Station and automatic fouls. Run with:  npm run check
import * as THREE from 'three';
import { createWorld } from '../src/game/world.js';
import { buildField } from '../src/game/fieldBuild.js';
import { Match } from '../src/game/match.js';
import { PHYSICS } from '../config/physics.js';
import { FIELD } from '../config/field.js';
import { POINTS, FOUL_SIZE } from '../config/rules.js';
import { INNER, stationCentre } from '../src/game/geometry.js';

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); if (!ok) failures++; };
const C = FIELD.core;

async function newMatch(setup = 'solo', starMap = ['gold', 'squad', 'gold']) {
  const { RAPIER, world } = await createWorld();
  const scene = new THREE.Scene();
  buildField({ scene, RAPIER, world });
  const m = new Match({ scene, RAPIER, world, setup, starMap });
  m.start();
  m.run = (sec) => { const hz = PHYSICS.world.stepRateHz; for (let i = 0; i < Math.round(sec * hz); i++) { m.step(1 / hz); if (i % 2 === 0) m.frame(2 / hz); } };
  return m;
}
const pole = (m, kind, squad, i = 0) => m.elements.poles.filter((p) => p.kind === kind && p.squad === squad)[i];
const stack = (m, p, kinds, squad = 'red') => kinds.map((k, i) => m.elements.spawnRing(k, squad, p.x, p.baseY + C.thickness * (i + 0.5) + 0.002, p.z, 0));

// --- points ---
{
  const m = await newMatch();
  stack(m, pole(m, 'highPole', 'red', 0), ['red', 'red']);
  stack(m, pole(m, 'highPole', 'red', 1), ['blue'], 'blue');                 // wrong colour on a red pole
  m.run(1);
  check('High Pole: 3 points per own CORE', m.score.red.highPole === 2 * POINTS.highPole, `${m.score.red.highPole}`);
  check('the other Squad\'s CORE on your pole scores nothing', m.score.blue.highPole === 0 && m.score.red.highPole === 6);
}
{
  const m = await newMatch();
  m.elements.openVault('red');                                               // lets us use red Golden CORE
  stack(m, pole(m, 'starPole', 'red', 0), ['gold', 'red', 'gold']);
  stack(m, pole(m, 'starPole', 'red', 1), ['red', 'gold', 'gold']);          // wrong order
  m.run(1.5);
  const s = m.score.red;
  check('Star Pole in Star Map order = 7 + 5 + 7 + 10 Star Bonus = 29', s.goldenStarPole >= 14 && s.starBonus === 10, `golden ${s.goldenStarPole} squad ${s.starPole} bonus ${s.starBonus}`);
  check('wrong order: no Star Bonus for that pole', s.starBonus === POINTS.starBonus && s.starPole === 2 * POINTS.starPole);
}
{
  const m = await newMatch();
  const [cx, cz] = FIELD.squads.red.dropCorner;
  const d = FIELD.dropZone.leg / 3;
  m.elements.spawnRing('red', 'red', cx * (INNER - d), C.thickness / 2 + 0.001, cz * (INNER - d), 0);
  m.elements.openVault('red');
  m.elements.spawnRing('gold', 'red', cx * (INNER - d + 0.11), C.thickness / 2 + 0.001, cz * (INNER - d + 0.11) + cz * 0.0, 0);
  m.elements.spawnRing('red', 'red', cx * (INNER - FIELD.dropZone.leg + 0.02), C.thickness / 2 + 0.001, cz * (INNER - 0.05), 0); // half outside
  m.run(1);
  check('Drop Zone: 1 per CORE, 3 per Golden CORE, only if completely inside', m.score.red.dropZone === 1 && m.score.red.goldenDropZone === 3, `core ${m.score.red.dropZone} golden ${m.score.red.goldenDropZone}`);
}
{
  const m = await newMatch();
  const apex = pole(m, 'apexPole', 'red', 0);
  stack(m, apex, ['red']);
  m.run(1);
  check('Apex Pole: 9 per CORE', m.score.red.apexPole === POINTS.apexPole, `${m.score.red.apexPole}`);
}

// --- STARBURST ---
{
  const m = await newMatch();
  for (let i = 0; i < 3; i++) stack(m, pole(m, 'highPole', 'red', i), ['red', 'red', 'red']);
  m.run(1);
  check('9 CORE scored: no STARBURST yet', !m.starburst.red.active, `cores ${m.score.red.coresScored}`);
  m.press(1, 'starburst');
  m.run(0.3);
  check('pressing the button without a Payload = HOUSE RULE Major foul (15 to Blue)', m.fouls.points.blue === FOUL_SIZE.major && !m.starburst.red.active);
  stack(m, pole(m, 'starPole', 'red', 0), ['red']);
  m.run(1);
  check('10 CORE scored: STARBURST turns on by itself', m.starburst.red.active, `cores ${m.score.red.coresScored}`);
  check('...and the Vault opens (its Golden CORE can move)', m.elements.vaults.red.open && m.elements.vaults.red.rings.every((r) => r.state === 'floor'));
}
{
  const m = await newMatch();
  const robot = m.players[1];
  // Payload: the Human Player loads it straight into the Cargo Bay when the robot is in the Source Zone
  const [sx, sz] = FIELD.squads.red.sourceCorner;
  robot.body.setTranslation({ x: sx * (INNER - 0.3), y: robot.centreY, z: sz * (INNER - 0.3) }, true);
  m.run(0.2);
  m.press(1, 'hpPayload');
  check('Human Player loads the Payload onto a robot in the Source Zone', robot.cargo && robot.cargo.state === 'cargo');
  const [dx, dz] = FIELD.squads.red.dropCorner;
  // stand so the back of the robot is over the Drop Zone, facing out of the corner
  const yaw = Math.atan2(-dx, -dz);
  robot.body.setTranslation({ x: dx * (INNER - 0.35), y: robot.centreY, z: dz * (INNER - 0.35) }, true);
  robot.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
  m.run(0.3);
  m.press(1, 'cargo');
  m.run(1.5);
  check('tipping the Payload out in the Drop Zone scores it', m.score.red.payloadScored);
  for (let i = 0; i < 2; i++) stack(m, pole(m, 'highPole', 'red', i), ['red', 'red']);
  m.run(1);
  m.press(1, 'starburst');
  m.run(0.3);
  check('with a Payload scored, 4 CORE: the STARBURST button works', m.starburst.red.active && m.fouls.points.blue === 0, `cores ${m.score.red.coresScored}`);
}

// --- Space Station ---
{
  const m = await newMatch();
  const r = m.players[1];
  const c = stationCentre('red');
  r.body.setTranslation({ x: c.x, y: FIELD.spaceStation.platformTop + r.centreY + 0.02, z: c.z }, true);
  m.run(2);
  check('before LEVEL UP the Space Station scores nothing', m.score.red.station === 0, `${m.score.red.station}`);
  m.timer.remaining = 29;      // the Space Station only counts in the last 30 s
  m.run(0.3);
  check('a robot alone in the middle of its Space Station = BALANCE 15', m.score.red.station === POINTS.balance, `${m.score.red.station} (${m.score.red.stations[0].status}), tilt ${m.elements.stations.red.tiltDeg.toFixed(1)}`);
  r.body.setTranslation({ x: c.x, y: FIELD.spaceStation.platformTop + r.centreY + 0.02, z: c.z + 0.18 }, true);
  m.run(2);
  check('off-centre: the platform tips = DOCK 8', m.score.red.station === POINTS.dock, `${m.score.red.station} (${m.score.red.stations[0].status}), tilt ${m.elements.stations.red.tiltDeg.toFixed(1)}`);
}
{
  const m = await newMatch();
  const r = m.players[1];
  const c = stationCentre('blue');
  r.body.setTranslation({ x: c.x, y: FIELD.spaceStation.platformTop + r.centreY + 0.02, z: c.z }, true);
  m.run(1);
  check('Docking on the OPPONENT Space Station = Major foul G4.12', m.fouls.list.some((f) => f.id === 'G4.12' && f.squad === 'red'));
}

// --- other fouls ---
{
  const m = await newMatch();
  const r = m.players[1];
  const [sx, sz] = FIELD.squads.blue.sourceCorner;
  r.body.setTranslation({ x: sx * (INNER - 0.25), y: r.centreY, z: sz * (INNER - 0.25) }, true);
  m.run(0.5);
  check('entering the opponent Source Zone = Minor foul G4.17', m.fouls.list.filter((f) => f.id === 'G4.17').length === 1 && m.fouls.points.blue === FOUL_SIZE.minor);
  m.run(1);
  check('...called once, not every frame', m.fouls.list.filter((f) => f.id === 'G4.17').length === 1);
}
{
  const m = await newMatch();
  const r = m.players[1];
  const [sx, sz] = FIELD.squads.red.sourceCorner;
  r.body.setTranslation({ x: sx * (INNER - 0.3), y: r.centreY, z: sz * (INNER - 0.3) }, true);
  m.run(0.2);
  m.press(1, 'hpCore');
  check('Human Player puts a CORE in while the robot is in the Source Zone = Minor G4.10', m.fouls.list.some((f) => f.id === 'G4.10'));
}
{
  const m = await newMatch();
  m.timer.remaining = 0.2;
  m.run(0.5);
  check('at 0:00 the match ends and robots are switched off', m.ended && m.robots.every((r) => r.disabled));
}

console.log(failures === 0 ? '\nAll rules checks passed.' : `\n${failures} rules check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
