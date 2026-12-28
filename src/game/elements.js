// src/game/elements.js
// Everything on the field that is not a robot: poles (High, Star, Apex), Vaults with their Golden CORE,
// CORE rings, Payloads and the two tilting Space Stations. Positions and sizes come from config/field.js.
//
// CORE rings are REAL rings: their collision shape is 12 small blocks in a circle with a 55 mm hole,
// so a ring dropped over a pole slides down it by physics (no snapping).

import * as THREE from 'three';
import { FIELD } from '../../config/field.js';
import { PHYSICS } from '../../config/physics.js';
import { CAPACITY, CORE_COUNTS } from '../../config/rules.js';
import { sourceSpots, stationCentre } from './geometry.js';

const SHAFT_GREY = 0xb9bdc4;
const DEG = Math.PI / 180;
const C = FIELD.core;
const RING_MID = (C.outerDiameter + C.innerDiameter) / 4;   // radius of the middle of the ring wall
const RING_WALL = (C.outerDiameter - C.innerDiameter) / 2;   // 20 mm

function coreGeometry() {
  const tube = RING_WALL / 2;
  const g = new THREE.TorusGeometry(RING_MID, tube, 14, 36);
  g.rotateX(Math.PI / 2);
  g.scale(1, C.thickness / (2 * tube), 1);                  // make it 30 mm thick
  return g;
}

export class Elements {
  constructor({ scene, RAPIER, world }) {
    this.scene = scene; this.RAPIER = RAPIER; this.world = world;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.coreGeo = coreGeometry();
    this.mats = {
      red: new THREE.MeshStandardMaterial({ color: FIELD.squads.red.color, roughness: 0.45 }),
      blue: new THREE.MeshStandardMaterial({ color: FIELD.squads.blue.color, roughness: 0.45 }),
      gold: new THREE.MeshStandardMaterial({ color: FIELD.goldColor, roughness: 0.35, metalness: 0.3 }),
    };
    this.rings = [];
    this.poles = [];
    this.payloads = [];
    this.vaults = {};
    this.stations = {};
    this.hpReserve = { red: CORE_COUNTS.fromHumanPlayer, blue: CORE_COUNTS.fromHumanPlayer };
    this.nextId = 1;
    this.owner = new Map();      // collider handle -> { type: 'ring' | 'payload' | 'robot', ref }

    for (const [name, sq] of Object.entries(FIELD.squads)) {
      FIELD.positions.highPoles[name].forEach((p) => this.#addPole('highPole', p, sq.color, false, name));
      FIELD.positions.starPoles[name].forEach((p) => this.#addPole('starPole', p, sq.color, true, name));
      FIELD.positions.apexPoles[name].forEach((p) => this.#addApexPole(p, sq.color, name));
      this.#addVault(name, sq.color);
      for (const [x, z] of FIELD.positions.startCores[name]) this.spawnRing(name, name, x, C.thickness / 2 + 0.001, z, 0);
      this.stations[name] = new SpaceStation(this, name, sq.color);
    }
  }

  // ---------- CORE rings ----------
  // kind: 'red' | 'blue' | 'gold'. squad: whose ring it is (Golden CORE belong to the Squad whose Vault they came from).
  spawnRing(kind, squad, x, y, z, yaw, enabled = true) {
    const { RAPIER, world } = this;
    const mesh = new THREE.Mesh(this.coreGeo, this.mats[kind]);
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.group.add(mesh);
    const c = PHYSICS.core;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
        .setLinearDamping(c.linearDamping)
        .setAngularDamping(c.angularDamping)
        .setCcdEnabled(true)
    );
    const n = c.segments;
    const halfTangent = (Math.PI * RING_MID / n) * 1.04;   // blocks overlap a little so there are no gaps
    const ringColliders = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ringColliders.push(world.createCollider(
        RAPIER.ColliderDesc.cuboid(RING_WALL / 2, C.thickness / 2, halfTangent)
          .setTranslation(Math.cos(a) * RING_MID, 0, Math.sin(a) * RING_MID)
          .setRotation({ x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) })
          .setMass(C.mass / n)
          .setFriction(c.friction)
          .setRestitution(0),
        body
      ));
    }
    body.setEnabled(enabled);
    // state: 'floor' = free physics (on the floor, a pole, anywhere) | 'held' = in a claw | 'vault' = locked in the Vault
    const ring = { id: this.nextId++, kind, squad, mesh, body, state: enabled ? 'floor' : 'vault', heldBy: null };
    for (const c of ringColliders) this.owner.set(c.handle, { type: 'ring', ref: ring });
    this.rings.push(ring);
    this.#syncRing(ring);
    return ring;
  }

