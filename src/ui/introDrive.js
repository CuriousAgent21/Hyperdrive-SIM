// src/ui/introDrive.js - the driving part of the intro: where the robot is at every moment, plus tyre marks and smoke.
// The path is written in SCREEN places, so it reaches the same corners on a phone and on a laptop:
//   x: -1 = left edge, 1 = right edge.  y: -1 = bottom, 1 = top.
import * as THREE from 'three';

// [when (0..1), x, y, where it faces in degrees]. null = it faces the way it drives. 0 = facing you, -90 = left, -180 = away.
const PATH = [
  [0.00, 0.00, 0.00, -35],
  [0.10, -0.13, -0.18, null],
  [0.20, -0.42, -0.33, null],
  [0.27, -0.66, -0.37, -92],     // bottom left corner: the first skid starts
  [0.34, -0.77, -0.31, -165],    // still sliding left while it turns round
  [0.41, -0.77, -0.16, -212],
  [0.51, -0.58, 0.10, null],     // off towards the centre top
  [0.61, -0.26, 0.31, null],
  [0.68, 0.02, 0.38, -268],      // centre top: the second skid starts
  [0.75, 0.20, 0.38, -338],      // sliding right while it swings round to face you
  [0.80, 0.23, 0.36, -360],
  [0.85, 0.20, 0.32, -360],
  [1.00, 0.00, 0.00, -360],      // rolls down to the front top view
];
export const SKIDS = [[0.26, 0.43], [0.67, 0.81]];      // when the two skids happen (for the sound)

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// A smooth curve through all the points. It stops gently at both ends.
function curve(ts, vs) {
  const n = ts.length;
  const slope = vs.map((v, i) => (i === 0 || i === n - 1 ? 0 : (vs[i + 1] - vs[i - 1]) / (ts[i + 1] - ts[i - 1])));
  return (t) => {
    let i = 0;
    while (i < n - 2 && t > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i], u = clamp((t - ts[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h * slope[i] + (3 * u2 - 2 * u3) * vs[i + 1] + (u3 - u2) * h * slope[i + 1];
  };
}

// toFloor(x, y) turns a screen place into a floor place. Returns pose(k) with k = 0..1.
export function makeDrive(toFloor, seconds, radius) {
  const ts = PATH.map((p) => p[0]);
  const spots = PATH.map((p) => toFloor(p[1], p[2]));
  const X = curve(ts, spots.map((p) => p.x)), Z = curve(ts, spots.map((p) => p.z));
  let before = PATH[0][3];
  const yaws = PATH.map(([t, , , face]) => {
    let deg = face;
    if (deg === null) {
      deg = Math.atan2(X(t + 0.01) - X(t - 0.01), Z(t + 0.01) - Z(t - 0.01)) * 180 / Math.PI;
      while (deg > before + 90) deg -= 360;              // keep turning the same way round
      while (deg < before - 270) deg += 360;
    }
    before = deg;
    return deg * Math.PI / 180;
  });
  const Yaw = curve(ts, yaws);
  const d = 0.012;
  const speed = (k) => {                                   // metres per second
    const a = clamp(k - d, 0, 1), b = clamp(k + d, 0, 1), s = 2 * d * seconds;
    return { x: (X(b) - X(a)) / s, z: (Z(b) - Z(a)) / s, turn: (Yaw(b) - Yaw(a)) / s };
  };
  const pose = (k) => {
    const yaw = Yaw(k), v = speed(k), v0 = speed(clamp(k - d, 0, 1)), v1 = speed(clamp(k + d, 0, 1));
    const s = Math.sin(yaw), c = Math.cos(yaw), dt = 2 * d * seconds;
    const ax = (v1.x - v0.x) / dt, az = (v1.z - v0.z) / dt;
    return { x: X(k), z: Z(k), yaw, turn: v.turn, forward: v.x * s + v.z * c, side: v.x * c - v.z * s,
      // the body leans back when it speeds up, dips when it brakes and rolls outwards in a turn
      pitch: clamp(-(ax * s + az * c) / radius * 0.006, -0.09, 0.09), roll: clamp((ax * c - az * s) / radius * 0.006, -0.1, 0.1) };
  };
  return { pose, seconds };
}

// Tyre marks and smoke. Everything is worked out before the drive starts; draw(k) only shows the part up to now.
export function makeSkids(group, drive, wheels, radius) {
  const steps = Math.round(drive.seconds * 90), half = radius * 0.034;
  const pos = [], when = [], puffs = [];
  const wheelAt = (p, w) => {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    return { x: p.x + w.x * c + w.z * s, z: p.z - w.x * s + w.z * c };
  };
  let old = null;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps, p = drive.pose(k), now = wheels.map((w) => wheelAt(p, w));
    wheels.forEach((w, j) => {
      const slide = Math.abs(p.side - p.turn * w.z);         // how fast this wheel slides sideways
      const sliding = slide > radius * 0.35 && SKIDS.some(([a, b]) => k > a && k < b);
      if (sliding && old) {
        const a = old[j], b = now[j], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len * half, nz = dx / len * half;
        pos.push(a.x - nx, 0, a.z - nz, a.x + nx, 0, a.z + nz, b.x + nx, 0, b.z + nz,
          a.x - nx, 0, a.z - nz, b.x + nx, 0, b.z + nz, b.x - nx, 0, b.z - nz);
        when.push(k);
        if ((i + j) % 4 === 0) puffs.push({ k, x: b.x, z: b.z, vx: (Math.random() - 0.5) * radius * 0.7, vz: (Math.random() - 0.5) * radius * 0.7, size: 0.7 + Math.random() * 0.6 });
      }
    });
    old = now;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const ink = new THREE.MeshBasicMaterial({ color: 0x4a504c, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const marks = group.add(new THREE.Mesh(geo, ink)).children.at(-1);
  marks.position.y = radius * 0.004;
  marks.frustumCulled = false;

  const paint = document.createElement('canvas');
  paint.width = paint.height = 64;
  const g = paint.getContext('2d'), soft = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  soft.addColorStop(0, 'rgba(255,255,255,1)'); soft.addColorStop(0.5, 'rgba(255,255,255,.4)'); soft.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = soft; g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(paint);
  for (const p of puffs) {
    p.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color: 0xb9c2bc, transparent: true, depthWrite: false }));
    p.sprite.visible = false;
    group.add(p.sprite);
  }
  return {
    draw(k, fade) {
      let n = 0;
      while (n < when.length && when[n] <= k) n++;
      geo.setDrawRange(0, n * 6);
      ink.opacity = 0.65 * fade;
      for (const p of puffs) {
        const age = (k - p.k) * drive.seconds, life = 0.75;
        p.sprite.visible = fade > 0 && age > 0 && age < life;
        if (!p.sprite.visible) continue;
        const a = age / life;
        p.sprite.position.set(p.x + p.vx * age, radius * (0.12 + 0.3 * a), p.z + p.vz * age);
        p.sprite.scale.setScalar(radius * p.size * (0.25 + 0.75 * a));
        p.sprite.material.opacity = 0.2 * fade * (1 - a) * Math.min(1, a / 0.12);
      }
    },
    dispose() { geo.dispose(); ink.dispose(); texture.dispose(); for (const p of puffs) p.sprite.material.dispose(); },
  };
}
