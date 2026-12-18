// tests/arm.check.mjs
// Checks the arm and claw maths. Run with:  npm run check
import { PHYSICS } from '../config/physics.js';
import { thetaFromElevationDeg, couplerOffset, stepAngle, CAD_ELEVATION_DEG, LINK_LENGTH } from '../src/game/armKinematics.js';

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); if (!ok) failures++; };
const A = PHYSICS.arm, C = PHYSICS.claw;

check('CAD pose is about 52 degrees', Math.abs(CAD_ELEVATION_DEG - 52.1) < 0.2, CAD_ELEVATION_DEG.toFixed(2));
check('start pose equals the CAD pose (no offset)', Math.abs(couplerOffset(thetaFromElevationDeg(A.startDeg)).dy) < 0.002);

// The claw end must stay exactly one link length from the shoulder, at the angle we asked for.
for (const deg of [A.minDeg, 0, 30, A.maxDeg]) {
  const o = couplerOffset(thetaFromElevationDeg(deg));
  const y = A.linkEndUp + o.dy, z = -A.linkEndForward + o.dz;       // claw end relative to the shoulder
  const elev = Math.atan2(y, -z) * 180 / Math.PI;
  check(`arm at ${deg} deg: link length stays ${(LINK_LENGTH * 1000).toFixed(1)} mm and angle is right`,
    Math.abs(Math.hypot(y, z) - LINK_LENGTH) < 1e-9 && Math.abs(elev - deg) < 1e-6, `elevation ${elev.toFixed(2)}`);
}
const up = couplerOffset(thetaFromElevationDeg(A.maxDeg)), down = couplerOffset(thetaFromElevationDeg(A.minDeg));
check('arm up raises the claw, arm down lowers it', up.dy > 0 && down.dy < 0, `up ${up.dy.toFixed(3)} m, down ${down.dy.toFixed(3)} m`);

// Servo behaviour: moves at its speed, stops at the limits, holds when no key is pressed.
let a = A.startDeg;
for (let i = 0; i < 120; i++) a = stepAngle(a, 1, A.speedDegPerSec, 1 / 120, A.minDeg, A.maxDeg);
check('arm moves at servo speed for 1 s', Math.abs(a - (A.startDeg + A.speedDegPerSec)) < 1e-6 || a === A.maxDeg, a.toFixed(2));
for (let i = 0; i < 1200; i++) a = stepAngle(a, 1, A.speedDegPerSec, 1 / 120, A.minDeg, A.maxDeg);
check('arm stops at the upper limit', a === A.maxDeg, String(a));
check('no key = arm holds position', stepAngle(30, 0, A.speedDegPerSec, 1 / 120, A.minDeg, A.maxDeg) === 30);
let c = C.startDeg;
for (let i = 0; i < 1200; i++) c = stepAngle(c, 1, C.speedDegPerSec, 1 / 120, C.openDeg, C.closeDeg);
check('claw closes fully and stops', c === C.closeDeg, String(c));

console.log(failures === 0 ? '\nAll arm checks passed.' : `\n${failures} arm check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