  // The Human Player puts one CORE into the Source Zone. Returns the ring, or null if none are left / no space.
  hpPlaceCore(squad) {
    if (this.hpReserve[squad] <= 0) return null;
    const spot = this.#freeSpot(squad);
    if (!spot) return null;
    this.hpReserve[squad]--;
    return this.spawnRing(squad, squad, spot.x, C.thickness / 2 + 0.002, spot.z, 0);
  }

  #freeSpot(squad) {
    for (const s of sourceSpots(squad)) {
      const busy = this.rings.some((r) => r.state === 'floor' && near(r.body.translation(), s, 0.1))
        || this.payloads.some((p) => p.state === 'floor' && near(p.body.translation(), s, 0.1));
      if (!busy) return s;
    }
    return null;
  }

  // ---------- Poles ----------
  #addPole(kind, [x, z], color, greyShaft, squad) {
    const { RAPIER, world } = this;
    const p = FIELD[kind];
    const shaftLen = p.height - p.capHeight;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
    const shaftMat = mat;   // poles are in the Squad colour (like the real arena)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(p.baseDiameter / 2, p.baseDiameter / 2, p.baseHeight, 28), mat);
    base.position.set(x, p.baseHeight / 2, z);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(p.shaftDiameter / 2, p.shaftDiameter / 2, shaftLen, 20), shaftMat);
    shaft.position.set(x, shaftLen / 2, z);
    const capR = p.capDiameter / 2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(capR, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    cap.scale.y = p.capHeight / capR;
    cap.position.set(x, shaftLen, z);
    for (const m of [base, shaft, cap]) { m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
    world.createCollider(RAPIER.ColliderDesc.cylinder(p.baseHeight / 2, p.baseDiameter / 2).setTranslation(x, p.baseHeight / 2, z));
    // The rounded cap is only a picture: in real life it guides the ring onto the shaft, so the collision shape is just the shaft.
    world.createCollider(RAPIER.ColliderDesc.cylinder(p.height / 2, p.shaftDiameter / 2).setTranslation(x, p.height / 2, z)
      .setFriction(PHYSICS.core.poleFriction).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min));
    this.poles.push({ x, z, kind, squad, capacity: CAPACITY[kind], baseY: p.baseHeight, topY: p.height, mat, radius: p.shaftDiameter / 2 });
  }

  #addApexPole([x, z], color, squad) {
    const { RAPIER, world } = this;
    const p = FIELD.apexPole;
    const top = p.heightAboveFloor, bottom = top - p.height;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(p.shaftDiameter / 2, p.shaftDiameter / 2, p.height, 20), mat);
    shaft.position.set(x, (top + bottom) / 2, z);
    const stop = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.006, 24), mat);
    stop.position.set(x, bottom - 0.003, z);
    // bracket to the wall
    const wallX = Math.sign(x) * (FIELD.size / 2 - FIELD.wall.thickness / 2);
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(wallX - x) + 0.02, 0.02, 0.03), new THREE.MeshStandardMaterial({ color: 0x777b83 }));
    bracket.position.set((wallX + x) / 2, bottom - 0.015, z);
    for (const m of [shaft, stop, bracket]) { m.castShadow = true; this.group.add(m); }
    world.createCollider(RAPIER.ColliderDesc.cylinder(p.height / 2, p.shaftDiameter / 2).setTranslation(x, (top + bottom) / 2, z)
      .setFriction(PHYSICS.core.poleFriction).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min));
    world.createCollider(RAPIER.ColliderDesc.cylinder(0.003, 0.035).setTranslation(x, bottom - 0.003, z));
    this.poles.push({ x, z, kind: 'apexPole', squad, capacity: CAPACITY.apexPole, baseY: bottom, topY: top, mat, radius: p.shaftDiameter / 2 });
  }

  // ---------- Vaults ----------
  #addVault(squad, color) {
    const { RAPIER, world } = this;
    const v = FIELD.vault;
    const [x, z] = FIELD.positions.vault[squad];
    const H = v.height, R = v.diameter / 2 - v.wallThickness / 2;           // middle of the tube wall
    const winTop = v.windowRings * C.thickness + 0.004;                      // the opening is this tall (2 CORE)
    const half = v.windowDeg * Math.PI / 180;
    // The opening faces straight along the field, away from the wall (like the Vault in your arena CAD: the fins either side of
    // the opening are symmetric about the z axis). Angles here are measured like three.js does: x = sin(a), z = cos(a).
    const phi = z > 0 ? Math.PI : 0;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

    // ---- how it looks: a glass tube, a coloured lid, and a coloured door that fills the opening until STARBURST ----
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfd8e6, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(v.diameter / 2, v.diameter / 2, H - winTop - 0.012, 28, 1, true), glassMat);
    upper.position.set(x, winTop + (H - winTop - 0.012) / 2, z);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(v.diameter / 2, v.diameter / 2, winTop, 28, 1, true, phi + half, Math.PI * 2 - 2 * half), glassMat);
    lower.position.set(x, winTop / 2, z);
    const door = new THREE.Mesh(new THREE.CylinderGeometry(v.diameter / 2 + 0.001, v.diameter / 2 + 0.001, winTop, 16, 1, false, phi - half, 2 * half),
      new THREE.MeshStandardMaterial({ color, roughness: 0.5, side: THREE.DoubleSide }));
    door.position.set(x, winTop / 2, z);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(v.diameter / 2, v.diameter / 2, 0.012, 28), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
    lid.position.set(x, H - 0.006, z);
    this.group.add(upper, lower, door, lid);

    // ---- what you can hit: the tube is a ring of thin blocks. Where the opening is, only the part above it is solid
    // until STARBURST (then the door blocks go away). Only the bottom CORE can slip out of the opening. ----
    const n = 20, halfTan = (Math.PI * R / n) * 1.1;
    const block = (a, y0, y1) => {
      const hy = (y1 - y0) / 2, psi = a - Math.PI / 2;
      return world.createCollider(RAPIER.ColliderDesc.cuboid(v.wallThickness / 2, hy, halfTan)
        .setTranslation(x + Math.sin(a) * R, y0 + hy, z + Math.cos(a) * R)
        .setRotation({ x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) }).setFriction(0.3));
    };
    const doors = [];
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      if (Math.abs(wrap(a - phi)) < half) { block(a, winTop, H); doors.push(block(a, 0, winTop)); }
      else block(a, 0, H);
    }
    world.createCollider(RAPIER.ColliderDesc.cylinder(0.006, v.diameter / 2).setTranslation(x, H - 0.006, z));   // lid

    const rings = [];
    for (let i = 0; i < CORE_COUNTS.golden; i++) {
      rings.push(this.spawnRing('gold', squad, x, C.thickness * (i + 0.5) + 0.001, z, 0, false));
    }
    this.vaults[squad] = { x, z, door, doors, lid, rings, open: false, windowDir: { x: Math.sin(phi), z: Math.cos(phi) }, winTop };
  }

  // STARBURST: the door in the Vault's opening goes away and the 6 Golden CORE (stacked inside the glass tube) can be reached:
  // only the bottom two, through the opening. When one is taken, the rest drop down by themselves.
  openVault(squad) {
    const v = this.vaults[squad];
    if (v.open) return;
    v.open = true;
    for (const c of v.doors) this.world.removeCollider(c, false);
    v.door.visible = false;
    for (const r of v.rings) { r.body.setEnabled(true); r.state = 'floor'; r.body.wakeUp(); }
  }

  // Where a Golden CORE is in its Vault tube: how many CORE are below it (0 = the bottom one), or -1 if it is not in the tube.
  vaultRank(ring) {
    if (ring.kind !== 'gold') return -1;
    const v = this.vaults[ring.squad], p = ring.body.translation();
    if (!v || Math.hypot(p.x - v.x, p.z - v.z) > 0.03) return -1;
    let below = 0;
    for (const o of v.rings) {
      if (o === ring || o.state !== 'floor') continue;
      const op = o.body.translation();
      if (Math.hypot(op.x - v.x, op.z - v.z) < 0.03 && op.y < p.y - 0.02) below++;
    }
    return below;
  }

  // ---------- Payloads ----------
  // One Payload per robot (team). The Human Player holds it at the start.
  addPayload(squad, ownerId) {
    const { RAPIER, world } = this;
    const P = FIELD.payload;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(P.size, P.size, P.size),
      new THREE.MeshStandardMaterial({ color: FIELD.squads[squad].color, roughness: 0.7, emissive: FIELD.squads[squad].color, emissiveIntensity: 0.15 }));
    mesh.castShadow = true;
    mesh.visible = false;
    this.group.add(mesh);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -1, 0).setLinearDamping(1).setAngularDamping(1));
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(P.size / 2, P.size / 2, P.size / 2).setMass(P.mass).setFriction(0.7), body);
    body.setEnabled(false);
    // state: 'reserve' (Human Player) | 'floor' | 'cargo' (in a robot's Cargo Bay)
    const payload = { squad, ownerId, mesh, body, state: 'reserve', fromCargo: false, dirty: false };
    this.owner.set(col.handle, { type: 'payload', ref: payload });
    this.payloads.push(payload);
    return payload;
  }

  // The Human Player puts a Payload on the floor of the Source Zone. Returns false if there is no space.
  hpPlacePayload(payload) {
    if (payload.state !== 'reserve') return false;
    const spot = this.#freeSpot(payload.squad);
    if (!spot) return false;
    const s = FIELD.payload.size;
    payload.body.setTranslation({ x: spot.x, y: s / 2 + 0.002, z: spot.z }, true);
    payload.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    payload.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    payload.body.setEnabled(true);
    payload.state = 'floor'; payload.fromCargo = false; payload.dirty = false;
    payload.mesh.visible = true;
    return true;
  }

  // ---------- every frame ----------
  update(dt, robots) {
    for (const st of Object.values(this.stations)) st.update(dt, robots);
    // Rings resting still go to sleep (saves work). Wake any ring near a robot so it reacts when the robot moves away.
    for (const r of this.rings) {
      if (r.state !== 'floor' || !r.body.isSleeping()) continue;
      const p = r.body.translation();
      for (const rb of robots) { const q = rb.body.translation(); if (Math.abs(p.x - q.x) < 0.45 && Math.abs(p.z - q.z) < 0.45) { r.body.wakeUp(); break; } }
    }
  }

  // STARBURST: a glowing line along the top of the long wall on this Squad's side (looks only).
  setStarburstGlow(squad) {
    this.wallGlow ??= {};
    if (this.wallGlow[squad]) return;
    const W = FIELD.wall, L = FIELD.size;
    const col = new THREE.Color(squad === 'red' ? 0xff4636 : 0x4d8dff);
    const core = new THREE.MeshBasicMaterial({ color: col, toneMapped: false });
    const halo = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const z = FIELD.squads[squad].zSide * (L / 2 - W.thickness / 2);
    const g = new THREE.Group();
    for (const [mat, k] of [[core, 1], [halo, 4]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.012 * k, 0.012 * k), mat);
      m.position.set(0, W.height + 0.012, z); m.renderOrder = 5; g.add(m);
    }
    this.group.add(g);
    this.wallGlow[squad] = { halo };
  }

  sync() {
    for (const w of Object.values(this.wallGlow || {})) w.halo.opacity = 0.3 + 0.15 * Math.sin(performance.now() / 260);
    for (const r of this.rings) if (r.state === 'floor' || r.state === 'vault') this.#syncRing(r);
    for (const p of this.payloads) {
      if (p.state !== 'floor') continue;
      const t = p.body.translation(), q = p.body.rotation();
      p.mesh.position.set(t.x, t.y, t.z); p.mesh.quaternion.set(q.x, q.y, q.z, q.w);
    }
    for (const st of Object.values(this.stations)) st.sync();
  }

  #syncRing(r) {
    const p = r.body.translation(), q = r.body.rotation();
    r.mesh.position.set(p.x, p.y, p.z);
    r.mesh.quaternion.set(q.x, q.y, q.z, q.w);
  }
}

