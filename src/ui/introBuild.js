// src/ui/introBuild.js - the assembly at the start of the long intro: the robot's real parts fly in and lock together.
// Main body first, then the wheels, the electronics, the arm, and last the claw, which snaps onto the arm.
import * as THREE from 'three';

// These times are for pace 1. The pace is in config/intro.js: 2 = twice as slow.
// Every line: [which parts, when the part locks in (s), how long it flies (s), where it comes from, how it tumbles, big lock?]
//   where from: x = right, y = up, z = towards you, measured in robot sizes. The first line that fits a part is used.
//   tumble: turns round the x, y and z axis (in radians) that it unwinds on the way in.
//   big lock: true = sparks and a click.
const PARTS = [
  // 1. main body
  [/Chassis_Base/, 0.26, 0.26, [0, -0.6, 5], [2.2, 0, 0], true],
  [/^body_[01]$|Bumper_support|Battery_Holder/, 0.36, 0.26, [0, 3.2, 0], [0, 1.6, 0]],
  [/Chassis_Back/, 0.40, 0.24, [0.5, 1.2, -5], [-2, 0, 0]],
  [/Bumper_3/, 0.44, 0.26, [-5, 0.4, 0], [0, 0, 2.5]],
  [/Bumper_4/, 0.44, 0.26, [5, 0.4, 0], [0, 0, -2.5], true],
  // 2. wheels, one after the other
  [/^wheel_left_front$/, 0.58, 0.28, [4.5, 0.5, 2.5], null, true],
  [/^wheel_right_rear$/, 0.65, 0.28, [-4.5, 1.2, -2], null, true],
  [/^wheel_right_front$/, 0.72, 0.28, [-4.5, 0.5, 2.5], null, true],
  [/^wheel_left_rear$/, 0.79, 0.28, [4.5, 1.2, -2], null, true],
  // 3. electronics and covers
  [/^body_3$/, 0.90, 0.24, [2.5, 0.6, 4.5], [0, 3, 0]],
  [/^body_4$/, 0.90, 0.24, [-2.5, 0.6, 4.5], [0, -3, 0]],
  [/Servo_Mount|Triangular_Mount/, 0.84, 0.22, [0, 3, 0.5], [0, 0, 2]],
  [/Top_Plate/, 0.98, 0.24, [0, 3.2, 0], [0.8, 0, 0], true],
  [/PC_cover|^body_9$/, 1.06, 0.22, [0, 3.2, -1], [-1.2, 0, 0]],
  [/^body_\d+$/, [0.68, 0.94], 0.24, [0, 3.4, 0], [1.5, 1.5, 0]],            // all the small ones, raining in one by one
  // 4. arm
  [/^arm_link_low$/, 1.14, 0.24, [1.5, 3, -2], [-2.5, 0, 0]],
  [/^arm_link_high$/, 1.20, 0.24, [-1.5, 3, -2], [-2.5, 0, 0]],
  [/^arm_coupler$/, 1.28, 0.26, [0, 1.8, 4.5], [0, 0, 3], true],
  // 5. claw
  [/^claw_left$/, 1.46, 0.3, [4.5, 0.8, 1.5], [0, -2.6, 0]],
  [/^claw_right$/, 1.46, 0.3, [-4.5, 0.8, 1.5], [0, 2.6, 0], true],
];
const LAST = 1.46;                  // when the last part locks in

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// robot: the model.  yaw: which way it faces.  radius: its size.  solids: its meshes with their own materials.
// pace: how slow.  tall: an upright phone, where parts have more room to come from above and below than from the sides.
export function makeBuild(scene, robot, yaw, radius, solids, pace, tall) {
  const built = LAST * pace;
  robot.updateMatrixWorld(true);
  const turnBack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  const units = [];
  const small = [];
  robot.traverse((o) => {
    const line = PARTS.find(([name]) => name.test(o.name)) || PARTS.find(([name]) => name.test(o.name.replace(/^acrylic_/, '')));
    if (!line) return;
    const [, when, long, from, tumble, big] = line;
    const at = Array.isArray(when) ? when.map((x) => x * pace) : when * pace, flight = long * pace;
    const meshes = [];
    o.traverse((m) => {                                   // the claw hangs on the arm, but it is a part of its own
      if (!m.isMesh) return;
      for (let p = m; p !== o; p = p.parent) if (/^claw_(left|right)$/.test(p.name)) return;
      const s = solids.find((x) => x.mesh === m);
      if (s) meshes.push(s);
    });
    const [x, y, z] = from, side = Math.abs(x);
    const start = tall && side > 2 ? [x * 0.45, y + (z > 0 ? -0.6 : 0.6) * side, z] : from;
    const parentRest = o.parent.matrixWorld.clone();
    const unit = {
      node: o, flight, tumble, big, meshes, wheel: /^wheel_/.test(o.name), plain: /^body_[34]$/.test(o.name),      // the red and blue panels keep their colour
      rest: o.matrixWorld.clone(), back: parentRest.invert(),
      centre: new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()),
      from: new THREE.Vector3(...start).multiplyScalar(radius).applyQuaternion(turnBack),
      position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone(),
    };
    if (Array.isArray(at)) small.push([unit, at]); else unit.at = at;
    units.push(unit);
  });
  small.sort((a, b) => a[0].centre.y - b[0].centre.y);      // from the bottom up
  small.forEach(([unit, [first, last]], i) => {
    unit.at = first + (last - first) * i / Math.max(1, small.length - 1);
    unit.from.x += Math.sin(i * 2.4) * radius; unit.from.z += Math.cos(i * 2.4) * radius;
  });
  for (const s of solids) s.glow = s.mesh.material.emissive ? { colour: s.mesh.material.emissive.clone(), power: s.mesh.material.emissiveIntensity } : null;

  // Sparks where a big part locks in, and one ring of light on the floor for the last one
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const sparks = [];
  for (const u of units.filter((x) => x.big)) {
    const spot = u.centre.clone().applyQuaternion(turn);
    for (let i = 0; i < 16; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(radius * (2.5 + Math.random() * 4));
      sparks.push({ at: u.at, spot, v, life: 0.18 + Math.random() * 0.2 });
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sparks.length * 6), 3));
  const lineMat = new THREE.LineBasicMaterial({ color: 0xb6ffa8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const streaks = new THREE.LineSegments(lineGeo, lineMat);
  streaks.frustumCulled = false;
  const ringGeo = new THREE.RingGeometry(0.965, 1, 72);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = radius * 0.01;
  scene.add(streaks, ring);

  const move = new THREE.Matrix4(), step = new THREE.Matrix4(), offset = new THREE.Vector3(), green = new THREE.Color(0x39ff14);
  let finished = false;
  return {
    built,
    clicks: units.filter((u) => u.big && u.at < built).map((u) => u.at),
    // t: seconds since the intro started. Returns how much the whole robot is pushed down by the last lock, and the glow.
    draw(t) {
      if (finished) return { dip: 0, glow: 0 };
      const last = t - built, flash = last > 0 ? Math.exp(-last * 9) : 0;
      for (const u of units) {
        const f = clamp((t - (u.at - u.flight)) / u.flight), after = t - u.at;
        const away = after < 0 ? 1 - f ** 1.2 : -0.012 * Math.exp(-after * 22) * Math.sin(after * 60);     // a nearly steady speed, then a tiny bounce
        for (const s of u.meshes) {
          s.mesh.visible = f > 0;
          if (!s.glow || u.plain) continue;
          const lit = Math.max(after < 0 ? 0.2 : 0.45 * Math.exp(-after * 9), flash * 0.5);
          s.mesh.material.emissive.copy(s.glow.colour).lerp(green, clamp(lit * 1.5));
          s.mesh.material.emissiveIntensity = s.glow.power + (lit - s.glow.power) * clamp(lit * 1.5);
        }
        offset.copy(u.from).multiplyScalar(away);
        move.makeTranslation(u.centre.x + offset.x, u.centre.y + offset.y, u.centre.z + offset.z);
        if (u.tumble && after < 0) {
          const spin = 1 - clamp(f / 0.9) ** 1.5;
          move.multiply(step.makeRotationFromEuler(new THREE.Euler(u.tumble[0] * spin, u.tumble[1] * spin, u.tumble[2] * spin)));
        }
        move.multiply(step.makeTranslation(-u.centre.x, -u.centre.y, -u.centre.z)).multiply(u.rest).premultiply(u.back);
        if (u.wheel) { u.node.position.setFromMatrixPosition(move); u.node.rotation.x = (1 - f) * 14; }      // wheels arrive spinning
        else move.decompose(u.node.position, u.node.quaternion, u.node.scale);
      }
      const p = lineGeo.attributes.position;
      sparks.forEach((s, i) => {
        const age = t - s.at, on = age > 0 && age < s.life;
        const a = on ? age : 0, b = on ? Math.max(0, age - 0.03) : 0;
        p.setXYZ(i * 2, s.spot.x + s.v.x * a, Math.max(0, s.spot.y + s.v.y * a - radius * 9 * a * a), s.spot.z + s.v.z * a);
        p.setXYZ(i * 2 + 1, s.spot.x + s.v.x * b, Math.max(0, s.spot.y + s.v.y * b - radius * 9 * b * b), s.spot.z + s.v.z * b);
      });
      p.needsUpdate = true;
      ring.visible = last > 0 && last < 0.45;
      ring.scale.setScalar(radius * (0.8 + 1.5 * Math.sqrt(clamp(last / 0.45))));
      ringMat.opacity = 0.6 * (1 - clamp(last / 0.45));
      if (last > 0.7) {                                    // all done: everything exactly back in its place
        finished = true;
        streaks.visible = ring.visible = false;
        for (const u of units) { u.node.position.copy(u.position); if (!u.wheel) u.node.quaternion.copy(u.quaternion); u.node.scale.copy(u.scale); }
        for (const s of solids) if (s.glow) { s.mesh.material.emissive.copy(s.glow.colour); s.mesh.material.emissiveIntensity = s.glow.power; }
      }
      return { dip: last > 0 ? -0.05 * radius * Math.exp(-last * 10) * Math.sin(last * 38) : 0, glow: last < 0 ? 0.6 : 0.6 * Math.exp(-last * 6) };
    },
    dispose() { lineGeo.dispose(); lineMat.dispose(); ringGeo.dispose(); ringMat.dispose(); },
  };
}
