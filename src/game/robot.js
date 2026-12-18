// src/game/robot.js
// One robot: a physics body, your CAD model (or a placeholder box), the arm and claw, and the Cargo Bay.
//
// Two driving modes (chosen on the Home page):
//   'arcade'    - the robot never slips or tips; wheel speeds are set directly (with smooth speed-up).
//   'realistic' - the robot is a free body on four wheels: each wheel is a ray-cast spring with motor force
//                 and tyre grip. It can be pushed, slide, climb the Space Station ramps and tip with it.

import * as THREE from 'three';
import { PHYSICS } from '../../config/physics.js';
import { FIELD } from '../../config/field.js';
import { bodyFromWheels } from './tankDrive.js';
import { thetaFromElevationDeg, couplerOffset, stepAngle } from './armKinematics.js';
import { footprint } from './geometry.js';

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

// Solid arm and claw: boxes in the frame of each moving part of your CAD model (measured from robot.glb).
// [node name, centre (m), half sizes (m), direction of the box's long axis or null]
const ARM_BOXES = [
  ['arm_link_low',  [0.206, 0.0575, -0.0448], [0.012, 0.010, 0.073], [0, 0.115, -0.0895]],
  ['arm_link_high', [0.206, 0.0575, -0.0448], [0.012, 0.010, 0.073], [0, 0.115, -0.0895]],
  ['arm_coupler',   [0.206, 0.1915, -0.249],  [0.041, 0.0345, 0.027], null],   // gripper block behind the fingers
  ['claw_left',     [-0.017, 0.173, -0.045],  [0.006, 0.017, 0.030], null],    // finger prongs
  ['claw_right',    [0.016, 0.173, -0.045],   [0.006, 0.017, 0.030], null],
];

let nextRobotId = 1;