const near = (a, b, d) => Math.hypot(a.x - b.x, a.z - b.z) < d;


// Frosted-glass box with a glowing outline on its 12 edges only (no lines across the surface),
// each drawn twice - a sharp bright core and a wider, faint additive halo - so it looks like it is lit.
// Looks only: the real collision shapes are untouched.
function glowFrame(w, h, d, core, halo, { bar = 0.007, rungs = 0, haloScale = 3.2, glass = null } = {}) {
  const g = new THREE.Group();
  if (glass) g.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glass));
  const add = (sx, sy, sz, x, y, z) => {
    for (const [mat, k] of [[core, 1], [halo, haloScale]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx === bar ? bar * k : sx, sy === bar ? bar * k : sy, sz === bar ? bar * k : sz), mat);
      m.position.set(x, y, z); m.renderOrder = 5; g.add(m);
    }
  };
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) add(w, bar, bar, 0, sy * h / 2, sz * d / 2);   // along x
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) add(bar, bar, d, sx * w / 2, sy * h / 2, 0);   // along z
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(bar, h, bar, sx * w / 2, 0, sz * d / 2);   // up
  for (let i = 1; i <= rungs; i++) add(w, bar * 0.6, bar * 0.6, 0, h / 2, -d / 2 + (d * i) / (rungs + 1));
  return g;
}

