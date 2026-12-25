// src/game/fouls.js
// Automatic fouls. A foul gives points to the OTHER Squad (Table 4.6.1: Minor 3, Major 15).
// In real matches a human referee decides; here the game uses simple, fixed rules. Each check says
// exactly what it looks for, so you can see how it decides (see also FOULS in config/rules.js).

import * as THREE from 'three';
import { FOUL_SIZE, TIMING, FOULS_OFF } from '../../config/rules.js';
import { PHYSICS } from '../../config/physics.js';
import { FIELD } from '../../config/field.js';
import { inSourceZone, inDropZone, inVaultZone, anyInside } from './geometry.js';

const other = (s) => (s === 'red' ? 'blue' : 'red');
const TMP = new THREE.Vector3();

export const FOUL_RULES = {
  // id: [size, what the game checks]
  'G4.2':  ['minor', 'a robot controls more than 2 scoring elements (held + Cargo Bay + rings it is pushing) for 3 s, outside its Drop Zone'],
  'G4.2M': ['major', 'more than 3 control-limit fouls in one match'],
  'G4.3':  ['minor', 'more than 6 of a Squad\'s CORE lie in its Source Zone: 1 Minor per extra CORE every 5 s'],
  'G4.5':  ['major', 'an opponent CORE that was scored (for 1 s) is knocked off its pole or out of its Drop Zone by your robot'],
  'G4.6':  ['minor', 'a robot pushes an opponent CORE more than 30 cm'],
  'G4.8':  ['major', 'a robot rams an opponent robot faster than 0.9 m/s'],
  'G4.9':  ['minor', 'a robot pins an opponent (touching, opponent trying to drive but not moving) for 3 s, then every 3 s'],
  'G4.10': ['minor', 'the Human Player puts a CORE in the Source Zone while their own robot is in it'],
  'G4.12': ['major', 'a robot Docks or Balances on the opponent Space Station'],
  'G4.15': ['minor', 'a CORE is LAUNCHED (moves faster than 1.5 m/s) by a robot'],
  'G4.17': ['minor', 'a robot enters the opponent Source Zone'],
  'G4.18': ['minor', 'a robot touches an opponent robot that is in its own Vault Zone'],
  'G4.19': ['minor', 'a robot touches the opponent Payload'],
  'R1.9':  ['minor', 'the claw reaches outside the field (not while on its own Space Station)'],
  'H1':    ['major', 'HOUSE RULE: the STARBURST button is pressed before the Squad may use it'],
};

export class Fouls {
  constructor() {
    this.list = [];                      // newest last: { time, squad (who fouled), id, size, robot, text }
    this.points = { red: 0, blue: 0 };   // points GIVEN to each Squad by the other Squad's fouls
    this.flags = new Map();              // "already called for this episode" switches
    this.timers = new Map();
    this.counts = new Map();
    this.time = 0;
  }

  call(squad, id, robotName = '', extra = '') {
    if (FOULS_OFF.has(id.replace(/M$/, ''))) return null;   // switched off in config/rules.js
    const [size, text] = FOUL_RULES[id];
    const pts = FOUL_SIZE[size];
    this.points[other(squad)] += pts;
    const f = { time: this.time, squad, id: id.replace(/M$/, ''), size, robot: robotName, text: extra || text, pts };
    this.list.push(f);
    this.onCall?.(f);
    return f;
  }

