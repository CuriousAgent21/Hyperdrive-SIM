// src/game/bot.js
// A computer driver for one robot (Stage 3). It is RULE-BASED, not clever: it follows a simple plan
//   find one of its own rings -> drive to it with the arm down and claw open -> close -> lift
//   -> carry it to a pole that needs it (Star Map order on Star Poles, otherwise a High Pole, otherwise
//      the Drop Zone) -> line up -> let go -> back off -> repeat
//   and in LEVEL UP (last 30 s) it drives onto its Space Station.
// It uses the same controls as you (left/right wheels, arm up/down, claw open/close), nothing more.

import * as THREE from 'three';
import { PHYSICS } from '../../config/physics.js';
import { FIELD } from '../../config/field.js';
import { MATCH } from '../../config/rules.js';
import { BOT } from '../../config/bots.js';
import { poleOfRing } from './scoring.js';
import { INNER, inSourceZone, inDropZone, stationCentre, circleInside } from './geometry.js';

const DEG = Math.PI / 180;
const L = Math.hypot(PHYSICS.arm.linkEndUp, PHYSICS.arm.linkEndForward);
const SIN52 = Math.sin(Math.atan2(PHYSICS.arm.linkEndUp, PHYSICS.arm.linkEndForward));
const GRAB_H0 = PHYSICS.claw.grabPointCad[1];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const other = (s) => (s === 'red' ? 'blue' : 'red');

// Arm angle that puts the middle of the claw at height h above the robot's base.
export function armForHeight(h) {
  const s = (h - GRAB_H0) / L + SIN52;
  return clamp(Math.asin(clamp(s, -1, 1)) / DEG, PHYSICS.arm.minDeg, PHYSICS.arm.maxDeg);
}

export class Bot {
  constructor(robot, match) {
    this.robot = robot;
    this.match = match;
    this.state = 'seek';
    this.t = 0;              // time in this state
    this.target = null;      // ring or pole
    this.blacklist = new Map();
    this.stuck = 0;
    this.unstick = 0;
    this.gp = new THREE.Vector3();
    this.note = '';
    robot.setSpeedScale(BOT.speedPercent);
  }

  set(state, target = this.target) { this.state = state; this.t = 0; this.target = target; this.final = false; this.aim = null; }

  // ---------- small driving helpers ----------
  pose() { const p = this.robot.body.translation(); return { x: p.x, z: p.z, yaw: this.robot.yaw() }; }
  forwardOf(yaw) { return { x: Math.sin(yaw), z: Math.cos(yaw) }; }
  grab() { return this.robot.grabWorld(this.gp); }
  reach() { const p = this.pose(), g = this.grab(), f = this.forwardOf(p.yaw); return (g.x - p.x) * f.x + (g.z - p.z) * f.z; }

  // Drive toward a point. Returns the heading error (rad) and distance (m).
  steer(tx, tz, speed = 1, { avoid = true, ignore = null, polesOff = false } = {}) {
    const p = this.pose();
    let dx = tx - p.x, dz = tz - p.z;
    const dist = Math.hypot(dx, dz);
    if (avoid) {
      // push away from other robots and poles that are not the target
      let ax = 0, az = 0;
      for (const r of this.match.robots) {
        if (r === this.robot) continue;
        const q = r.body.translation(); const ox = p.x - q.x, oz = p.z - q.z; const d = Math.hypot(ox, oz);
        if (d < 0.75 && d > 1e-3) { const w = (0.75 - d) / 0.75; ax += (ox / d) * w * 1.6; az += (oz / d) * w * 1.6; }
      }
      for (const pole of this.match.elements.poles) {
        if (pole === ignore || polesOff) continue;
        const ox = p.x - pole.x, oz = p.z - pole.z; const d = Math.hypot(ox, oz);
        if (d < 0.32 && d > 1e-3 && dist > 0.25) { const w = (0.32 - d) / 0.32; ax += (ox / d) * w; az += (oz / d) * w; }
      }
      const n = dist || 1;
      dx = dx / n + ax; dz = dz / n + az;
    }
    const err = wrap(Math.atan2(dx, dz) - p.yaw);
    const turn = clamp(err * 2.2, -1, 1);
    let fwd = speed * Math.max(0, Math.cos(err)) ** 2;
    if (Math.abs(err) > 0.9) fwd = 0;
    this.drive(fwd, turn);
    return { err, dist };
  }