const GREEN = new THREE.Color(0x35ff7a);

// ---------- Space Station ----------
// A platform that tips about a line across its middle (the line runs along x), with a flap-ramp at each end.
// The flaps are hinged to the platform and their feet rest on the floor, like the "Side Flaps" in your CAD.
// Simplification: the tip angle is worked out from where the robots' weight is (not a full physics see-saw).
export class SpaceStation {
  constructor(elements, squad, color) {
    const { RAPIER, world, group } = elements;
    const S = FIELD.spaceStation;
    this.squad = squad;
    this.S = S;
    const c = stationCentre(squad);
    this.cx = c.x; this.cz = c.z;
    this.tiltDeg = 0;
    this.pivotY = S.platformTop - S.platformThickness / 2;
    this.flapLen = Math.hypot(S.rampLength, S.platformTop - S.rampEndHeight);

    // See-through station: no solid surface is drawn, only glowing edge lines in the Squad colour
    // (green when it is balanced with a robot on it). The colliders below are unchanged.
    this.baseColor = new THREE.Color(squad === 'red' ? 0xff4636 : 0x4d8dff);   // brighter than the paint colour, so it glows
    this.core = new THREE.MeshBasicMaterial({ color: this.baseColor.clone(), toneMapped: false });
    this.halo = new THREE.MeshBasicMaterial({ color: this.baseColor.clone(), transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    // Frosted glass: slightly blurry see-through panes (transmission + roughness), outline only on the edges.
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xeaf4ff, transmission: 1, roughness: 0.32, thickness: 0.05, ior: 1.4,
      transparent: true, opacity: 1, clearcoat: 0.15, clearcoatRoughness: 0.4, specularIntensity: 0.35, envMapIntensity: 0.4, depthWrite: false });
    const t = S.platformThickness;
    this.loaded = false;
    this.platformMesh = glowFrame(S.platformX, t, S.platformZ, this.core, this.halo, { glass });
    group.add(this.platformMesh);
    this.platform = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.cx, this.pivotY, this.cz));
    world.createCollider(RAPIER.ColliderDesc.cuboid(S.platformX / 2, t / 2, S.platformZ / 2).setFriction(1.0), this.platform);

    // Thin small walls along the two long edges, so a robot that slides sideways stays on. They are part of the
    // platform body, so they tip with it. The ends (z) stay open: that is where the ramps are. On the arena-wall
    // side there is a gap of about 1 cm and the Apex Pole comes out of the arena wall into it: a robot on the
    // station reaches its arm over this wall to put a CORE on the pole.
    const wh = S.edgeWallHeight, wt = S.edgeWallThickness;
    for (const sx of [-1, 1]) {
      const wx = sx * (S.platformX / 2 - wt / 2), wy = t / 2 + wh / 2;
      world.createCollider(RAPIER.ColliderDesc.cuboid(wt / 2, wh / 2, S.platformZ / 2).setTranslation(wx, wy, 0).setFriction(0.3), this.platform);
      const wall = glowFrame(wt, wh, S.platformZ, this.core, this.halo, { glass, bar: 0.004 });
      wall.position.set(wx, wy, 0);
      this.platformMesh.add(wall);
    }

    // centre support (looks only): a glass block
    const post = new THREE.Mesh(new THREE.BoxGeometry(S.platformX * 0.9, this.pivotY - t / 2, 0.06), glass);
    post.position.set(this.cx, (this.pivotY - t / 2) / 2, this.cz);
    group.add(post);

    this.flaps = [];
    for (const side of [+1, -1]) {
      const mesh = glowFrame(S.platformX, t, this.flapLen, this.core, this.halo, { glass });
      group.add(mesh);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.cx, 0.1, this.cz));
      world.createCollider(RAPIER.ColliderDesc.cuboid(S.platformX / 2, t / 2, this.flapLen / 2).setFriction(1.0), body);
      this.flaps.push({ side, mesh, body });
    }
    this.#pose(true);
  }

  get level() { return Math.abs(this.tiltDeg) <= this.S.balancedDeg; }

  // Which robots are off the ground on this station: up at platform height, middle over the platform.
  // A nose or tail may hang over a ramp: two robots (712 mm) are longer than the platform (701 mm).
  supported(robot) {
    const S = this.S;
    const p = robot.body.translation();
    if (robot.baseHeight() < S.platformTop - 0.06) return false;
    return Math.abs(p.z - this.cz) <= S.platformZ / 2
      && robot.footprint().every((q) => Math.abs(q.x - this.cx) <= S.platformX / 2 + 0.01 && Math.abs(q.z - this.cz) <= S.platformZ / 2 + S.rampLength);
  }

  update(dt, robots) {
    let moment = 0, loaded = false;
    for (const r of robots) {
      if (!this.supported(r)) continue;
      loaded = true;
      moment += r.mass * (r.body.translation().z - this.cz);
    }
    // A robot that is on the platform and not being driven holds its place along the platform (like motors braking with
    // wheels locked). Without this it crept downhill, which made the platform tip more, so it was very hard to balance.
    for (const r of robots) {
      const mine = r.stationHold && r.stationHold.st === this;
      if (!this.supported(r) || Math.abs(r.cmd?.left ?? 0) + Math.abs(r.cmd?.right ?? 0) > 0.05) { if (mine) r.stationHold = null; continue; }
      const p = r.body.translation();
      // (if something moves the robot more than 4 cm, e.g. another robot pushes it, it just holds its new place)
      if (!mine || Math.abs(p.z - r.stationHold.z) > 0.04) { r.stationHold = { st: this, z: p.z }; continue; }
      r.body.setTranslation({ x: p.x, y: p.y, z: r.stationHold.z }, true);
      const v = r.body.linvel();
      r.body.setLinvel({ x: v.x, y: v.y, z: 0 }, true);
    }
    const S = this.S;
    this.loaded = loaded;
    const target = loaded ? Math.max(-S.maxTiltDeg, Math.min(S.maxTiltDeg, moment * S.tiltPerKgM)) : 0;
    const rate = 20 * dt;                                   // degrees per second it can move
    this.tiltDeg += Math.max(-rate, Math.min(rate, target - this.tiltDeg));
    this.#pose(false);
  }

  #pose(teleport) {
    const S = this.S, t = S.platformThickness;
    const a = this.tiltDeg * DEG;                           // + = the +z end goes down
    const q = { x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) };
    const pos = { x: this.cx, y: this.pivotY, z: this.cz };
    if (teleport) { this.platform.setTranslation(pos, true); this.platform.setRotation(q, true); }
    else { this.platform.setNextKinematicTranslation(pos); this.platform.setNextKinematicRotation(q); }
    this.pose = { a, q };
    for (const f of this.flaps) {
      // Hinge = top surface at this end of the platform.
      const hz = f.side * S.platformZ / 2;
      const hingeY = this.pivotY + (t / 2) * Math.cos(a) - hz * Math.sin(a);
      const hingeZ = this.cz + (t / 2) * Math.sin(a) + hz * Math.cos(a);
      const drop = Math.max(0.001, hingeY - S.rampEndHeight);
      const alpha = Math.asin(Math.min(1, drop / this.flapLen));   // slope below horizontal
      const footZ = hingeZ + f.side * this.flapLen * Math.cos(alpha);
      const fa = f.side > 0 ? alpha : -alpha;                       // rotation about x
      const midY = (hingeY + S.rampEndHeight) / 2 - (t / 2) * Math.cos(fa);
      const midZ = (hingeZ + footZ) / 2 - (t / 2) * Math.sin(fa);
      const fq = { x: Math.sin(fa / 2), y: 0, z: 0, w: Math.cos(fa / 2) };
      const fp = { x: this.cx, y: midY, z: midZ };
      if (teleport) { f.body.setTranslation(fp, true); f.body.setRotation(fq, true); }
      else { f.body.setNextKinematicTranslation(fp); f.body.setNextKinematicRotation(fq); }
      f.pose = { p: fp, q: fq };
    }
  }

  sync() {
    // Glow colour: Squad colour, green while a robot is on it and it is level; gentle pulse.
    const lit = this.loaded && this.level;
    const tint = lit ? GREEN : this.baseColor;
    this.core.color.copy(tint); this.halo.color.copy(tint);
    this.halo.opacity = 0.2 + 0.1 * Math.sin(performance.now() / 350 + (this.squad === 'red' ? 0 : 1.6));
    const { q } = this.pose;
    this.platformMesh.position.set(this.cx, this.pivotY, this.cz);
    this.platformMesh.quaternion.set(q.x, q.y, q.z, q.w);
    for (const f of this.flaps) {
      f.mesh.position.set(f.pose.p.x, f.pose.p.y, f.pose.p.z);
      f.mesh.quaternion.set(f.pose.q.x, f.pose.q.y, f.pose.q.z, f.pose.q.w);
    }
  }
}

export function buildElements(args) { return new Elements(args); }