  // "once per episode": true the first time cond becomes true, then false until cond has been false again.
  #edge(key, cond) {
    const was = this.flags.get(key) || false;
    this.flags.set(key, cond);
    return cond && !was;
  }
  // a timer that fires every `period` seconds while cond is true
  #every(key, cond, dt, period) {
    if (!cond) { this.timers.delete(key); return false; }
    const t = (this.timers.get(key) || 0) + dt;
    if (t >= period) { this.timers.set(key, t - period); return true; }
    this.timers.set(key, t);
    return false;
  }

  // Called a few times per second by the match. info = what touches what (see match.js).
  check(dt, { robots, elements, contacts, scoredBefore, scoredNow, ringMoves, recentTouch = new Map(), time = 0 }) {
    this.time += dt;
    for (const r of robots) {
      const sq = r.squad, opp = other(sq), pts = r.footprint();
      const touching = contacts.get(r) || { robots: new Set(), rings: new Set(), payloads: new Set() };

      // G4.17 opponent Source Zone
      if (this.#edge(`src:${r.id}`, anyInside(pts, (x, z) => inSourceZone(opp, x, z)))) this.call(sq, 'G4.17', r.name);

      // G4.12 Dock / Balance on the opponent's Space Station
      if (this.#edge(`stn:${r.id}`, elements.stations[opp].supported(r))) this.call(sq, 'G4.12', r.name);

      // G4.2 control limit
      const pushing = [...touching.rings].filter((g) => g.squad === sq && speedXZ(g.body) > 0.1).length;
      const controlled = (r.claw?.held ? 1 : 0) + (r.cargo ? 1 : 0) + pushing;
      const inDrop = pts.every((p) => inDropZone(sq, p.x, p.z));
      if (this.#every(`ctl:${r.id}`, controlled > 2 && !inDrop, dt, TIMING.controlFoulEverySeconds)) {
        const n = (this.counts.get(`ctl:${r.id}`) || 0) + 1;
        this.counts.set(`ctl:${r.id}`, n);
        for (let k = 0; k < controlled - 2; k++) this.call(sq, n > 3 ? 'G4.2M' : 'G4.2', r.name);
      }

      // G4.19 opponent Payload
      const oppPayload = [...touching.payloads].some((p) => p.squad === opp);
      if (this.#edge(`pay:${r.id}`, oppPayload)) this.call(sq, 'G4.19', r.name);

      // robot-robot contact: ramming (G4.8), pinning (G4.9), Vault Zone protection (G4.18)
      for (const o of touching.robots) {
        if (o.squad === sq) continue;
        const key = `${r.id}>${o.id}`;
        const vr = r.body.linvel(), vo = o.body.linvel();
        const dx = o.body.translation().x - r.body.translation().x, dz = o.body.translation().z - r.body.translation().z;
        const d = Math.hypot(dx, dz) || 1;
        const closing = ((vr.x - vo.x) * dx + (vr.z - vo.z) * dz) / d;      // how fast r drives into o
        const myPush = (vr.x * dx + vr.z * dz) / d;
        if (this.#edge(`ram:${key}`, closing > 0.9 && myPush > 0.6)) this.call(sq, 'G4.8', r.name);
        const oTrying = Math.abs(o.cmd.left) + Math.abs(o.cmd.right) > 0.6;
        const oStuck = speedXZ(o.body) < 0.05 && Math.abs(o.body.angvel().y) < 0.2;
        if (this.#every(`pin:${key}`, oTrying && oStuck && myPush >= -0.02, dt, TIMING.pinSeconds)) this.call(sq, 'G4.9', r.name);
        const oInVault = o.footprint().some((p) => inVaultZone(o.squad, p.x, p.z));
        if (this.#edge(`vlt:${key}`, oInVault && myPush > 0.05)) this.call(sq, 'G4.18', r.name);
      }
      for (const key of [...this.timers.keys()]) {
        if (key.startsWith(`pin:${r.id}>`) && ![...touching.robots].some((o) => key === `pin:${r.id}>${o.id}`)) this.timers.delete(key);
      }

      // R1.9 claw outside the field perimeter (allowed while on its own Space Station, for the Apex Pole)
      if (r.rig) {
        const g = r.grabWorld(TMP);
        const outside = Math.max(Math.abs(g.x), Math.abs(g.z)) > FIELD.size / 2;
        const onOwnStation = elements.stations[sq].supported(r);
        if (this.#edge(`out:${r.id}`, outside && !onOwnStation)) {
          const n = (this.counts.get(`out:${r.id}`) || 0) + 1;
          this.counts.set(`out:${r.id}`, n);
          this.call(sq, 'R1.9', r.name, n > 1 ? 'claw outside the field again (repeated: Major)' : '');
          if (n > 1) { const last = this.list[this.list.length - 1]; last.size = 'major'; this.points[opp] += FOUL_SIZE.major - FOUL_SIZE.minor; last.pts = FOUL_SIZE.major; }
        }
      }
    }

    // rings: launched (G4.15), pushed opponent rings (G4.6), de-scoring (G4.5), Source Zone capacity (G4.3)
    for (const g of elements.rings) {
      if (g.state !== 'floor') continue;
      const v = g.body.linvel();
      const toucher = robots.find((r) => contacts.get(r)?.rings.has(g)) || null;
      const fast = Math.hypot(v.x, v.y, v.z) > PHYSICS.core.launchSpeed;
      if (this.#edge(`lau:${g.id}`, fast && toucher)) this.call(toucher.squad, 'G4.15', toucher.name);
      const moved = ringMoves.get(g);
      if (moved && moved.by && moved.by.squad !== g.squad && moved.dist > 0.3) {
        this.call(moved.by.squad, 'G4.6', moved.by.name);
        moved.dist = 0;
      }
      if (scoredBefore.has(g) && !scoredNow.has(g)) {
        // Only blame a robot that is touching the CORE right now (or was under a second ago). The old 1.5 s window blamed
        // a robot that had merely brushed it a while before.
        const t = recentTouch.get(g);
        const culprit = t && t.robot.squad !== g.squad && time - t.time < 0.9 ? t.robot : null;   // a CORE stops counting 0.5 s after it leaves, so allow a bit more than that
        if (culprit) {
          const p = g.body.translation();
          this.call(culprit.squad, 'G4.5', culprit.name, `a scored ${g.squad} CORE at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) was knocked off by your robot`);
        }
      }
    }
    for (const sq of ['red', 'blue']) {
      const n = elements.rings.filter((g) => g.squad === sq && g.kind !== 'gold' && g.state === 'floor'
        && inSourceZone(sq, g.body.translation().x, g.body.translation().z)).length;
      if (this.#every(`cap:${sq}`, n > 6, dt, TIMING.sourceFoulEverySeconds)) for (let k = 0; k < n - 6; k++) this.call(sq, 'G4.3');
    }
  }
}

function speedXZ(body) { const v = body.linvel(); return Math.hypot(v.x, v.z); }
