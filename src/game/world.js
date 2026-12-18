// src/game/world.js
// Starts the Rapier physics engine and the fixed-step clock.

import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../../config/physics.js';

export async function createWorld() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -PHYSICS.world.gravity, z: 0 });
  world.timestep = 1 / PHYSICS.world.stepRateHz;
  return { RAPIER, world };
}

// Physics runs at a steady rate. Drawing runs separately.
// Call this once per drawn frame; it runs as many fixed steps as needed.
export class FixedClock {
  constructor(stepFn, hz = PHYSICS.world.stepRateHz) {
    this.step = 1 / hz;
    this.stepFn = stepFn;
    this.accumulator = 0;
    this.stepsLastFrame = 0;
  }
  advance(frameSeconds) {
    this.accumulator += Math.min(frameSeconds, 0.25);
    let n = 0;
    const max = Math.round(PHYSICS.world.maxStepsPerFrame * (1 / this.step) / PHYSICS.world.stepRateHz);
    while (this.accumulator >= this.step && n < max) {
      this.stepFn(this.step);
      this.accumulator -= this.step;
      n++;
    }
    if (n === max) this.accumulator = 0;
    this.stepsLastFrame = n;
  }
}
