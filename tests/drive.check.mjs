// tests/drive.check.mjs
// Runs the physics with no browser and checks that driving behaves as expected.
// Run with:  npm run check

import * as THREE from 'three';
import { createWorld } from '../src/game/world.js';
import { buildField } from '../src/game/fieldBuild.js';
import { Robot } from '../src/game/robot.js';
import { sidesFromKeys, bodyFromWheels } from '../src/game/tankDrive.js';
import { PHYSICS } from '../config/physics.js';
import { FIELD } from '../config/field.js';

let failures = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`);
  if (!ok) failures++;
}

async function fresh() {
  const { RAPIER, world } = await createWorld();
  const scene = new THREE.Scene();
  buildField({ scene, RAPIER, world });
  const robot = new Robot({ scene, RAPIER, world, squad: 'red' });
  return { world, robot };
}
function run(sim, keys, seconds) {
  const steps = Math.round(seconds * PHYSICS.world.stepRateHz);
  for (let i = 0; i < steps; i++) {
    const s = sidesFromKeys(keys);
    sim.robot.setDrive(s.left, s.right, 1 / PHYSICS.world.stepRateHz);
    sim.world.step();
  }
}

// 1. Maths
let sd = sidesFromKeys({ forward: true });
check('W gives both sides forward', sd.left === 1 && sd.right === 1);
sd = sidesFromKeys({ turnLeft: true });
check('A gives left back, right forward', sd.left === -1 && sd.right === 1);
sd = sidesFromKeys({ forward: true, turnRight: true });
check('W+D gives left full, right stopped', sd.left === 1 && sd.right === 0);
const b = bodyFromWheels(1, -1, 0.5);
check('left forward + right back turns right (negative)', b.v === 0 && b.omega === -4);

// 2. Forward drive: speeds up smoothly (PHYSICS.drive.accel), then holds full speed
let sim = await fresh();
sim.robot.setSpeedScale(100);
run(sim, { forward: true }, 0.2);
const vEarly = sim.robot.state.v;
check('speeds up smoothly (not instantly)', vEarly > 0.3 && vEarly < PHYSICS.drive.maxWheelSpeed - 0.1, `${vEarly.toFixed(2)} m/s after 0.2 s`);
run(sim, { forward: true }, 0.4);
const z0 = sim.robot.body.translation().z;
run(sim, { forward: true }, 0.5);
const dz = sim.robot.body.translation().z - z0;
check('then drives at max wheel speed', Math.abs(dz / 0.5 - PHYSICS.drive.maxWheelSpeed) < 0.03, `${(dz / 0.5).toFixed(3)} m/s`);

// 3. Spin on the spot (start in the open, not against the wall)
sim = await fresh();
sim.robot.setSpeedScale(100);
run(sim, { forward: true }, 1);
run(sim, {}, 1);                      // stop first
const p1 = sim.robot.wheelCenter();
run(sim, { turnLeft: true }, 0.5);    // speed up the turn
const yawA = sim.robot.yaw();
run(sim, { turnLeft: true }, 0.25);
const yawB = sim.robot.yaw();
run(sim, {}, 1);
const p2 = sim.robot.wheelCenter();
const expectedRate = 2 * PHYSICS.drive.maxWheelSpeed / PHYSICS.robot.trackWidth;
const rate = Math.atan2(Math.sin(yawB - yawA), Math.cos(yawB - yawA)) / 0.25;
check('turning left at full speed gives the expected turn rate', Math.abs(rate - expectedRate) < 0.1, `${rate.toFixed(2)} rad/s, expected ${expectedRate.toFixed(2)}`);
check('spin: the wheel centre stays on the spot (within 1.5 cm)', Math.hypot(p2.x - p1.x, p2.z - p1.z) < 0.015, `drifted ${Math.hypot(p2.x - p1.x, p2.z - p1.z).toFixed(4)} m`);

// 3a. Speed setting: 25 % gives a quarter of the speed
sim = await fresh();
sim.robot.setSpeedScale(25);
run(sim, { forward: true }, 1);
check('25 % speed setting = a quarter of full speed', Math.abs(sim.robot.state.v - PHYSICS.drive.maxWheelSpeed / 4) < 0.01, `${sim.robot.state.v.toFixed(3)} m/s`);

// 3b. The rear edge starts against the wall, inside the Start Zone
sim = await fresh();
const zStart = sim.robot.body.translation().z;
const rearEdge = zStart - PHYSICS.robot.length / 2;
check('robot starts with its rear edge on the wall', Math.abs(rearEdge + (FIELD.size / 2 - FIELD.wall.thickness)) < 0.003, `rear edge z ${rearEdge.toFixed(4)}`);

// 4. Walls stop the robot
sim = await fresh();
sim.robot.setSpeedScale(100);
run(sim, { forward: true }, 6);
const zEnd = sim.robot.body.translation().z;
const limit = FIELD.size / 2 - FIELD.wall.thickness - PHYSICS.robot.length / 2;
check('far wall stops the robot', zEnd <= limit + 0.01 && zEnd >= limit - 0.02, `stopped at z ${zEnd.toFixed(3)}, wall limit ${limit.toFixed(3)}`);
const y = sim.robot.body.translation().y;
check('robot stays on the floor', Math.abs(y - sim.robot.centreY) < 0.003, `y ${y.toFixed(4)}`);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
