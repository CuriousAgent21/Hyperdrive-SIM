// src/game/armKinematics.js
// Pure maths for the arm (4-bar linkage) and the claw. No Three.js, no Rapier, easy to test.
//
// Frame: the CAD frame of your robot, local to the model: y = up, z = forward is NEGATIVE.
// "theta" = how much the two links have turned from the pose saved in your CAD (positive = arm up).

import { PHYSICS } from '../../config/physics.js';

const A = PHYSICS.arm;
const DEG = Math.PI / 180;

// Elevation of the link in the CAD pose (about 52 degrees).
export const CAD_ELEVATION_DEG = Math.atan2(A.linkEndUp, A.linkEndForward) / DEG;
export const LINK_LENGTH = Math.hypot(A.linkEndUp, A.linkEndForward);

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function thetaFromElevationDeg(elevationDeg) {
  return (elevationDeg - CAD_ELEVATION_DEG) * DEG;
}

// Because both links are the same length and parallel, the claw end does not turn.
// It only moves by this much (y = up, z = forward is negative) when the links turn by theta.
export function couplerOffset(theta) {
  const up = A.linkEndUp, back = -A.linkEndForward; // link end relative to the shoulder pivot, (y, z)
  const y = up * Math.cos(theta) - back * Math.sin(theta);
  const z = up * Math.sin(theta) + back * Math.cos(theta);
  return { dy: y - up, dz: z - back };
}

// Moves a value toward a target direction at a speed, staying inside limits.
export function stepAngle(current, direction, speedDegPerSec, dt, min, max) {
  return clamp(current + direction * speedDegPerSec * dt, min, max);
}
