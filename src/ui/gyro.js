// src/ui/gyro.js
// Gyroscope drive mode: tilt the phone to drive, turn it like a steering wheel, shake it for the claw.
// It only fills input.sticks[1] (the same place a controller stick goes), so the game itself does not change.
import './gyro.css';
import { GYRO } from '../../config/gyro.js';
import { STICK_DEADZONE } from '../game/tankDrive.js';

const RAD = Math.PI / 180;

export function startGyro(input, menus) {
  const wanted = () => menus.options.drive === 'gyro';
  let tilt = null;                    // newest reading: { drive, steer } in degrees
  let zero = null;                    // how you were holding the phone when the match began = "stop"
  let asked = false, denied = false, driving = false;

  const note = document.body.appendChild(document.createElement('div'));
  note.id = 'gyro-note';
  note.hidden = true;

  const screenAngle = () => (screen.orientation?.angle ?? window.orientation ?? 0);

  window.addEventListener('deviceorientation', (e) => {
    if (e.beta === null || e.gamma === null) return;      // a laptop with no sensor
    const b = e.beta * RAD, g = e.gamma * RAD;
    // the direction of "up", written in the phone's own x, y, z
    const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g);
    // the same direction, written for the screen as you hold it in landscape
    const a = ((screenAngle() % 360) + 360) % 360;
    const [sx, sy] = a === 90 ? [-y, x] : a === 270 ? [y, -x] : [x, y];
    tilt = { drive: Math.atan2(z, sy) / RAD, steer: Math.atan2(-sx, Math.hypot(sy, z)) / RAD };
  });

  // shake = a few sharp jolts close together
  let prev = null, jolts = [], quietUntil = 0;
  window.addEventListener('devicemotion', (e) => {
    const a = e.accelerationIncludingGravity;
    if (!driving || !a || a.x === null) { prev = null; return; }
    const now = performance.now();
    if (prev && now > quietUntil && Math.hypot(a.x - prev.x, a.y - prev.y, a.z - prev.z) > GYRO.shakeJolt) {
      jolts = jolts.filter((t) => now - t < GYRO.shakeWindowMs);
      jolts.push(now);
      if (jolts.length >= GYRO.shakeCount) {
        jolts = []; quietUntil = now + GYRO.shakePauseMs;
        input.press('clawToggle'); input.release('clawToggle');
        navigator.vibrate?.(60);
      }
    }
    prev = { x: a.x, y: a.y, z: a.z };
  });

  // iPhones only give sensor data after you allow it, and only from a tap
  async function ask() {
    if (!wanted() || asked) return;
    asked = true;
    try {
      const answers = await Promise.all([window.DeviceOrientationEvent, window.DeviceMotionEvent]
        .filter((E) => typeof E?.requestPermission === 'function').map((E) => E.requestPermission()));
      denied = answers.some((r) => r !== 'granted');
    } catch { asked = false; }      // not from a tap: try again on the next one
  }
  for (const type of ['click', 'touchend']) document.addEventListener(type, ask);

  // -1..1, pushed past the game's own stick dead zone so small tilts give small speeds
  const amount = (deg, full) => {
    if (Math.abs(deg) < GYRO.deadDeg) return 0;
    const v = Math.min(1, (Math.abs(deg) - GYRO.deadDeg) / (full - GYRO.deadDeg));
    return Math.sign(deg) * (STICK_DEADZONE + v * (1 - STICK_DEADZONE));
  };

  return {
    // every frame, just before the match moves
    update(match) {
      const inMatch = wanted() && !match.tutorial && !match.ended && input.enabled && !!match.players[1];
      const upright = window.innerHeight > window.innerWidth;
      const live = !!tilt;              // a phone held very still may stop sending, so keep the last reading
      driving = inMatch && !upright && live;
      document.body.classList.toggle('gyro-driving', driving);
      const message = !inMatch ? ''
        : upright ? 'Turn your phone sideways to drive'
        : !live ? (denied ? 'Motion access was refused, so use the stick' : 'No tilt sensor found, so use the stick') : '';
      if (note.textContent !== message) note.textContent = message;
      note.hidden = !message;
      if (!inMatch) { zero = null; return; }
      if (!driving) { zero = null; if (upright) input.sticks[1] = { x: 0, y: 0 }; return; }
      if (!zero || zero.angle !== screenAngle()) zero = { drive: tilt.drive, angle: screenAngle() };
      // push the top of the phone away from you = forward (stick up is y = -1)
      input.sticks[1] = { x: amount(tilt.steer, GYRO.fullSteerDeg), y: -amount(tilt.drive - zero.drive, GYRO.fullDriveDeg) };
    },
  };
}