  // Follow a planned route to (tx, tz) around poles, Vaults and Space Stations. Returns the straight-line distance.
  navigate(tx, tz, speed = 1, { ignorePole = null } = {}) {
    const p = this.pose();
    const d = Math.hypot(tx - p.x, tz - p.z);
    const goalMoved = !this.goal || Math.hypot(this.goal.x - tx, this.goal.z - tz) > 0.05;
    this.replan = (this.replan || 0) - 1 / 60;
    if (goalMoved || this.replan <= 0 || !this.path) {
      const robots = this.match.robots.filter((r) => r !== this.robot).map((r) => r.body.translation());
      const avoidRings = this.match.elements.rings.filter((g) => g.squad !== this.robot.squad && g.state === 'floor' && g.body.translation().y < 0.05).map((g) => g.body.translation());
      this.path = this.match.planner.route(p.x, p.z, tx, tz, { robots, ignorePole, avoidRings, squad: this.robot.squad })
        || this.match.planner.route(p.x, p.z, tx, tz, { robots, ignorePole }) || [{ x: tx, z: tz }];
      this.goal = { x: tx, z: tz }; this.replan = 0.7 * 60;
      while (this.path.length > 1 && Math.hypot(this.path[0].x - p.x, this.path[0].z - p.z) < 0.1) this.path.shift();
    }
    let wp = this.path[0];
    while (this.path.length > 1 && Math.hypot(wp.x - p.x, wp.z - p.z) < 0.12) { this.path.shift(); wp = this.path[0]; }
    const last = this.path.length === 1;
    this.steer(wp.x, wp.z, last ? Math.min(speed, Math.max(0.25, d * 1.5)) : speed, { avoid: true, ignore: ignorePole, polesOff: true });
    return d;
  }

