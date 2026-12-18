// tests/rings.check.mjs
// Real rings (with a hole) and the claw, using your robot model. Run with:  npm run check
import * as THREE from 'three';
import { createWorld } from '../src/game/world.js';
import { buildField } from '../src/game/fieldBuild.js';
import { Elements } from '../src/game/elements.js';
import { Robot } from '../src/game/robot.js';
import { Claw } from '../src/game/claw.js';
import { poleOfRing } from '../src/game/scoring.js';
import { PHYSICS } from '../config/physics.js';
import { FIELD } from '../config/field.js';
import { loadRobotModel } from './lib/loadModel.mjs';

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); if (!ok) failures++; };
const model = await loadRobotModel();

async function setup(mode = 'arcade') {
  const { RAPIER, world } = await createWorld();
  const hz = mode === 'realistic' ? PHYSICS.realistic.stepRateHz : PHYSICS.world.stepRateHz;
  world.timestep = 1 / hz;
  const scene = new THREE.Scene();
  buildField({ scene, RAPIER, world });
  const el = new Elements({ scene, RAPIER, world });
  const robot = new Robot({ scene, RAPIER, world, squad: 'red', model: model.clone(true), mode });
  const claw = new Claw({ robot, elements: el });
  const ctl = { arm: 0, drive: [0, 0] };
  const step = (sec) => {
    for (let i = 0; i < Math.round(sec * hz); i++) {
      robot.setDrive(ctl.drive[0], ctl.drive[1], 1 / hz); robot.setManipulator(ctl.arm, 0, 1 / hz);
      el.update(1 / hz, [robot]); world.step(); robot.syncVisual(1 / hz); claw.update();
    }
    el.sync();
  };
  return { world, el, robot, claw, ctl, step, hz };
}

const midPole = (el) => el.poles.find((p) => p.kind === 'highPole' && p.squad === 'red' && Math.abs(p.x) < 0.01);

// 1. Rings with a hole thread onto a pole by physics
{
  const { el, step } = await setup();
  const pole = midPole(el);
  const r1 = el.spawnRing('red', 'red', pole.x + 0.006, 0.2, pole.z - 0.004, 0.3);
  step(1.5);
  const y1 = r1.body.translation().y;
  check('a ring dropped over a pole slides down it', Math.abs(y1 - (PHYSICS.core.baseHeight + FIELD.core.thickness / 2)) < 0.004, `y ${y1.toFixed(4)}`);
  check('...and counts as on the pole', poleOfRing(r1, el.poles) === pole);
  const rs = [r1];
  // Rings now have more damping/friction (so a bumped ring stops quickly instead of skating), which also
  // means it takes a bit longer for a dropped ring to settle all the way down onto the stack below it.
  for (let k = 0; k < 3; k++) { rs.push(el.spawnRing('red', 'red', pole.x, 0.24, pole.z, k)); step(1.2); }
  const ys = rs.map((r) => r.body.translation().y);
  check('four rings stack 30 mm apart', ys.every((y, i) => Math.abs(y - (PHYSICS.core.baseHeight + FIELD.core.thickness * (i + 0.5))) < 0.005), ys.map((y) => y.toFixed(3)).join(', '));
  const off = el.spawnRing('red', 'red', pole.x + 0.05, 0.2, pole.z, 0);
  step(1.5);
  check('a ring dropped 5 cm off the pole does not thread on', poleOfRing(off, el.poles) === null);
}

// 2. Grab with the claw (arm down, open, drive in, close), carry, and place on a pole
for (const mode of ['arcade', 'realistic']) {
  const { el, robot, claw, ctl, step } = await setup(mode);
  const p0 = robot.body.translation();
  const ring = el.spawnRing('red', 'red', p0.x, 0.016, p0.z + 0.6, 0);
  ctl.arm = -1; step(1.0); ctl.arm = 0;
  check(`${mode}: arm goes down to its lowest angle`, robot.armDeg === PHYSICS.arm.minDeg, `${robot.armDeg}`);
  robot.setSpeedScale(25); ctl.drive = [1, 1];
  const g = new THREE.Vector3();
  for (let k = 0; k < 200; k++) { step(0.05); robot.grabWorld(g); if (g.z >= ring.body.translation().z - 0.003) break; }
  ctl.drive = [0, 0]; step(0.3);
  const pushed = ring.body.translation().z - (p0.z + 0.6);
  check(`${mode}: the open claw goes around the ring without shoving it far`, pushed < 0.06, `ring moved ${pushed.toFixed(3)} m`);
  robot.toggleClaw(); step(0.8);
  check(`${mode}: closing grabs the ring`, ring.state === 'held' && claw.held === ring);
  check(`${mode}: fingers stop on the ring`, Math.abs(robot.clawDeg - PHYSICS.claw.holdDeg) < 0.01, `${robot.clawDeg.toFixed(1)} deg`);
  ctl.arm = 1; for (let k = 0; k < 600 && robot.armDeg < 48; k++) step(1 / 120); ctl.arm = 0;
  robot.syncVisual(0);
  const pole = midPole(el);
  robot.grabWorld(g);
  const t = robot.body.translation();
  robot.body.setTranslation({ x: t.x + (pole.x - g.x), y: t.y, z: t.z + (pole.z - g.z) - 0.002 }, true);
  step(0.3);
  robot.toggleClaw(); step(1.0);
  check(`${mode}: opening over the pole lets go`, ring.state === 'floor' && claw.held === null);
  ctl.drive = [-1, -1]; step(0.4); ctl.drive = [0, 0]; step(1.2);
  check(`${mode}: after backing off the ring is on the pole`, poleOfRing(ring, el.poles) === pole, `y ${ring.body.translation().y.toFixed(3)}`);
}

// 3. You cannot pick up the other Squad's CORE (manual 3.4.1)
{
  const { el, robot, claw, ctl, step } = await setup();
  const p0 = robot.body.translation();
  const ring = el.spawnRing('blue', 'blue', p0.x, 0.016, p0.z + 0.6, 0);
  ctl.arm = -1; step(1.0); ctl.arm = 0;
  robot.setSpeedScale(25); ctl.drive = [1, 1];
  const g = new THREE.Vector3();
  for (let k = 0; k < 200; k++) { step(0.05); robot.grabWorld(g); if (g.z >= ring.body.translation().z - 0.003) break; }
  ctl.drive = [0, 0]; robot.toggleClaw(); step(0.8);
  check('the claw will not grab a blue CORE for Red', claw.held === null && ring.state === 'floor');
}

// 4. The solid arm hits a pole instead of going through it
{
  const { el, robot, ctl, step } = await setup();
  const pole = midPole(el);
  robot.body.setTranslation({ x: pole.x, y: robot.body.translation().y, z: pole.z - 0.5 }, true);
  robot.setSpeedScale(50); ctl.drive = [1, 1]; step(2.0);
  const g = robot.grabWorld(new THREE.Vector3());
  check('driving into a pole: the claw stops at the pole (does not pass through)', g.z < pole.z + 0.02, `claw z ${g.z.toFixed(3)}, pole z ${pole.z.toFixed(3)}`);
}

console.log(failures === 0 ? '\nAll ring checks passed.' : `\n${failures} ring check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
