// src/game/speed.js
// Speed setting in steps (25 / 50 / 75 / 100 %). Pure maths.

export function stepSpeed(percent, direction, steps) {
  const i = steps.indexOf(percent);
  const at = i === -1 ? steps.length - 1 : i;
  return steps[Math.min(steps.length - 1, Math.max(0, at + direction))];
}