  // Where to stand so the claw can come straight at a ring (rings near a wall must be faced square-on).
  ringStandoff(t) {
    const p = this.pose();
    const reachDown = 0.227, R = reachDown + 0.22;
    let best = null, bestD = Infinity;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dirx = Math.sin(a), dirz = Math.cos(a);                   // robot faces this way when grabbing
      const cx = t.x - dirx * reachDown, cz = t.z - dirz * reachDown;  // robot centre when the claw is on the ring
      const corners = [[0.215, 0.16], [-0.215, 0.16], [0.215, -0.16], [-0.215, -0.16]].map(([u, w]) =>
        ({ x: cx + u * Math.cos(a) + w * dirx, z: cz - u * Math.sin(a) + w * dirz }));
      if (corners.some((q) => Math.max(Math.abs(q.x), Math.abs(q.z)) > INNER - 0.01)) continue;
      const sx = t.x - dirx * R, sz = t.z - dirz * R;
      if (Math.max(Math.abs(sx), Math.abs(sz)) > INNER - 0.24) continue;
      if (this.match.elements.poles.some((q) => Math.hypot(q.x - cx, q.z - cz) < 0.3 || Math.hypot(q.x - sx, q.z - sz) < 0.3)) continue;
      const opp = this.match.elements.rings.filter((o) => o.squad !== this.robot.squad && o.state === 'floor');
      const hitsOpp = opp.some((o) => { const q = o.body.translation(); return Math.hypot(q.x - cx, q.z - cz) < 0.29 || Math.hypot(q.x - sx, q.z - sz) < 0.29; });
      const d = Math.hypot(sx - p.x, sz - p.z) + (hitsOpp ? 3 : 0);
      if (d < bestD) { bestD = d; best = { x: sx, z: sz }; }
    }
    return best || { x: t.x, z: t.z, bad: true };
  }

  // A free spot to stand in front of a pole so the claw is over it: on the side facing us, away from other poles.
  standoff(pole, extra = 0.22) {
    const p = this.pose();
    const R = this.reach() + extra;
    let best = null, bestD = Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = pole.x + Math.sin(a) * R, z = pole.z + Math.cos(a) * R;
      if (Math.max(Math.abs(x), Math.abs(z)) > INNER - 0.3) continue;
      const clash = this.match.elements.poles.some((q) => q !== pole && Math.hypot(q.x - x, q.z - z) < 0.36)
        || Object.values(this.match.elements.vaults).some((v) => Math.hypot(v.x - x, v.z - z) < 0.36);
      if (clash) continue;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestD) { bestD = d; best = { x, z }; }
    }
    return best || { x: pole.x - Math.sin(p.yaw) * R, z: pole.z - Math.cos(p.yaw) * R };
  }

  // Turn on the spot to face a direction.
  face(yaw) { const err = wrap(yaw - this.pose().yaw); this.drive(0, clamp(err * 2.5, -0.8, 0.8)); return err; }

  drive(fwd, turn) { this.cmd = { left: clamp(fwd - turn, -1, 1), right: clamp(fwd + turn, -1, 1) }; }
  arm(deg) { const d = deg - this.robot.armDeg; this.armDir = Math.abs(d) < 1.5 ? 0 : Math.sign(d); return Math.abs(d) < 2; }

  // ---------- choosing ----------
  starburst() { return this.match.starburst[this.robot.squad].active; }

  // Bot Squads use their Payloads: robot 1 right away, robot 2 once robot 1's Payload is scored.
  // Easy bots don't run this play at all; Medium and Hard both do.
  wantsPayload() {
    const r = this.robot, m = this.match;
    if (!BOT.payloadFirst) return false;
    if (this.payloadGaveUp || m.humanSquads.has(r.squad) || !r.payload || r.payload.state !== 'reserve') return false;
    if (m.timer.remaining < 45) return false;
    if (r.slot === 0) return true;
    return m.score[r.squad].payloadScored;
  }

  pickRing() {
    const sq = this.robot.squad, p = this.pose();
    let best = null, bestCost = Infinity;
    const now = this.match.time;
    for (const r of this.match.elements.rings) {
      if (r.squad !== sq || r.state !== 'floor') continue;
      if (r.kind === 'gold' && !this.starburst()) continue;
      if ((this.blacklist.get(r) || 0) > now) continue;
      if (this.match.bots.some((b) => b !== this && b.target === r)) continue;
      const t = r.body.translation();
      if (t.y > 0.2 || poleOfRing(r, this.match.elements.poles)) continue;
      if (inDropZone(sq, t.x, t.z) && r.kind !== 'gold') continue;          // already scored there
      if (inSourceZone(other(sq), t.x, t.z)) continue;
      const st = this.match.elements.stations;
      if (Object.values(st).some((s) => Math.abs(t.x - s.cx) < 0.36 && Math.abs(t.z - s.cz) < 0.75)) continue;
      const crowded = this.match.elements.rings.some((o) => o.squad !== sq && o.state === 'floor' && Math.hypot(o.body.translation().x - t.x, o.body.translation().z - t.z) < 0.3);
      const cost = Math.hypot(t.x - p.x, t.z - p.z) + (r.kind === 'gold' ? -0.8 - t.y * 3 : 0) + (crowded ? 1.5 : 0);
      if (cost < bestCost) { bestCost = cost; best = r; }
    }
    return best;
  }

  // Where should the ring we hold go?
  pickPole(ring) {
    const { elements, starMap } = this.match;
    const sq = this.robot.squad, p = this.pose();
    const isGold = ring.kind === 'gold';
    const onPole = new Map();
    for (const r of elements.rings) { const pole = poleOfRing(r, elements.poles); if (pole) onPole.set(pole, [...(onPole.get(pole) || []), r]); }
    const busy = (pole) => this.match.bots.some((b) => b !== this && b.target === pole);
    const dist = (pole) => Math.hypot(pole.x - p.x, pole.z - p.z);
    let best = null, bestCost = Infinity;
    for (const pole of elements.poles) {
      if (pole.squad !== sq || busy(pole)) continue;
      const rings = (onPole.get(pole) || []).sort((a, b) => a.body.translation().y - b.body.translation().y);
      if (rings.length >= pole.capacity) continue;
      let cost = Infinity;
      if (pole.kind === 'starPole') {
        const prefixOk = rings.every((r, i) => (r.kind === 'gold' ? 'gold' : 'squad') === starMap[i] && r.squad === sq);
        const next = starMap[rings.length];
        if (prefixOk && next === (isGold ? 'gold' : 'squad')) cost = dist(pole) - (isGold ? 3 : 0.4);
      } else if (pole.kind === 'highPole' && !isGold) {
        cost = dist(pole);
      }
      if (cost < bestCost) { bestCost = cost; best = pole; }
    }
    return best;   // null = take it to the Drop Zone
  }

  // ---------- every physics step ----------
  update(dt) {
    const r = this.robot, m = this.match;
    this.t += dt;
    this.cmd = { left: 0, right: 0 };
    this.armDir = 0;
    if (r.disabled) { r.setDrive(0, 0, dt); r.setManipulator(0, 0, dt); return; }

    // LEVEL UP: go to the Space Station (drop whatever is in the claw on the way)
    if (m.timer.remaining <= MATCH.levelUpSeconds - BOT.dockStartsAfterLevelUp && !['dock', 'docked'].includes(this.state)) {
      if (r.claw.held) r.setClaw(false);
      this.set('dock', null);
    }

    if (this.unstick > 0) {
      this.unstick -= dt;
      this.drive(-0.6, this.unstickTurn);
    } else {
      this.#think(dt);
      // stuck? (trying to drive but not moving)
      const v = r.body.linvel();
      const trying = Math.abs(this.cmd.left + this.cmd.right) / 2 > 0.3;
      this.stuck = trying && Math.hypot(v.x, v.z) < 0.03 ? this.stuck + dt : 0;
      if (this.stuck > 1.0 && this.state !== 'place') { this.path = null; if (this.target && this.state === 'approach') this.blacklist.set(this.target, this.match.time + 3); this.unstick = 0.6; this.unstickTurn = Math.random() < 0.5 ? -0.5 : 0.5; this.stuck = 0; }
    }
    r.setDrive(this.cmd.left, this.cmd.right, dt);
    r.setManipulator(this.armDir, 0, dt);
  }

  #think(dt) {
    const r = this.robot, m = this.match, claw = r.claw;
    switch (this.state) {
      case 'seek': {
        if (claw.held) { this.set('lift', claw.held); break; }
        if (this.wantsPayload()) { this.set('getPayload', null); break; }
        r.setClaw(false);
        this.arm(PHYSICS.arm.startDeg);
        const ring = this.pickRing();
        if (ring) { this.set('approach', ring); break; }
        // nothing to do: wait near our Source Zone for the Human Player
        const [cx, cz] = FIELD.squads[r.squad].sourceCorner;
        const wx = cx * (INNER - 0.75), wz = cz * (INNER - 0.75);
        const dist = this.navigate(wx, wz, 0.6);
        if (dist < 0.15) this.drive(0, 0);
        this.note = 'waiting for rings';
        break;
      }
      case 'approach': {
        const ring = this.target;
        if (claw.held) { this.set('lift', claw.held); break; }
        if (!ring || ring.state !== 'floor' || this.t > 12) { if (ring) this.blacklist.set(ring, m.time + 6); this.set('seek', null); break; }
        r.setClaw(false);
        const t = ring.body.translation(), p = this.pose(), g = this.grab();
        const dRing = Math.hypot(t.x - p.x, t.z - p.z);
        const armNeed = armForHeight(t.y - r.baseHeight());
        const dg = Math.hypot(t.x - g.x, t.z - g.z);
        if (!this.aim || this.t < 0.05) this.aim = this.ringStandoff(t);
        if (dRing > this.reach() + 0.35 && !this.final) {   // far: follow the route to a spot in front of the ring
          this.arm(dRing < 0.9 ? armNeed : PHYSICS.arm.startDeg);   // start lowering the arm on the way in
          if (this.aim.bad) { this.blacklist.set(ring, m.time + 8); this.set('seek', null); break; }
          const d = this.navigate(this.aim.x, this.aim.z, 1);
          if (d < 0.1) this.final = true;
          break;
        }
        this.final = true;
        this.arm(armNeed);
        const f = this.forwardOf(p.yaw);
        const ahead = (t.x - g.x) * f.x + (t.z - g.z) * f.z;
        const lateral = (t.x - g.x) * f.z - (t.z - g.z) * f.x;
        if (Math.abs(ahead) < 0.012 && Math.abs(lateral) < 0.02 && r.clawDeg <= PHYSICS.claw.openDeg + 1 && Math.abs(r.armDeg - armNeed) < 3) {
          this.drive(0, 0); this.set('grip', ring); break;
        }
        if (ahead < 0.06 && Math.abs(lateral) > 0.02) { this.drive(-0.3, 0); break; }           // off to one side: back up and line up again
        const err = wrap(Math.atan2(t.x - p.x, t.z - p.z) - p.yaw);
        if (Math.abs(r.armDeg - armNeed) > 6) { this.drive(0, clamp(err * 2.5, -0.6, 0.6)); break; }  // wait for the arm
        if (ahead < -0.015) { this.drive(-0.35, 0); break; }                                          // went past it
        if (Math.abs(err) > 0.12) { this.drive(0, clamp(err * 2.5, -0.6, 0.6)); break; }
        this.drive(clamp(ahead * 3.5, 0.12, 0.8), clamp(err * 2.5, -0.4, 0.4));
        this.note = 'going for a ring';
        break;
      }
      case 'grip': {
        r.setClaw(true);
        this.drive(0, 0);
        if (claw.held) { this.set('lift', claw.held); break; }
        if (r.clawDeg >= PHYSICS.claw.closeDeg - 0.5 || this.t > 1.5) {   // closed on nothing
          this.blacklist.set(this.target, m.time + 2);
          r.setClaw(false); this.set('backoff', null);
        }
        break;
      }
      case 'lift': {
        if (!claw.held) { this.set('seek', null); break; }
        const pole = this.pickPole(claw.held);
        const up = this.arm(pole ? this.placeArm(pole) : PHYSICS.arm.startDeg);
        this.drive(0, 0);
        if (up || this.t > 1.5) this.set(pole ? 'carry' : 'carryDrop', pole);
        break;
      }
      case 'carry': {
        const pole = this.target;
        if (!claw.held) { this.set('seek', null); break; }
        this.arm(this.placeArm(pole));
        const p = this.pose();
        const st = this.standoff(pole);
        const d = this.navigate(st.x, st.z, 1, { ignorePole: pole });
        if (d < 0.08) { this.set('place', pole); break; }
        this.note = `carrying to ${pole.kind}`;
        if (this.t > 15) this.set('carryDrop', null);
        break;
      }
      case 'place': {
        const pole = this.target;
        if (!claw.held) { this.set('backoff', null); break; }
        const ok = this.arm(this.placeArm(pole));
        const g = this.grab(), p = this.pose();
        const dg = Math.hypot(pole.x - g.x, pole.z - g.z);
        const f = this.forwardOf(p.yaw);
        const ahead = (pole.x - g.x) * f.x + (pole.z - g.z) * f.z;         // + = pole still in front of the claw
        const side = (pole.x - g.x) * f.z - (pole.z - g.z) * f.x;
        const err = wrap(Math.atan2(pole.x - p.x, pole.z - p.z) - p.yaw);
        if (dg < 0.007 && ok) { this.drive(0, 0); r.setClaw(false); this.set('release', pole); break; }
        if (Math.abs(err) > 0.06) { this.drive(ahead < 0 ? -0.15 : 0, clamp(err * 2.5, -0.5, 0.5)); }
        else this.drive(clamp(ahead * 3, -0.25, 0.25), clamp(err * 2.5, -0.4, 0.4));
        if (this.t > 7) {                         // could not line up: let go anyway if close, else give up
          if (dg < 0.012) { r.setClaw(false); this.set('release', pole); } else this.set('carryDrop', null);
        }
        void side;
        break;
      }
      case 'release': {
        r.setClaw(false);
        this.drive(0, 0);
        if (!claw.held && this.t > 0.25) this.set('backoff', null);
        break;
      }
      case 'backoff': {
        this.drive(-0.5, 0);
        if (this.t > 0.6) this.set('seek', null);
        break;
      }
      case 'carryDrop': {
        // take the ring to the Drop Zone and put it down
        if (!claw.held) { this.set('seek', null); break; }
        const [cx, cz] = FIELD.squads[r.squad].dropCorner;
        const leg = FIELD.dropZone.leg;
        const tx = cx * (INNER - leg / 3), tz = cz * (INNER - leg / 3);
        const g = this.grab();
        const dg = Math.hypot(tx - g.x, tz - g.z);
        this.arm(dg < 0.5 ? PHYSICS.arm.minDeg : PHYSICS.arm.startDeg);
        const dist = dg > 0.5 ? this.navigate(tx, tz, 1) : this.steer(tx, tz, clamp(dg * 2, 0.2, 1), { avoid: false }).dist;
        if (dg < 0.06 || (dist < 0.35 && inDropZone(r.squad, g.x, g.z) && this.t > 3)) {
          this.drive(0, 0);
          if (r.armDeg <= PHYSICS.arm.minDeg + 2) { r.setClaw(false); this.set('release', null); }
        }
        this.note = 'to the Drop Zone';
        break;
      }
      case 'getPayload': {
        // drive into our Source Zone and wait for the Human Player to put the Payload in the Cargo Bay
        if (r.cargo) { this.set('deliverPayload', null); break; }
        const [sx, sz] = FIELD.squads[r.squad].sourceCorner;
        const d = this.navigate(sx * (INNER - 0.33), sz * (INNER - 0.33), 0.8);
        if (d < 0.06) this.drive(0, 0);
        this.note = 'getting the Payload';
        if (this.t > 14) { this.payloadGaveUp = true; this.set('seek', null); }
        break;
      }
      case 'deliverPayload': {
        // stage outside our Drop Zone corner, turn so the back faces the corner, then reverse in and tip it out
        if (!r.cargo) { this.set('seek', null); break; }
        const [dx, dz] = FIELD.squads[r.squad].dropCorner;
        const yawOut = Math.atan2(-dx, -dz);
        const p = this.pose();
        const u = INNER - dx * p.x, w = INNER - dz * p.z;
        if (!this.reversing) {
          const d = this.navigate(dx * (INNER - 0.8), dz * (INNER - 0.8), 1);
          if (d < 0.08) { const err = this.face(yawOut); if (Math.abs(err) < 0.05) { this.reversing = true; this.revT = 0; } }
        } else {
          this.revT += dt;
          const err = wrap(yawOut - p.yaw);
          const along = (u - BOT.payloadDropAt + (w - BOT.payloadDropAt)) / 2;
          // where the Payload will land (about 0.31 m behind the robot centre)
          const lx = p.x - Math.sin(p.yaw) * 0.31, lz = p.z - Math.cos(p.yaw) * 0.31;
          const willScore = circleInside((x, z) => inDropZone(r.squad, x, z), lx, lz, FIELD.payload.size * 0.75);
          if (along > 0.01 && this.revT < 6) this.drive(-clamp(along * 2 + 0.15, 0.2, 0.5), clamp(err * 2.5, -0.4, 0.4));
          else if (willScore) { this.drive(0, 0); r.dumpCargo(); this.set('dumpWait', null); }
          else { this.reversing = false; this.path = null; this.drive(0.4, 0); }   // blocked or off line: go round again
        }
        if (this.t > 30) { this.payloadGaveUp = true; this.set('seek', null); }   // keep it in the bay, score rings instead
        this.note = 'Payload to the Drop Zone';
        break;
      }
      case 'dumpWait': {
        this.drive(0, 0);
        this.reversing = false;
        if (this.t > 1.2) { this.drive(0.5, 0); if (this.t > 1.8) this.set('seek', null); }
        break;
      }
      case 'dock': {
        // Approach along z from our end of the station, then drive up the ramp to the middle.
        const st = m.elements.stations[r.squad];
        const c = stationCentre(r.squad);
        const end = this.robot.slot === 0 ? -1 : 1;
        const partner = m.bots.find((b) => b !== this && b.robot.squad === r.squad);
        const goal = partner || m.robots.some((o) => o !== r && o.squad === r.squad && st.supported(o)) ? end * 0.17 : 0;
        const outZ = c.z + end * (FIELD.spaceStation.platformZ / 2 + FIELD.spaceStation.rampLength + 0.5);
        this.arm(PHYSICS.arm.startDeg);
        const p = this.pose();
        const lined = Math.abs(p.x - c.x) < 0.04 && Math.abs(wrap(p.yaw - (end < 0 ? 0 : Math.PI))) < 0.08;
        if (!this.lined && (!lined || Math.abs(p.z - outZ) > 0.25)) {
          const far = Math.abs(p.z - outZ) > 0.12 || Math.abs(p.x - c.x) > 0.05;
          if (far) this.navigate(c.x, outZ, 0.8);
          else this.face(end < 0 ? 0 : Math.PI);
          if (!far && Math.abs(wrap(p.yaw - (end < 0 ? 0 : Math.PI))) < 0.05) this.lined = true;
        } else {
          this.lined = true;
          const dz = (goal - (p.z - c.z)) * -end;    // distance still to go, toward the middle
          const err = wrap(Math.atan2(c.x - p.x + 0 * dz, -end) - p.yaw);
          if (dz > 0.01) this.drive(clamp(dz * 2 + 0.25, 0.3, 1), clamp(err * 1.5 + (c.x - p.x) * 0, -0.3, 0.3));
          else { this.drive(0, 0); this.set('docked', null); }
        }
        this.note = 'LEVEL UP: docking';
        break;
      }
      case 'docked': {
        this.drive(0, 0);
        this.arm(PHYSICS.arm.startDeg);
        // BALANCE: one robot per Squad shuffles toward the high end until the platform is level.
        // Only Hard bots actively chase this (it's the tricky end-game move); Easy and Medium just park.
        const st = m.elements.stations[r.squad];
        const leader = !m.bots.some((b) => b !== this && b.robot.squad === r.squad && b.state === 'docked' && b.robot.slot < r.slot);
        if (BOT.doubleBalance && leader && st.supported(r) && !st.level) {
          const towardPlusZ = st.tiltDeg < 0;                       // -z end is down: move toward +z
          const facingPlusZ = Math.cos(this.pose().yaw) > 0;
          this.drive((towardPlusZ === facingPlusZ ? 1 : -1) * 0.18, 0);
        }
        this.note = 'on the Space Station';
        break;
      }
    }
  }

  // Arm angle so the ring's bottom clears the top of the pole (and the rings already on it).
  placeArm(pole) {
    const need = pole.topY + FIELD.core.thickness / 2 + BOT.clearance - this.robot.baseHeight();
    return Math.max(armForHeight(need), 20);
  }
}
