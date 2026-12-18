// src/game/matchTimer.js
// The match clock: waits (idle), counts down from the match length (running), then stops (over).
// It is advanced by the fixed physics steps, so it is exact and does not depend on the frame rate.

import { MATCH } from '../../config/rules.js';

export class MatchTimer {
  constructor(seconds = MATCH.durationSeconds, levelUpSeconds = MATCH.levelUpSeconds) {
    this.total = seconds;
    this.levelUpSeconds = levelUpSeconds;
    this.remaining = seconds;
    this.state = 'idle';
  }
  start() { if (this.state === 'idle') this.state = 'running'; }
  advance(dt) {
    if (this.state !== 'running') return;
    this.remaining = Math.max(0, this.remaining - dt);
    if (this.remaining <= 1e-9) { this.remaining = 0; this.state = 'over'; }
  }
  get levelUp() { return this.state === 'running' && this.remaining <= this.levelUpSeconds; }
  get text() {
    const s = Math.ceil(this.remaining - 1e-9);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
}
