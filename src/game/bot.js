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
import { alignedPole } from './assist.js';
import { rightOfWay, goesFirst, inOwnVault } from './rightOfWay.js';
import { INNER, inSourceZone, inDropZone, stationCentre, stationRects, circleInside } from './geometry.js';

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
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      for (const r of this.match.robots) {
        if (r === this.robot) continue;
        const q = r.body.translation(); const ox = p.x - q.x, oz = p.z - q.z; const d = Math.hypot(ox, oz);
        // a robot a PERSON drives gets more room and a firmer push (people can't be expected to dodge a bot)
        const person = !r.bot, range = person ? BOT.humanSpace : 0.75;
        // going first? then lean away from the other robot much less, so it drives on instead of dancing
        const first = BOT.rightOfWay.on && goesFirst(this.robot, r);
        const gain = (person ? 2.0 : 1.6) * (first ? BOT.rightOfWay.winnerPush : 1);
        if (d < range && d > 1e-3) { const w = (range - d) / range; ax += (ox / d) * w * gain; az += (oz / d) * w * gain; }
        // slow down when another robot is right ahead, so a bot never rams (and never shoves a person's robot)
        const along = -(ox * fx + oz * fz), side = Math.abs(ox * fz - oz * fx);
        if (BOT.slowNearRobots && (person || r.squad !== this.robot.squad) && along > 0 && along < 1.0 && side < 0.35) speed = Math.min(speed, 0.5);
      }
      for (const pole of this.match.elements.poles) {
        if (pole === ignore || polesOff) continue;
        const ox = p.x - pole.x, oz = p.z - pole.z; const d = Math.hypot(ox, oz);
        if (d < 0.32 && d > 1e-3 && dist > 0.25) { const w = (0.32 - d) / 0.32; ax += (ox / d) * w; az += (oz / d) * w; }
      }
      if (this.keepingAway()) {               // gently push away from both Space Stations until LEVEL UP
        for (const sq of ['red', 'blue']) {
          const rc = stationRects(sq).whole, m = 0.22 + BOT.stationKeepOut;    // robot half-width is 0.206: push away just before touching
          const ox = Math.max(rc.x0 - p.x, 0, p.x - rc.x1), oz = Math.max(rc.z0 - p.z, 0, p.z - rc.z1);
          const d = Math.hypot(ox, oz);
          if (d < m) {
            // direction from the station's nearest point to the robot (straight out of it if the robot is inside)
            const nx = Math.min(Math.max(p.x, rc.x0), rc.x1), nz = Math.min(Math.max(p.z, rc.z0), rc.z1);
            const vx = p.x - nx, vz = p.z - nz, vd = Math.hypot(vx, vz) || 1;
            const w = (m - d) / m;
            ax += (vx / vd) * w * 1.6; az += (vz / vd) * w * 1.6;
          }
        }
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

  // Rule G4.18: never drive, forwards or backwards, into an opponent that is in its own Vault Zone. Turning is still allowed.
  #vaultGuard() {
    const fwd = (this.cmd.left + this.cmd.right) / 2;
    if (!fwd) return;
    const p = this.pose();
    for (const o of this.match.robots) {
      if (o.squad === this.robot.squad || !inOwnVault(o)) continue;
      const q = o.body.translation(), dx = q.x - p.x, dz = q.z - p.z;
      if (Math.hypot(dx, dz) > BOT.vaultGuard) continue;
      if (fwd * (Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz) <= 0) continue;    // driving away from it: fine
      this.drive(0, (this.cmd.right - this.cmd.left) / 2);
      this.note = 'staying off a protected robot';
      return;
    }
  }

  // Drive a short way to a clear spot. Backs up if the spot is behind, so it does not have to turn right round.
  #moveAside({ x, z }) {
    const p = this.pose();
    let err = wrap(Math.atan2(x - p.x, z - p.z) - p.yaw);
    const back = Math.abs(err) > Math.PI / 2;
    if (back) err = wrap(err + Math.PI);
    const fwd = Math.abs(err) > 0.9 ? 0 : 0.7 * Math.cos(err);
    this.drive(back ? -fwd : fwd, clamp(err * 2.2, -1, 1));
  }

  // True until the bots are told to go to their Space Station (LEVEL UP). Before that they keep away from it.
  keepingAway() { return this.match.timer.remaining > MATCH.levelUpSeconds - BOT.dockStartsAfterLevelUp; }

  // Is (x, z) within `gap` metres of either Space Station (ramps included)?
  nearStation(x, z, gap) {
    return ['red', 'blue'].some((sq) => {
      const r = stationRects(sq).whole;
      return x > r.x0 - gap && x < r.x1 + gap && z > r.z0 - gap && z < r.z1 + gap;
    });
  }

  // Follow a planned route to (tx, tz) around poles, Vaults and Space Stations. Returns the straight-line distance.
  navigate(tx, tz, speed = 1, { ignorePole = null } = {}) {
    const p = this.pose();
    const d = Math.hypot(tx - p.x, tz - p.z);
    const stationKeepOut = this.keepingAway() ? BOT.stationKeepOut : 0;
    const goalMoved = !this.goal || Math.hypot(this.goal.x - tx, this.goal.z - tz) > 0.05;
    this.replan = (this.replan || 0) - 1 / 60;
    if (goalMoved || this.replan <= 0 || !this.path) {
      const robots = this.match.robots.filter((r) => r !== this.robot).map((r) => r.body.translation());
      const avoidRings = this.match.elements.rings.filter((g) => g.squad !== this.robot.squad && g.state === 'floor' && g.body.translation().y < 0.05).map((g) => g.body.translation());
      const poles = this.match.elements.poles;
      // extra room round poles that hold rings, but not once we are heading for the Space Station (docking needs the room)
      const ringedPoles = this.keepingAway() ? new Set(this.match.elements.rings.map((g) => poleOfRing(g, poles)).filter(Boolean)) : null;
      this.path = this.match.planner.route(p.x, p.z, tx, tz, { robots, ignorePole, avoidRings, squad: this.robot.squad, stationKeepOut, ringedPoles })
        || this.match.planner.route(p.x, p.z, tx, tz, { robots, ignorePole, stationKeepOut, ringedPoles })
        || this.match.planner.route(p.x, p.z, tx, tz, { robots, ignorePole })
        || this.match.planner.route(p.x, p.z, tx, tz, { ignorePole, stationKeepOut })   // nothing else worked: forget the other robots
        || this.match.planner.route(p.x, p.z, tx, tz, { ignorePole }) || [{ x: tx, z: tz }];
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
  ringStandoff(t, ring = null) {
    const p = this.pose();
    // a Golden CORE inside its Vault tube can only be reached through the opening: come at it from that side
    const vt = ring && ring.kind === 'gold' && this.match.elements.vaultRank(ring) >= 0 ? this.match.elements.vaults[ring.squad] : null;
    const reachDown = 0.227, R = reachDown + 0.22;
    let best = null, bestD = Infinity;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const dirx = Math.sin(a), dirz = Math.cos(a);                   // robot faces this way when grabbing
      if (vt && -dirx * vt.windowDir.x - dirz * vt.windowDir.z < 0.93) continue;   // not within about 21 degrees of straight at the opening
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
      // a loose CORE lying between here and the pole would get under the robot and stop it short
      const blocked = this.match.elements.rings.some((g) => {
        if (g.state !== 'floor') return false;
        const t = g.body.translation();
        if (t.y > 0.05 || poleOfRing(g, this.match.elements.poles)) return false;
        const along = (t.x - pole.x) * Math.sin(a) + (t.z - pole.z) * Math.cos(a);
        const side = Math.abs((t.x - pole.x) * Math.cos(a) - (t.z - pole.z) * Math.sin(a));
        return along > 0.04 && along < R + 0.18 && side < 0.19;
      });
      if (blocked) continue;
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
    if (this.payloadGaveUp || (m.humanSquads.has(r.squad) && !BOT.autoHumanPlayer) || !r.payload || r.payload.state !== 'reserve') return false;
    if (m.timer.remaining < BOT.payloadLastStart) return false;
    if (r.slot === 0 || m.humanSquads.has(r.squad)) return true;   // on a person's Squad the bot fetches its Payload right away, the person drives robot 1
    // Double Payload (both robots score their own Payload = Payload Bonus): robot 2 goes as soon as robot 1 has its Payload
    // out of the Source Zone (so they don't crowd the corner), or has given up, or it has been scored.
    if (m.score[r.squad].payloadScored) return true;
    const mate = m.bots.find((b) => b !== this && b.robot.squad === r.squad && b.robot.payload);
    if (!mate) return true;
    return (mate.robot.payload.state !== 'reserve' && mate.state !== 'getPayload') || mate.payloadGaveUp;
  }

  pickRing() {
    const sq = this.robot.squad, p = this.pose();
    let best = null, bestCost = Infinity;
    const now = this.match.time;
    for (const r of this.match.elements.rings) {
      if (r.squad !== sq || r.state !== 'floor') continue;
      if (r.kind === 'gold' && !this.starburst()) continue;
      if (this.match.elements.vaultRank(r) >= FIELD.vault.windowRings) continue;   // deeper in the Vault tube: not reachable yet, it drops down when the ones below are taken
      if ((this.blacklist.get(r) || 0) > now) continue;
      if (this.match.bots.some((b) => b !== this && b.target === r)) continue;
      const t = r.body.translation();
      if (t.y > 0.2 || poleOfRing(r, this.match.elements.poles)) continue;
      if (inDropZone(sq, t.x, t.z) && r.kind !== 'gold') continue;          // already scored there
      if (inSourceZone(other(sq), t.x, t.z)) continue;
      const st = this.match.elements.stations;
      if (Object.values(st).some((s) => Math.abs(t.x - s.cx) < 0.36 && Math.abs(t.z - s.cz) < 0.75)) continue;
      if (this.keepingAway() && this.nearStation(t.x, t.z, 0.24)) continue;   // too close to a Space Station before LEVEL UP
      const crowded = this.match.elements.rings.some((o) => o.squad !== sq && o.state === 'floor' && Math.hypot(o.body.translation().x - t.x, o.body.translation().z - t.z) < 0.3);
      const cost = Math.hypot(t.x - p.x, t.z - p.z) + (r.kind === 'gold' ? -0.8 - t.y * 3 : 0) + (crowded ? 1.5 : 0);
      if (cost < bestCost) { bestCost = cost; best = r; }
    }
    return best;
  }

  // A random aiming error for one placement (bell-shaped, BOT.errorMm wide in x and in z).
  sampleMiss() {
    if (!BOT.errorMm) return { x: 0, z: 0 };
    const size = (BOT.errorMm / 1000) * Math.sqrt(-2 * Math.log(1 - Math.random()));
    const a = Math.random() * Math.PI * 2;
    return { x: Math.cos(a) * size, z: Math.sin(a) * size };
  }

  // Where should the ring we hold go?
  pickPole(ring) {
    if (BOT.route === 'drop') return null;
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
      if (BOT.route === 'high' && pole.kind !== 'highPole') continue;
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
      this.dockEnd = null; this.lined = false;
      this.set('dock', null);
    }

    // Give way: standing still right next to a person's robot for a while -> back off and go round.
    if (!['dock', 'docked'].includes(this.state)) {
      const mp = this.pose(), v0 = r.body.linvel();
      const person = m.robots.find((o) => o !== r && !o.bot && Math.hypot(o.body.translation().x - mp.x, o.body.translation().z - mp.z) < 0.8);
      this.nearIdle = person && Math.hypot(v0.x, v0.z) < 0.06 ? (this.nearIdle || 0) + dt : 0;
      if (this.nearIdle > BOT.giveWayAfter) { const q = person.body.translation(); this.giveWay = 1.5; this.giveFrom = { x: q.x, z: q.z }; this.nearIdle = 0; this.path = null; }
    }
    if (this.giveWay > 0) {
      this.giveWay -= dt;
      const gp = this.pose();
      const ux = gp.x - this.giveFrom.x, uz = gp.z - this.giveFrom.z, un = Math.hypot(ux, uz) || 1;
      this.steer(gp.x + (ux / un) * 0.8, gp.z + (uz / un) * 0.8, 0.6, { avoid: false });
      this.note = 'giving way';
    } else if (this.unstick > 0) {
      this.unstick -= dt;
      this.drive(-0.6, this.unstickTurn);
    } else {
      this.#think(dt);
      // right of way: a robot with a more important job is coming, so let it pass
      const row = rightOfWay(this);
      if (row?.wait) { this.drive(0, 0); this.note = 'waiting to let a robot pass'; }
      else if (row?.moveTo) { this.#moveAside(row.moveTo); this.note = 'making way'; }
      // stuck? (trying to drive but not moving)
      const v = r.body.linvel();
      const trying = Math.abs(this.cmd.left + this.cmd.right) / 2 > 0.3;
      this.stuck = trying && Math.hypot(v.x, v.z) < 0.03 ? this.stuck + dt : 0;
      // ...and by progress: trying to drive for 1.5 s but moved less than 5 cm (two robots pushing against each other jitter, so their speed is never exactly 0)
      if (trying && this.state !== 'place' && this.state !== 'docked') {
        const pp = this.pose();
        this.progT = (this.progT || 0) + dt;
        if (!this.progPos) this.progPos = { x: pp.x, z: pp.z };
        if (this.progT >= 1.5) {
          if (Math.hypot(pp.x - this.progPos.x, pp.z - this.progPos.z) < 0.05) this.stuck = 1.1;
          this.progT = 0; this.progPos = null;
        }
      } else { this.progT = 0; this.progPos = null; }
      if (this.stuck > 1.0 && this.state !== 'place') { this.path = null; if (this.target && this.state === 'approach') this.blacklist.set(this.target, this.match.time + 3); this.unstick = 0.7 + 0.6 * Math.random(); this.unstickTurn = Math.random() < 0.5 ? -0.5 : 0.5; this.stuck = 0; this.progT = 0; this.progPos = null; }
    }
    this.#vaultGuard();
    // full speed to cross the field, a little slower for careful moves
    const careful = ['grip', 'place', 'release', 'deliverPayload', 'dumpWait', 'dock', 'docked'].includes(this.state) || (this.state === 'approach' && this.final);
    r.setSpeedScale(careful ? BOT.closeSpeedPercent : BOT.speedPercent);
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
        // each robot waits at its own spot (robot 2 a bit further out) so two bots don't stand in each other's way
        const wx = cx * (INNER - 0.75 - 0.6 * r.slot), wz = cz * (INNER - 0.75);
        const dist = this.navigate(wx, wz, 0.6);
        if (dist < 0.15) this.drive(0, 0);
        this.note = 'waiting for rings';
        break;
      }
      case 'approach': {
        const ring = this.target;
        if (claw.held) { this.set('lift', claw.held); break; }
        // more time when the ring is far away (a long way round the field)
        const farAway = ring ? Math.hypot(ring.body.translation().x - this.pose().x, ring.body.translation().z - this.pose().z) : 0;
        if (!ring || ring.state !== 'floor' || this.t > 12 + 8 * farAway) { if (ring) this.blacklist.set(ring, m.time + 6); this.set('seek', null); break; }
        r.setClaw(false);
        const t = ring.body.translation(), p = this.pose(), g = this.grab();
        // the ring got pushed next to a Space Station: give up on it for now (before LEVEL UP we stay away)
        if (this.keepingAway() && this.nearStation(t.x, t.z, 0.24)) { this.blacklist.set(ring, m.time + 15); this.set('seek', null); break; }
        const dRing = Math.hypot(t.x - p.x, t.z - p.z);
        const armNeed = armForHeight(t.y - r.baseHeight());
        const dg = Math.hypot(t.x - g.x, t.z - g.z);
        if (!this.aim || this.t < 0.05) this.aim = this.ringStandoff(t, ring);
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
        if (d < 0.08) { this.miss = this.sampleMiss(); this.set('place', pole); break; }
        this.note = `carrying to ${pole.kind}`;
        if (this.t > 15) this.set('carryDrop', null);
        break;
      }
      case 'place': {
        const pole = this.target;
        if (!claw.held) { this.set('backoff', null); break; }
        const ok = this.arm(this.placeArm(pole));
        const g = this.grab(), p = this.pose();
        const ax = pole.x + this.miss.x, az = pole.z + this.miss.z;        // where this bot THINKS the pole is
        const dg = Math.hypot(ax - g.x, az - g.z);
        const f = this.forwardOf(p.yaw);
        const ahead = (ax - g.x) * f.x + (az - g.z) * f.z;                 // + = aim point still in front of the claw
        const side = (ax - g.x) * f.z - (az - g.z) * f.x;
        const err = wrap(Math.atan2(ax - p.x, az - p.z) - p.yaw);
        // Open as soon as the ring would drop onto the pole (the same test that makes the pole glow green in Assist Mode)
        const q = claw.held.mesh.position;
        const green = alignedPole([pole], q.x, q.y, q.z, PHYSICS.core.placeAssist, FIELD.core.thickness / 2);
        const lv = r.body.linvel(), still = Math.hypot(lv.x, lv.z) < 0.03;   // a moving robot would carry the ring past the pole
        if (ok && ((!BOT.errorMm && green && still) || (dg < 0.007 && (!BOT.errorMm || still)))) { this.drive(0, 0); r.setClaw(false); this.set('release', pole); break; }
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
        const spread = BOT.route === 'drop';
        if (spread && this.t < 0.02) this.spot = this.dropSpot();
        const tx = spread ? this.spot.x : cx * (INNER - leg / 3), tz = spread ? this.spot.z : cz * (INNER - leg / 3);
        const g = this.grab();
        const dg = Math.hypot(tx - g.x, tz - g.z);
        this.arm(dg < 0.5 ? PHYSICS.arm.minDeg : PHYSICS.arm.startDeg);
        const dist = dg > 0.5 ? this.navigate(tx, tz, 1) : this.steer(tx, tz, clamp(dg * 2, 0.2, 1), { avoid: false }).dist;
        if (dg < (spread ? 0.03 : 0.06) || (dist < 0.35 && inDropZone(r.squad, g.x, g.z) && this.t > 3)) {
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
        if (this.t > BOT.payloadWaitSeconds || m.timer.remaining < BOT.payloadLastStart - 10) { this.payloadGaveUp = true; this.set('seek', null); }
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
          // Two Payloads must both fit in the Drop Zone: robot 1 puts its Payload near the diagonal, robot 2 shifted along the wall
          const so = r.slot === 0 ? 0 : BOT.payloadSecondOffset;
          const d = this.navigate(dx * (INNER - 0.8 - so), dz * (INNER - 0.8 + so), 1);
          if (d < 0.08) { const err = this.face(yawOut); if (Math.abs(err) < 0.05) { this.reversing = true; this.revT = 0; } }
        } else {
          this.revT += dt;
          const err = wrap(yawOut - p.yaw);
          const dropAt = BOT.payloadDropAt + (r.slot === 0 ? 0 : BOT.payloadSecondDeeper);
          const along = (u - dropAt + (w - dropAt)) / 2;
          // where the Payload will land (about 0.31 m behind the robot centre)
          const lx = p.x - Math.sin(p.yaw) * 0.31, lz = p.z - Math.cos(p.yaw) * 0.31;
          const willScore = circleInside((x, z) => inDropZone(r.squad, x, z), lx, lz, FIELD.payload.size * 0.75);
          if (along > 0.01 && this.revT < 6) this.drive(-clamp(along * 2 + 0.15, 0.2, 0.5), clamp(err * 2.5, -0.4, 0.4));
          else if (willScore) { this.drive(0, 0); r.dumpCargo(); this.set('dumpWait', null); }
          else { this.reversing = false; this.path = null; this.drive(0.4, 0); }   // blocked or off line: go round again
        }
        if (this.t > BOT.payloadDeliverSeconds) { this.payloadGaveUp = true; this.set('seek', null); }   // keep it in the bay, score rings instead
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
        // Which end of the station to come in from: the nearer one, but not the one our team-mate is using (two robots on the
        // platform come in from opposite ends). If we have been trying a long time and are still not lined up (blocked ramp end,
        // team-mate in the way), try the other end.
        if (this.dockEnd == null) {
          const near = this.pose().z < c.z ? -1 : 1;
          const mate = m.bots.find((b) => b !== this && b.robot.squad === r.squad && b.dockEnd != null);
          this.dockEnd = mate && mate.dockEnd === near ? -near : near;
        }
        if (this.t > BOT.dockRetryAfter && !this.lined && !st.supported(r)) { this.dockEnd = -this.dockEnd; this.path = null; this.t = 0; }
        const end = this.dockEnd;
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
        // not on the platform (slid off, or never got fully on): do not just sit there, go and dock again
        this.offT = st.supported(r) ? 0 : (this.offT || 0) + dt;
        if (this.offT > BOT.redockAfter) { this.offT = 0; this.lined = false; this.dockEnd = null; this.path = null; this.set('dock', null); break; }
        // the robot that shuffles to balance: the first docked robot that is really on the platform (a second robot takes over if it is not)
        const leader = !m.bots.some((b) => b !== this && b.robot.squad === r.squad && b.state === 'docked' && m.elements.stations[r.squad].supported(b.robot) && b.robot.slot < r.slot);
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

  // Where in the Drop Zone to put the next CORE down: the first free spot, deepest in the corner first.
  // Only for the 'drop' route: COREs piled on top of each other do not count, so each needs its own spot.
  dropSpot() {
    const [cx, cz] = FIELD.squads[this.robot.squad].dropCorner;
    const spots = [[0.07, 0.07], [0.07, 0.19], [0.19, 0.07], [0.07, 0.31], [0.31, 0.07], [0.19, 0.19],
      [0.07, 0.43], [0.43, 0.07], [0.19, 0.31], [0.31, 0.19]]            // metres in from the two walls
      .map(([u, w]) => ({ x: cx * (INNER - u), z: cz * (INNER - w) }));
    const things = [...this.match.elements.rings, ...this.match.elements.payloads].filter((o) => o.state === 'floor');
    return spots.find((s) => !things.some((o) => { const t = o.body.translation(); return Math.hypot(t.x - s.x, t.z - s.z) < 0.1; }))
      || spots[spots.length - 1];
  }

  // Arm angle so the ring's bottom clears the top of the pole (and the rings already on it).
  placeArm(pole) {
    const need = pole.topY + FIELD.core.thickness / 2 + BOT.clearance - this.robot.baseHeight();
    return Math.max(armForHeight(need), 20);
  }
}
