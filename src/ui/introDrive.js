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

const MAX_TURN = 620;       // degrees per second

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
  // A real robot is heavy, so it cannot spin in an instant. Smooth its turning until no turn is faster than MAX_TURN.
  // (On an upright phone the first corner is so tight that it needs this most.)
  const M = 400, FASTEST = MAX_TURN * Math.PI / 180 * seconds / M;
  let yaws = Array.from({ length: M + 1 }, (_, i) => { const n = find(i / M); return mix(head, n) + slip(mix(place, n)); });
  const tooFast = () => yaws.some((y, i) => i && Math.abs(y - yaws[i - 1]) > FASTEST);
  for (let pass = 0; pass < 400 && tooFast(); pass++) {
    yaws = yaws.map((y, i) => (yaws[Math.max(0, i - 3)] + y + yaws[Math.min(M, i + 3)]) / 3);
  }
  const at = (k) => { const n = find(k); return { x: mix(X, n), z: mix(Z, n), yaw: mix(yaws, clamp(k, 0, 1) * M) }; };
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

// On a phone there is no room to drive around: the robot just comes straight at the screen, faster and faster.
export function makeCharge(seconds, radius, exit) {
  const pose = (k) => {
    const c = clamp(k, 0, 1);
    return { x: 0, z: exit * c ** 2.2, yaw: 0, turn: 0, side: 0, roll: 0,
      forward: exit * 2.2 * c ** 1.2 / seconds,
      pitch: -0.07 * Math.sin(Math.PI * Math.min(1, c * 1.6)) };       // the front lifts a little as it launches
  };
  return { pose, seconds, lined: 0.08, skids: [] };
}

// Tyre marks and smoke. Everything is worked out before the drive starts; draw(k) only shows the part up to now.
export function makeSkids(group, drive, wheels, radius) {
  const steps = Math.round(drive.seconds * 120), half = radius * 0.05;
  const puffs = [], ribbons = [];
  const wheelAt = (p, w) => {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    return { x: p.x + w.x * c + w.z * s, z: p.z - w.x * s + w.z * c };
  };
  const poses = Array.from({ length: steps + 1 }, (_, i) => drive.pose(i / steps));
  // The two back wheels swing out in a skid, so they leave the marks: one smooth dark stripe each
  for (const w of wheels.filter((o) => o.z < 0)) {
    const spots = poses.map((p) => wheelAt(p, w));
    for (const [from, to] of drive.skids) {
      const first = Math.floor(from * steps), last = Math.ceil(to * steps);
      const pos = [], uv = [], strength = [], index = [];
      let along = 0;
      for (let i = first; i <= last; i++) {
        const o = spots[Math.max(0, i - 2)], n = spots[Math.min(steps, i + 2)], c = spots[i];
        const dx = n.x - o.x, dz = n.z - o.z, len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len * half, nz = dx / len * half, u = (i - first) / (last - first);
        if (i > first) along += Math.hypot(c.x - spots[i - 1].x, c.z - spots[i - 1].z) / (half * 2);
        pos.push(c.x - nx, 0, c.z - nz, c.x + nx, 0, c.z + nz);
        uv.push(0, along, 1, along);
        const dark = smooth(u / 0.25) * smooth((1 - u) / 0.4);               // starts softly, fades out as the tyres grip again
        strength.push(dark, dark);
        const v = (i - first) * 2;
        if (i < last) index.push(v, v + 1, v + 3, v, v + 3, v + 2);
        if (dark > 0.35 && i % 5 === 0) puffs.push({ k: i / steps, x: c.x, z: c.z, vx: (Math.random() - 0.5) * radius * 0.7, vz: (Math.random() - 0.5) * radius * 0.7, size: 0.8 + Math.random() * 0.6 });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('strength', new THREE.Float32BufferAttribute(strength, 1));
      geo.setIndex(index);
      ribbons.push({ geo, first, last });
    }
  }
  // Rubber on the floor: soft edges, thin grooves from the tyre, and a little unevenness along the way
  const ink = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { fade: { value: 1 } },
    vertexShader: 'attribute float strength; varying float s; varying vec2 u; void main() { s = strength; u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float fade; varying float s; varying vec2 u;
      float rough(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(fract(sin(i * 12.9898) * 43758.5), fract(sin((i + 1.0) * 12.9898) * 43758.5), f); }
      void main() {
        float edge = smoothstep(0.0, 0.18, u.x) * smoothstep(1.0, 0.82, u.x);
        float grooves = 0.72 + 0.28 * cos(u.x * 25.13);
        float patchy = 0.75 + 0.25 * rough(u.y * 2.5 + floor(u.x * 4.0) * 7.0);
        gl_FragColor = vec4(vec3(0.46, 0.47, 0.48), s * edge * grooves * patchy * fade);
      }`,
  });
  for (const r of ribbons) {
    const mesh = new THREE.Mesh(r.geo, ink);
    mesh.position.y = radius * 0.004;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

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
      for (const r of ribbons) r.geo.setDrawRange(0, clamp(Math.floor(k * steps) - r.first, 0, r.last - r.first) * 6);
      ink.uniforms.fade.value = fade;
      for (const p of puffs) {
        const age = (k - p.k) * drive.seconds, life = 0.75;
        p.sprite.visible = fade > 0 && age > 0 && age < life;
        if (!p.sprite.visible) continue;
        const a = age / life;
        p.sprite.position.set(p.x + p.vx * age, radius * (0.12 + 0.3 * a), p.z + p.vz * age);
        p.sprite.scale.setScalar(radius * p.size * (0.25 + 0.75 * a));
        p.sprite.material.opacity = 0.13 * fade * (1 - a) * Math.min(1, a / 0.12);
      }
    },
    dispose() { for (const r of ribbons) r.geo.dispose(); ink.dispose(); texture.dispose(); for (const p of puffs) p.sprite.material.dispose(); },
  };
}
