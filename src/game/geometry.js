// src/game/geometry.js
// Field zones and simple shape tests. Pure maths (no Three.js, no Rapier) so it can be tested alone.
// x, z are metres from the field centre, as in the game.

import { FIELD } from '../../config/field.js';
import { PHYSICS } from '../../config/physics.js';

export const INNER = FIELD.size / 2 - FIELD.wall.thickness;   // inside face of the wall

// Distances from a Squad's corner, measured along the two walls (u along x, w along z).
function cornerUW(corner, x, z) {
  const [cx, cz] = corner;
  return { u: INNER - cx * x, w: INNER - cz * z };
}

// Drop Zone: right triangle in the corner, legs 25 in (tape included).
export function inDropZone(squad, x, z) {
  const { u, w } = cornerUW(FIELD.squads[squad].dropCorner, x, z);
  return u >= 0 && w >= 0 && u + w <= FIELD.dropZone.leg;
}

// The same triangle, but a box pressed against a wall may sink 4 mm into it (physics is never exact).
export function inDropZoneLoose(squad, x, z, slack = 0.004) {
  const { u, w } = cornerUW(FIELD.squads[squad].dropCorner, x, z);
  return u >= -slack && w >= -slack && u + w <= FIELD.dropZone.leg;
}

// The 8 corners of a cube with half-size h, at position p and rotation q (a quaternion).
export function boxCorners(p, q, h) {
  const out = [];
  for (const a of [-h, h]) for (const b of [-h, h]) for (const c of [-h, h]) {
    const tx = 2 * (q.y * c - q.z * b), ty = 2 * (q.z * a - q.x * c), tz = 2 * (q.x * b - q.y * a);
    out.push({ x: p.x + a + q.w * tx + q.y * tz - q.z * ty, z: p.z + c + q.w * tz + q.x * ty - q.y * tx });
  }
  return out;
}

// Source Zone: 26 in square in the corner (tape included).
export function inSourceZone(squad, x, z) {
  const { u, w } = cornerUW(FIELD.squads[squad].sourceCorner, x, z);
  const s = FIELD.sourceZone.size;
  return u >= 0 && w >= 0 && u <= s && w <= s;
}

export function inVaultZone(squad, x, z) {
  const [vx, vz] = FIELD.positions.vault[squad];
  return Math.hypot(x - vx, z - vz) <= FIELD.vaultZone.radius;
}

export function stationCentre(squad) {
  const s = FIELD.positions.spaceStation[squad];
  return { x: s.x * 0.0254, z: s.z * 0.0254 };
}

// The whole Space Station (platform + both ramps), and just the platform.
export function stationRects(squad) {
  const c = stationCentre(squad), S = FIELD.spaceStation;
  const hx = S.platformX / 2, hz = S.platformZ / 2;
  return {
    whole: { x0: c.x - hx, x1: c.x + hx, z0: c.z - hz - S.rampLength, z1: c.z + hz + S.rampLength },
    platform: { x0: c.x - hx, x1: c.x + hx, z0: c.z - hz, z1: c.z + hz },
  };
}

export const inRect = (r, x, z, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;

// Corners of a robot's chassis seen from above. yaw 0 = facing +z.
export function footprint(x, z, yaw, halfW = PHYSICS.robot.width / 2, halfL = PHYSICS.robot.length / 2) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const pts = [];
  for (const [a, b] of [[halfW, halfL], [-halfW, halfL], [-halfW, -halfL], [halfW, -halfL]]) {
    // local +x = robot's left, local +z = forward
    pts.push({ x: x + a * c + b * s, z: z - a * s + b * c });
  }
  return pts;
}

// Is a ring (seen from above, a circle) completely inside a zone test function?
export function circleInside(test, x, z, r) {
  if (!test(x, z)) return false;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (!test(x + Math.cos(a) * r, z + Math.sin(a) * r)) return false;
  }
  return true;
}

export const anyInside = (pts, test) => pts.some((p) => test(p.x, p.z));
export const allInside = (pts, test) => pts.every((p) => test(p.x, p.z));

// Spots in a Squad's Source Zone where the Human Player puts things (6 spots, 2 rows of 3), kept away from
// the corner so a robot can reach them (my choice: the manual lets the Human Player use the whole zone).
export function sourceSpots(squad) {
  const [cx, cz] = FIELD.squads[squad].sourceCorner;
  const spots = [];
  for (const w of [0.22, 0.38]) for (const u of [0.22, 0.38, 0.54]) spots.push({ x: cx * (INNER - u), z: cz * (INNER - w) });
  return spots;
}
