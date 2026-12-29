// src/game/claw.js
// Grabbing, carrying and letting go of CORE rings, one Claw per robot.
//
// Grabbing is still simplified: when the fingers close on a ring that sits between them, the ring is held
// firmly (no finger friction simulation). Letting go is real: the ring becomes a physics object again and
// falls - over a pole it threads on and slides down it because the ring has a real hole.
// A Squad may only control its own CORE (manual 3.4.1), so the claw will not pick up opponent rings.

import * as THREE from 'three';
import { PHYSICS } from '../../config/physics.js';
import { FIELD } from '../../config/field.js';

const half = FIELD.core.thickness / 2;

export class Claw {
  constructor({ robot, elements, others = [] }) {
    this.robot = robot;
    this.elements = elements;
    this.held = null;
    this.events = [];          // { type: 'grab' | 'release', ring } read by the match for fouls
    this._gp = new THREE.Vector3();
  }

  canControl(ring) { return ring.squad === this.robot.squad; }

  // Call once per physics step (or frame), AFTER robot.syncVisual().
  update() {
    const { robot } = this;
    const claw = PHYSICS.claw;
    const gp = robot.grabWorld(this._gp);
    if (this.held) {
      robot.clawCloseLimit = claw.holdDeg;
      if (robot.clawDeg < claw.releaseDeg) this.release();
      else this.#place(this.held, gp);
      return;
    }
    const ring = robot.clawDeg <= claw.holdDeg + 0.5 ? this.#ringInReach(gp) : null;
    if (ring) {
      robot.clawCloseLimit = claw.holdDeg;
      if (robot.clawDeg >= claw.grabDeg) this.#grab(ring);
    } else {
      robot.clawCloseLimit = null;
    }
  }

  #ringInReach(gp) {
    const claw = PHYSICS.claw;
    let best = null, bestD = Infinity;
    for (const r of this.elements.rings) {
      if (r.state !== 'floor' || !this.canControl(r)) continue;
      const p = r.body.translation();
      const flat = Math.hypot(p.x - gp.x, p.z - gp.z);
      const d = Math.hypot(flat, p.y - gp.y);              // 3D distance, so the right ring of a stack is chosen
      if (flat > claw.grabRadius || Math.abs(p.y - gp.y) > claw.grabHeightTol || d >= bestD) continue;
      // In a stack on a pole, only the TOP ring can be taken. The Vault is different: the Golden CORE stand in a glass
      // tube with an opening at the bottom, so only the bottom TWO can be taken. Each time one is taken, the others drop.
      const rank = this.elements.vaultRank(r);
      const covered = rank >= 0 ? rank >= FIELD.vault.windowRings
        : this.elements.rings.some((o) => {
          if (o === r || o.state !== 'floor') return false;
          const op = o.body.translation();
          if (Math.hypot(op.x - p.x, op.z - p.z) >= 0.03) return false;
          return op.y - p.y > 0.02 && op.y - p.y < 0.045;                      // something ABOVE r blocks it
        });
      if (covered) continue;
      const q = r.body.rotation();
      const tilt = Math.acos(Math.min(1, Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)))) / (Math.PI / 180);
      if (tilt > 30) continue;                 // a ring standing on its edge cannot be grabbed this way
      best = r; bestD = d;
    }
    return best;
  }

  #grab(ring) {
    const vault = ring.kind === 'gold' ? this.elements.vaults[ring.squad] : null;
    ring.body.setEnabled(false);
    ring.state = 'held';
    ring.heldBy = this.robot;
    ring.by = this.robot;      // the last robot to carry it: that robot gets the credit for scoring it
    this.held = ring;
    if (vault) for (const o of vault.rings) if (o.state === 'floor') o.body.wakeUp();   // the CORE above drop down at once
    this.events.push({ type: 'grab', ring });
  }

  #place(ring, gp) {
    ring.mesh.position.copy(gp);
    ring.mesh.quaternion.copy(this.robot.visual.quaternion);
  }

  // Let go: the ring becomes a free physics object right where it is.
  release() {
    const ring = this.held;
    if (!ring) return;
    this.held = null;
    this.robot.clawCloseLimit = null;
    let { x, y, z } = ring.mesh.position;
    // Arcade help (PHYSICS.core.placeAssist): very close to a pole's centre line -> nudge onto the line.
    const assist = PHYSICS.core.placeAssist;
    if (assist > 0) {
      for (const pole of this.elements.poles) {
        const d = Math.hypot(pole.x - x, pole.z - z);
        if (d <= assist && y - half >= pole.baseY - 0.005 && y - half <= pole.topY + 0.06) { x = pole.x; z = pole.z; break; }
      }
    }
    const q = ring.mesh.quaternion;
    ring.body.setTranslation({ x, y: Math.max(y, half + 0.0005), z }, true);
    ring.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    const v = this.robot.body.linvel();
    ring.body.setLinvel({ x: v.x, y: Math.min(0, v.y), z: v.z }, true);
    ring.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    ring.body.setEnabled(true);
    ring.body.wakeUp();
    ring.state = 'floor';
    ring.heldBy = null;
    this.events.push({ type: 'release', ring });
  }
}
