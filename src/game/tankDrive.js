// src/game/tankDrive.js
// Pure maths for tank (skid-steer) driving. No Three.js, no Rapier.
//
// Sides run from -1 (full reverse) to +1 (full forward).
// Body speed:  v     = (L + R) / 2
// Turn rate:   omega = (R - L) / trackWidth      (positive = turning left)

export function sidesFromKeys({ forward, back, turnLeft, turnRight }) {
  const f = (forward ? 1 : 0) - (back ? 1 : 0);
  const t = (turnRight ? 1 : 0) - (turnLeft ? 1 : 0); // +1 = turn right
  let left = f + t;
  let right = f - t;
  const biggest = Math.max(1, Math.abs(left), Math.abs(right));
  return { left: left / biggest, right: right / biggest };
}

export function bodyFromWheels(leftSpeed, rightSpeed, trackWidth) {
  return {
    v: (leftSpeed + rightSpeed) / 2,
    omega: (rightSpeed - leftSpeed) / trackWidth,
  };
}
