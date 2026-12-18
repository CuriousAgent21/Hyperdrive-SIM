// tests/realistic.check.mjs
// Stage 2 "Realistic" physics: wheels with grip, pushing, climbing the Space Station. Run with:  npm run check
import * as THREE from 'three';
import { createWorld } from '../src/game/world.js';
import { buildField } from '../src/game/fieldBuild.js';
import { Elements } from '../src/game/elements.js';
import { Robot } from '../src/game/robot.js';
import { PHYSICS } from '../config/physics.js';
import { loadRobotModel } from './lib/loadModel.mjs';

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); if (!ok) failures++; };
const model = await loadRobotModel();
const hz = PHYSICS.realistic.stepRateHz;

async function setup(n = 1, mode = 'realistic') {
  const { RAPIER, world } = await createWorld();
  world.timestep = 1 / (mode === 'realistic' ? hz : PHYSICS.world.stepRateHz);
  const scene = new THREE.Scene();
  buildField({ scene, RAPIER, world });
  const el = new Elements({ scene, RAPIER, world });
  const robots = [];
  for (let i = 0; i < n; i++) robots.push(new Robot({ scene, RAPIER, world, squad: i === 0 ? 'red' : 'blue', slot: 0, model: model.clone(true), mode }));
  const cmds = robots.map(() => [0, 0]);
  const step = (sec) => { const h = mode === 'realistic' ? hz : PHYSICS.world.stepRateHz; for (let k = 0; k < Math.round(sec * h); k++) {
    robots.forEach((r, i) => { r.setDrive(cmds[i][0], cmds[i][1], 1 / h); r.setManipulator(0, 0, 1 / h); });
    el.update(1 / h, robots); world.step(); } };
  return { el, robots, cmds, step };
}

{
  const { robots: [r], cmds, step } = await setup();
  step(1);
  check('robot settles on its four wheels', r.state.grounded === 4 && Math.abs(r.baseHeight()) < 0.004, `base ${r.baseHeight().toFixed(4)} m, wheels down ${r.state.grounded}`);
  r.setSpeedScale(100); cmds[0] = [1, 1]; step(1.2);
  check('full power: reaches about the free speed', Math.abs(r.state.v - PHYSICS.drive.maxWheelSpeed) < 0.12, `${r.state.v.toFixed(2)} m/s`);
  const p = r.body.translation();
  check('drives straight (drift under 3 cm over a metre)', Math.abs(p.x - r.start.x) < 0.03, `x drift ${(p.x - r.start.x).toFixed(3)} m`);
  cmds[0] = [0, 0]; step(1);
  check('stops when you let go', Math.abs(r.state.v) < 0.02, `${r.state.v.toFixed(3)} m/s`);
}
{
  // pushing: a robot drives into a robot that is not driving
  const { robots: [a, b], cmds, step } = await setup(2);
  const t = a.body.translation();
  b.body.setTranslation({ x: t.x, y: b.centreY, z: t.z + 0.75 }, true);
  b.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
  step(0.5);
  const z0 = b.body.translation().z;
  a.setSpeedScale(100); cmds[0] = [1, 1]; step(2.5);
  const moved = b.body.translation().z - z0;
  check('Realistic: one robot can push another', moved > 0.15, `pushed ${moved.toFixed(2)} m`);
}
for (const mode of ['realistic', 'arcade']) {
  const { el, robots: [r], cmds, step } = await setup(1, mode);
  const st = el.stations.red;
  r.body.setTranslation({ x: st.cx, y: r.centreY + 0.005, z: -1.05 }, true);
  step(0.3);
  r.setSpeedScale(50); cmds[0] = [1, 1];
  let on = false;
  for (let k = 0; k < 60 && !on; k++) { step(0.1); const z = r.body.translation().z; if (st.supported(r) && z > -0.08) on = true; }
  cmds[0] = [0, 0]; step(1.5);
  check(`${mode}: drives up the ramp onto the Space Station at 50 % speed`, st.supported(r), `z ${r.body.translation().z.toFixed(2)}, base ${r.baseHeight().toFixed(3)}`);
}

console.log(failures === 0 ? '\nAll realistic-physics checks passed.' : `\n${failures} realistic-physics check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
