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

// A controller stick gives amounts, not on/off: push a little to creep, push fully for full speed.
// x = left/right, y = up/down, both -1..1 (up is negative, as the browser reports it).
export const STICK_DEADZONE = 0.15;           // ignore a resting stick that sits slightly off centre
export function sidesFromStick(x, y) {
  const amount = (v) => (Math.abs(v) < STICK_DEADZONE ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - STICK_DEADZONE) / (1 - STICK_DEADZONE)));
  const f = -amount(y), t = amount(x);
  const biggest = Math.max(1, Math.abs(f) + Math.abs(t));
  return { left: (f + t) / biggest, right: (f - t) / biggest };
}

export function bodyFromWheels(leftSpeed, rightSpeed, trackWidth) {
  return {
    v: (leftSpeed + rightSpeed) / 2,
    omega: (rightSpeed - leftSpeed) / trackWidth,
  };
}
