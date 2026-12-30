// src/ui/introDrive.js - the driving part of the intro: where the robot is at every moment, plus tyre marks and smoke.
// The path is written in SCREEN places, so it reaches the same corners on a phone and on a laptop:
//   x: -1 = left edge, 1 = right edge.  y: -1 = bottom, 1 = top.
import * as THREE from 'three';

// [x, y, speed]. The robot follows a smooth line through these places and never stops.
const PATH = [
  [0.00, 0.00, 0.3],
  [-0.26, -0.20, 0.9],
  [-0.56, -0.34, 1.0],
  [-0.77, -0.25, 0.85],      // 3: bottom left corner, first skid
  [-0.72, -0.03, 0.95],
  [-0.48, 0.19, 1.2],
  [-0.18, 0.33, 1.25],
  [0.08, 0.36, 1.0],       // 7: centre top, second skid
  [0.15, 0.25, 0.9],
  [0.07, 0.12, 1.0],       // lines up with the front top view, and keeps going
];
const CORNERS = [
  { at: 3, before: 0.7, after: 1.9, angle: 50 },     // how far (in path places) the skid reaches, and how far the back swings out
  { at: 7, before: 0.5, after: 1.9, angle: 48 },
];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };
const mix = (list, f) => { const i = clamp(Math.floor(f), 0, list.length - 2), u = clamp(f - i, 0, 1); return list[i] + (list[i + 1] - list[i]) * u; };

// toFloor(x, y) turns a screen place into a floor place. exit = how far past the camera it drives. Returns pose(k), k = 0..1.
export function makeDrive(toFloor, seconds, radius, exit) {
  const spots = PATH.map((p) => toFloor(p[0], p[1]));
  const speeds = PATH.map((p) => p[2]);
  // the last stretch: straight down the middle, faster and faster, past the camera
  for (const [f, v] of [[0.14, 1.15], [0.4, 1.6], [0.7, 2.3], [1, 3.2]]) { spots.push(new THREE.Vector3(0, 0, exit * f)); speeds.push(v); }
  for (const p of spots) p.y = 0;
  const line = new THREE.CatmullRomCurve3(spots, false, 'centripetal');

  // Walk along the line in tiny steps and write down: when we are there, where that is, and which way the line points
  const N = 1500, last = spots.length - 1, when = [0], X = [], Z = [], head = [], place = [];
  const point = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const f = i / N * last;
    line.getPoint(i / N, point); line.getTangent(i / N, dir);
    X.push(point.x); Z.push(point.z); place.push(f);
    let h = Math.atan2(dir.x, dir.z);
    if (i) {
      while (h - head[i - 1] > Math.PI) h -= 2 * Math.PI;
      while (h - head[i - 1] < -Math.PI) h += 2 * Math.PI;
      const j = Math.min(last - 1, Math.floor(f));
      const v = speeds[j] + (speeds[j + 1] - speeds[j]) * smooth(f - j);
      when.push(when[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]) / v);
    }
    head.push(h);
  }
  const total = when[N];
  const find = (k) => {                                    // time -> step number (with a fraction)
    const t = clamp(k, 0, 1) * total;
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (when[m] <= t) lo = m; else hi = m; }
    return lo + (t - when[lo]) / (when[hi] - when[lo] || 1);
  };
  // In a skid the nose turns in early and the back swings out; then it straightens up again
  const slip = (f) => CORNERS.reduce((sum, c) => {
    const x = (f - (c.at - c.before)) / (c.before + c.after);
    return x <= 0 || x >= 1 ? sum : sum - c.angle * Math.PI / 180 * Math.sin(Math.PI * x ** 0.8) ** 2;
  }, 0);
  const at = (k) => { const n = find(k), f = mix(place, n); return { x: mix(X, n), z: mix(Z, n), yaw: mix(head, n) + slip(f), f }; };
  const d = 0.01, dt = 2 * d * seconds;
  const speed = (k) => {
    const a = at(k - d), b = at(k + d), s = (clamp(k + d, 0, 1) - clamp(k - d, 0, 1)) * seconds;
    return { x: (b.x - a.x) / s, z: (b.z - a.z) / s, turn: (b.yaw - a.yaw) / s };
  };
  const pose = (k) => {
    const p = at(k), v = speed(k), v0 = speed(clamp(k - 2 * d, 0, 1)), v1 = speed(clamp(k + 2 * d, 0, 1));
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    const ax = (v1.x - v0.x) / (2 * dt), az = (v1.z - v0.z) / (2 * dt);
    return { ...p, turn: v.turn, forward: v.x * s + v.z * c, side: v.x * c - v.z * s,
      // the body leans back when it speeds up, dips when it brakes and rolls outwards in a turn
      pitch: clamp(-(ax * s + az * c) / radius * 0.005, -0.07, 0.07), roll: clamp((ax * c - az * s) / radius * 0.005, -0.09, 0.09) };
  };
  // when (0..1) the robot reaches a place on the path
  const reach = (f) => when[Math.round(f / last * N)] / total;
  return { pose, seconds, lined: reach(CORNERS[1].at + 1.2), skids: CORNERS.map((c) => [reach(c.at - c.before), reach(c.at + c.after)]) };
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
      const sliding = slide > radius * 0.5 && drive.skids.some(([a, b]) => k > a && k < b);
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