export class Robot {
  // slot: 0 or 1 (two robots per Squad, left and right in the Start Zone). mode: 'arcade' | 'realistic'.
  constructor({ scene, RAPIER, world, squad, model = null, slot = 0, mode = 'arcade', name = null }) {
    const cfg = PHYSICS.robot;
    this.id = nextRobotId++;
    this.squad = squad;
    this.slot = slot;
    this.mode = mode;
    this.name = name ?? `${squad} ${slot + 1}`;
    this.RAPIER = RAPIER; this.world = world;
    this.mass = cfg.mass;
    this.state = { leftSpeed: 0, rightSpeed: 0, v: 0, omega: 0 };
    this.cmd = { left: 0, right: 0 };
    this.armDeg = PHYSICS.arm.startDeg;
    this.clawDeg = PHYSICS.claw.startDeg;
    this.rig = null;
    this.clawTargetDeg = null;
    this.speedScale = 1;
    this.clawCloseLimit = null;
    this.cargo = null;                      // the Payload in the Cargo Bay, or null
    this.cargoTilt = 0;                     // Cargo Bay tray angle, degrees (0 = level, tips back to dump)
    this.cargoMove = 0;                     // +1 tipping, -1 coming back, 0 still
    this.manipDirty = true;
    this.disabled = false;                  // true after the match ends: no powered movement

    // Chassis box. Arcade: from the floor up (it slides on the floor). Realistic: lifted on its wheels.
    const R = PHYSICS.realistic;
    this.centreY = 0.06;                    // the body's origin sits this high above the floor at rest (inside the chassis)

    const sq = FIELD.squads[squad];
    const half = FIELD.size / 2;
    const z = sq.zSide * (half - FIELD.wall.thickness - cfg.length / 2 - 0.002);
    const x = (slot === 0 ? -1 : 1) * 12 * 0.0254 * (sq.zSide < 0 ? 1 : -1);
    const yaw = sq.zSide < 0 ? 0 : Math.PI;
    this.start = { x, z, yaw };

    let desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, this.centreY + 0.001, z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setCanSleep(false);
    if (mode === 'arcade') desc = desc.enabledRotations(false, true, false);
    else desc = desc.setAngularDamping(0.5).setLinearDamping(0.05);
    this.body = world.createRigidBody(desc);
    // Chassis collision shape, measured from your CAD (robot.glb), in three parts:
    //   base plate  - full width (412 mm), full length (300 mm), up to 45 mm high
    //   centre tower - 280 mm wide, from 140 mm behind to 100 mm in front of the wheel centre, up to 128 mm high
    //                  (the front 50 mm of your chassis is low, so a ring can be lowered onto a pole right in front)
    //   wheel sides  - the wheels and side plates, up to 110 mm high
    // Arcade: the base plate rests on the floor. Realistic: everything starts chassisClearance above the floor.
    const bottom = mode === 'realistic' ? R.chassisClearance : 0.014;   // arcade: rests on the wheel sides, base plate clears pole feet
    const sideBottom = mode === 'realistic' ? R.chassisClearance : 0;
    this.chassisParts = [];
    const part = (x0, x1, y0, y1, z0, z1, radius, massShare) => {
      const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
      const r = Math.min(radius, hx * 0.9, hy * 0.9, hz * 0.9);
      const c = world.createCollider(
        RAPIER.ColliderDesc.roundCuboid(hx - r, hy - r, hz - r, r)
          .setTranslation((x0 + x1) / 2, (y0 + y1) / 2 - this.centreY, (z0 + z1) / 2)
          .setMass(cfg.mass * massShare)
          .setFriction(PHYSICS.contact.robotFriction)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitution(PHYSICS.contact.restitution),
        this.body);
      this.chassisParts.push(c);
      return c;
    };
    const hw = cfg.width / 2, hl = cfg.length / 2;
    const skidR = 0.025;
    this.chassis = part(-hw, hw, bottom, 0.040, -hl + skidR, hl - skidR, 0.010, 0.45);
    // Round "skid" bars across the front and back of the base plate (my simplification of its edge) so the
    // robot rolls over the top edge of the Space Station ramps instead of catching on it.
    for (const sz of [-1, 1]) {
      const c = world.createCollider(
        RAPIER.ColliderDesc.capsule(hw - skidR, skidR)
          .setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })        // capsule axis along x
          .setTranslation(0, bottom + skidR - this.centreY, sz * (hl - skidR))
          .setMass(0.0001).setFriction(PHYSICS.contact.robotFriction)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0),
        this.body);
      this.chassisParts.push(c);
    }
    part(-0.14, 0.14, 0.045, cfg.height, -0.14, 0.10, 0.015, 0.40);
    for (const sx of [-1, 1]) part(sx > 0 ? 0.14 : -hw, sx > 0 ? hw : -0.14, sideBottom, 0.11, -0.13, 0.13, 0.02, 0.075);

    this.visual = new THREE.Group();
    this.wheels = { left: [], right: [] };
    this.usingModel = false;
    if (model) this.#useModel(model, sq.color); else this.#buildPlaceholder(sq.color);

    this.grabNode = new THREE.Object3D();
    if (this.rig) {
      this.grabNode.position.set(...PHYSICS.claw.grabPointCad);
      this.rig.coupler.add(this.grabNode);
    } else {
      this.grabNode.position.set(0, FIELD.core.thickness / 2 - this.centreY, cfg.length / 2 + 0.045);
      this.visual.add(this.grabNode);
    }
    this.#buildCargoBay(sq.color);
    scene.add(this.visual);

    this.armColliders = [];
    if (this.rig && PHYSICS.armCollider.enabled) this.#buildArmColliders();
    this.syncVisual(0);
    this.#updateArmColliders();
  }

  #useModel(model, color) {
    model.position.set(0, -this.centreY, -PHYSICS.robot.bodyCenterOffsetZ);
    this.visual.add(model);
    for (const side of ['left', 'right']) for (const end of ['front', 'rear']) {
      const node = model.getObjectByName(`wheel_${side}_${end}`);
      if (node) this.wheels[side].push(node);
    }
    const find = (n) => model.getObjectByName(n);
    const rig = { low: find('arm_link_low'), high: find('arm_link_high'), coupler: find('arm_coupler'),
                  left: find('claw_left'), right: find('claw_right') };
    this.rig = Object.values(rig).every(Boolean) ? rig : null;
    this.usingModel = true;
    // Squad marker: coloured strips on both sides (the real robots carry a Squad Marker too).
    const cfg = PHYSICS.robot;
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.5 });
    for (const sx of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.035, cfg.length * 0.8), mat);
      strip.position.set(sx * (cfg.width / 2 - 0.045), 0.09 - this.centreY, -0.01);
      this.visual.add(strip);
    }
  }

  #buildPlaceholder(color) {
    const cfg = PHYSICS.robot;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(cfg.width, cfg.height * 0.5, cfg.length),
      new THREE.MeshStandardMaterial({ color, roughness: 0.55 }));
    lower.position.y = -this.centreY + cfg.height * 0.25 + 0.03;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(cfg.width * 0.7, cfg.height * 0.4, cfg.length * 0.6),
      new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.5 }));
    upper.position.y = -this.centreY + cfg.height * 0.8 - 0.02;
    upper.position.z = -cfg.length * 0.08;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(cfg.width * 0.9, 0.03, 0.012),
      new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0xffc400, emissiveIntensity: 0.6 }));
    strip.position.set(0, lower.position.y + cfg.height * 0.18, cfg.length / 2 + 0.006);
    for (const m of [lower, upper, strip]) { m.castShadow = true; this.visual.add(m); }
    const r = cfg.wheelRadius;
    const wheelGeo = new THREE.CylinderGeometry(r, r, 0.04, 20);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1c1d21, roughness: 0.9 });
    const spokeMat = new THREE.MeshStandardMaterial({ color: 0x8b8f98 });
    for (const [side, sx] of [['left', cfg.trackWidth / 2], ['right', -cfg.trackWidth / 2]]) {
      for (const sz of [cfg.wheelbase / 2, -cfg.wheelbase / 2]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx, -this.centreY + r, sz);
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.castShadow = true;
        pivot.add(wheel, new THREE.Mesh(new THREE.BoxGeometry(0.043, 0.012, r * 1.7), spokeMat));
        this.visual.add(pivot);
        this.wheels[side].push(pivot);
      }
    }
  }

  // A glowing outline in the Squad colour around the whole robot (used for bots), so you can tell them apart.
  // It is an "inverted hull": each part is drawn again slightly fatter, inside-out, in one flat colour.
  addOutline(color, thickness = 0.005) {
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>\n transformed += normalize(normal) * ${thickness.toFixed(4)};`);
    };
    const meshes = [];
    this.visual.traverse((o) => { if (o.isMesh && !o.userData.outline && o.geometry?.attributes?.normal) meshes.push(o); });
    for (const m of meshes) {
      const hull = new THREE.Mesh(m.geometry, mat);
      hull.userData.outline = true;
      hull.castShadow = false;
      m.add(hull);
    }
    this.outlined = color;
  }

  // ---------- where things are ----------
  yaw() {
    const q = this.body.rotation();
    // heading of the robot's forward (+z) axis, measured like a compass about the vertical
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    return Math.atan2(fx, fz);
  }
  wheelCenter() { const p = this.body.translation(); return { x: p.x, z: p.z }; }
  footprint() { const p = this.body.translation(); return footprint(p.x, p.z, this.yaw()); }
  baseHeight() { return this.body.translation().y - this.centreY; }    // about 0 on the floor
  grabWorld(target) { this.visual.updateMatrixWorld(true); return this.grabNode.getWorldPosition(target); }
  cargoWorld(target) { this.visual.updateMatrixWorld(true); return this.cargoNode.getWorldPosition(target); }

  // ---------- driving ----------
  // Call before EVERY physics step. left/right are the stick/keys, -1 .. +1.
  setDrive(left, right, dt = 1 / PHYSICS.world.stepRateHz) {
    if (this.disabled) { left = 0; right = 0; }
    this.cmd = { left, right };
    if (this.mode === 'realistic') return this.#driveRealistic(left, right, dt);
    const d = PHYSICS.drive;
    const step = (cur, target) => {
      const speedingUp = Math.abs(target) > Math.abs(cur) && Math.sign(target) === Math.sign(cur || target);
      const rate = (speedingUp ? d.accel : d.brake) * dt;
      return cur + Math.max(-rate, Math.min(rate, target - cur));
    };
    const tl = left * d.maxWheelSpeed * this.speedScale, tr = right * d.maxWheelSpeed * this.speedScale;
    const leftSpeed = d.accel > 0 ? step(this.state.leftSpeed, tl) : tl;
    const rightSpeed = d.accel > 0 ? step(this.state.rightSpeed, tr) : tr;
    const { v, omega } = bodyFromWheels(leftSpeed, rightSpeed, PHYSICS.robot.trackWidth);
    const yaw = this.yaw();
    const vy = this.body.linvel().y;
    this.body.setLinvel({ x: Math.sin(yaw) * v, y: Math.min(vy, 0.5), z: Math.cos(yaw) * v }, true);
    this.body.setAngvel({ x: 0, y: omega, z: 0 }, true);
    this.state = { leftSpeed, rightSpeed, v, omega };
  }

  #driveRealistic(left, right, dt) {
    const cfg = PHYSICS.robot, R = PHYSICS.realistic, d = PHYSICS.drive;
    const { RAPIER, world, body } = this;
    const t = body.translation(), qr = body.rotation();
    const q = new THREE.Quaternion(qr.x, qr.y, qr.z, qr.w);
    const up = UP.clone().applyQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    const wheelY = cfg.wheelRadius - this.centreY;          // wheel centre, body frame
    // Spring preload: at rest each spring carries a quarter of the weight with the tyre just touching the floor.
    const preload = (this.mass * PHYSICS.world.gravity) / (4 * R.suspensionStiffness);
    const maxToi = cfg.wheelRadius + preload;
    const sides = { left: [], right: [] };
    const quarter = this.mass / 4;
    for (const [side, sx, u] of [['left', cfg.trackWidth / 2, left], ['right', -cfg.trackWidth / 2, right]]) {
      for (const sz of [cfg.wheelbase / 2, -cfg.wheelbase / 2]) {
        const origin = new THREE.Vector3(sx, wheelY + R.restLength, sz).applyQuaternion(q).add(pos);
        const ray = new RAPIER.Ray(origin, { x: -up.x, y: -up.y, z: -up.z });
        const hit = world.castRayAndGetNormal(ray, maxToi + 2 * R.restLength, true, undefined, undefined, undefined, body);
        if (!hit) continue;
        const toi = hit.timeOfImpact - R.restLength;      // distance from the wheel centre to the surface
        const comp = Math.min(maxToi - toi, R.restLength + preload);
        if (comp <= 0) continue;
        const c = origin.clone().addScaledVector(up, -hit.timeOfImpact);
        const n = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
        const vcRaw = body.velocityAtPoint(c);
        const vc = new THREE.Vector3(vcRaw.x, vcRaw.y, vcRaw.z);
        const fn = Math.max(0, R.suspensionStiffness * comp - R.suspensionDamping * vc.dot(n));
        const f = fwd.clone().addScaledVector(n, -fwd.dot(n)).normalize();
        const l = new THREE.Vector3().crossVectors(n, f).normalize();
        const vf = vc.dot(f), vl = vc.dot(l);
        // Speed setting = a speed limit (like a speed controller), not less power: below the limit the motor
        // gets full voltage, near the limit it eases off.
        const target = u * this.speedScale;
        const volt = Math.max(-1, Math.min(1, target + 4 * (target - vf / d.maxWheelSpeed)));
        let fm = (R.motorForce / 2) * (volt - vf / d.maxWheelSpeed);   // DC motor: less force the faster it spins
        let fl = -quarter * vl / dt * 0.5;                              // tyre stops the wheel sliding sideways
        const maxF = R.wheelFriction * fn, maxL = R.sideFriction * fn;
        fm = Math.max(-maxF, Math.min(maxF, fm));
        fl = Math.max(-maxL, Math.min(maxL, fl));
        const imp = n.clone().multiplyScalar(fn).addScaledVector(f, fm).addScaledVector(l, fl).multiplyScalar(dt);
        body.applyImpulseAtPoint({ x: imp.x, y: imp.y, z: imp.z }, { x: c.x, y: c.y, z: c.z }, true);
        sides[side].push(vf);
      }
    }
    const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
    const lv = body.linvel(), av = body.angvel();
    this.state = { leftSpeed: avg(sides.left), rightSpeed: avg(sides.right), v: lv.x * fwd.x + lv.z * fwd.z, omega: av.y, grounded: sides.left.length + sides.right.length };
  }

  // ---------- arm and claw ----------
  setManipulator(armDir, clawDir, dt) {
    if (this.disabled) { armDir = 0; clawDir = 0; }
    const a = PHYSICS.arm, c = PHYSICS.claw;
    const arm0 = this.armDeg, claw0 = this.clawDeg;
    this.armDeg = stepAngle(this.armDeg, armDir, a.speedDegPerSec, dt, a.minDeg, a.maxDeg);
    const clawMax = Math.max(c.openDeg, c.closeDeg);
    const limit = this.clawCloseLimit == null ? clawMax : Math.min(clawMax, this.clawCloseLimit);
    const lo = Math.min(c.openDeg, c.closeDeg);
    if (this.clawTargetDeg != null && !this.disabled) {
      const target = Math.min(this.clawTargetDeg, limit);
      const step = c.speedDegPerSec * dt;
      const diff = target - this.clawDeg;
      this.clawDeg = Math.abs(diff) <= step ? target : this.clawDeg + Math.sign(diff) * step;
      this.clawDeg = Math.min(Math.max(this.clawDeg, lo), limit);
    } else {
      this.clawDeg = stepAngle(this.clawDeg, clawDir, c.speedDegPerSec, dt, lo, limit);
    }
    if (this.armDeg !== arm0 || this.clawDeg !== claw0) this.manipDirty = true;
    if (this.manipDirty) this.#updateArmColliders();
    this.#stepCargo(dt);
  }

  toggleClaw() {
    if (this.disabled) return;
    const c = PHYSICS.claw;
    this.clawTargetDeg = this.clawTargetDeg === c.closeDeg ? c.openDeg : c.closeDeg;
  }
  setClaw(closed) { if (!this.disabled) this.clawTargetDeg = closed ? PHYSICS.claw.closeDeg : PHYSICS.claw.openDeg; }
  get clawIsClosing() { return this.clawTargetDeg === PHYSICS.claw.closeDeg; }
  setSpeedScale(percent) { this.speedScale = percent / 100; }

  #poseManipulator() {
    if (!this.rig) return;
    const theta = thetaFromElevationDeg(this.armDeg);
    this.rig.low.rotation.x = theta;
    this.rig.high.rotation.x = theta;
    const { dy, dz } = couplerOffset(theta);
    this.rig.coupler.position.set(0, dy, dz);
    this.rig.left.rotation.y = -this.clawDeg * DEG;
    this.rig.right.rotation.y = this.clawDeg * DEG;
  }

  #buildArmColliders() {
    const { RAPIER, world } = this;
    for (const [node, centre, halfs, dir] of ARM_BOXES) {
      const local = new THREE.Matrix4();
      const q = dir ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...dir).normalize()) : new THREE.Quaternion();
      local.compose(new THREE.Vector3(...centre), q, new THREE.Vector3(1, 1, 1));
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(...halfs).setDensity(0).setFriction(0.3).setRestitution(0), this.body);
      this.armColliders.push({ node: this.rig[{ arm_link_low: 'low', arm_link_high: 'high', arm_coupler: 'coupler', claw_left: 'left', claw_right: 'right' }[node]], local, collider });
    }
  }

  // Moves the arm/claw collision boxes to where the model's arm and fingers are now.
  #updateArmColliders() {
    this.manipDirty = false;
    if (!this.armColliders.length) return;
    this.#poseManipulator();
    this.visual.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.visual.matrixWorld).invert();
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const a of this.armColliders) {
      m.multiplyMatrices(inv, a.node.matrixWorld).multiply(a.local);
      m.decompose(p, q, s);
      a.collider.setTranslationWrtParent({ x: p.x, y: p.y, z: p.z });
      a.collider.setRotationWrtParent({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
  }

  // ---------- Cargo Bay ----------
  // A tray on top at the back of the robot, hinged at its back edge (my design: the Cargo Bay is not in your
  // robot CAD). Tipping it back slides the Payload out behind the robot by physics.
  #buildCargoBay(color) {
    const cfg = PHYSICS.robot, C = PHYSICS.cargo, P = FIELD.payload.size;
    this.cargoHinge = new THREE.Group();
    this.cargoHinge.position.set(0, cfg.height + 0.004 - this.centreY, -cfg.length / 2 + 0.005);
    this.visual.add(this.cargoHinge);
    const metal = new THREE.MeshStandardMaterial({ color: 0x6d737c, roughness: 0.5, metalness: 0.5 });
    const trim = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
    const L = C.trayLength, W = C.trayWidth, H = C.wallHeight, t = 0.004;
    const part = (w, h, d, x, y, z, m = metal) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; this.cargoHinge.add(b); };
    part(W, t, L, 0, t / 2, L / 2);                       // floor (the hinge is at its back edge, z = 0)
    part(t, H, L, W / 2, H / 2, L / 2);                   // side walls
    part(t, H, L, -W / 2, H / 2, L / 2);
    part(W, H, t, 0, H / 2, L, trim);                     // front wall (the back is open so the Payload slides out)
    this.cargoNode = new THREE.Object3D();                // where the Payload sits in the tray
    this.cargoNode.position.set(0, t + P / 2, L - P / 2 - t);
    this.cargoHinge.add(this.cargoNode);
  }

  loadCargo(payload) {
    if (this.cargo || this.disabled || this.cargoMove) return false;
    this.cargo = payload;
    payload.state = 'cargo';
    payload.body.setEnabled(false);
    payload.mesh.visible = true;
    payload.fromCargo = false;
    return true;
  }

  // Start tipping the tray. The Payload is let go when the tray reaches PHYSICS.cargo.releaseDeg.
  dumpCargo() {
    if (!this.cargo || this.disabled || this.cargoMove) return null;
    this.cargoMove = 1;
    return this.cargo;
  }

  #stepCargo(dt) {
    const C = PHYSICS.cargo;
    if (!this.cargoMove) return;
    this.cargoTilt += this.cargoMove * C.speedDegPerSec * dt;
    if (this.cargoMove > 0 && this.cargo && this.cargoTilt >= C.releaseDeg) this.#releaseCargo();
    if (this.cargoTilt >= C.maxDeg) { this.cargoTilt = C.maxDeg; this.cargoMove = -1; }
    if (this.cargoTilt <= 0) { this.cargoTilt = 0; this.cargoMove = 0; }
  }

  #releaseCargo() {
    const p = this.cargo;
    this.cargo = null;
    this.#poseCargo();
    this.visual.updateMatrixWorld(true);
    const pos = new THREE.Vector3(), q = new THREE.Quaternion();
    this.cargoNode.getWorldPosition(pos);
    this.cargoNode.getWorldQuaternion(q);
    const yaw = this.yaw(), v = this.body.linvel();
    p.body.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    p.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    // it slides off the tipped tray backwards
    p.body.setLinvel({ x: v.x - Math.sin(yaw) * PHYSICS.cargo.slideSpeed, y: 0, z: v.z - Math.cos(yaw) * PHYSICS.cargo.slideSpeed }, true);
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    p.body.setEnabled(true);
    p.state = 'floor';
    p.fromCargo = true;
    p.dirty = false;
  }

  #poseCargo() { this.cargoHinge.rotation.x = -this.cargoTilt * DEG; }   // front of the tray lifts, so it tips backwards

  // ---------- once per drawn frame ----------
  syncVisual(frameSeconds) {
    this.#poseManipulator();
    this.#poseCargo();
    const p = this.body.translation(), q = this.body.rotation();
    this.visual.position.set(p.x, p.y, p.z);
    this.visual.quaternion.set(q.x, q.y, q.z, q.w);
    const r = PHYSICS.robot.wheelRadius;
    for (const w of this.wheels.left) w.rotation.x += (this.state.leftSpeed / r) * frameSeconds;
    for (const w of this.wheels.right) w.rotation.x += (this.state.rightSpeed / r) * frameSeconds;
    if (this.cargo) {
      this.cargoWorld(this.cargo.mesh.position);
      this.cargo.mesh.quaternion.copy(this.visual.quaternion);
    }
  }
}
