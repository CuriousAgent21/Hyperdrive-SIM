// src/game/assist.js
// EASY MODE helper: shows which pole your ring is lined up with.
// When the ring in your claw is close enough to a pole (the same distance that "place assist" uses when you let go),
// that pole glows green with an outline. Let go and the ring is placed onto it (see Claw.release).

import * as THREE from 'three';
import { PHYSICS } from '../../config/physics.js';
import { FIELD } from '../../config/field.js';

const GREEN = new THREE.Color(0x00ff66);

// The pole a ring at (x, y, z) is lined up with, or null. Pure function (tested in tests/easy.check.mjs).
export function alignedPole(poles, x, y, z, assist, half) {
  if (!(assist > 0)) return null;
  let best = null, bestD = Infinity;
  for (const pole of poles) {
    const d = Math.hypot(pole.x - x, pole.z - z);
    if (d <= assist && y - half >= pole.baseY - 0.005 && y - half <= pole.topY + 0.06 && d < bestD) { best = pole; bestD = d; }
  }
  return best;
}

export class Assist {
  constructor({ robots, elements }) {
    this.robots = robots;       // the robots a person drives
    this.elements = elements;
    this.lit = new Set();
    for (const pole of elements.poles) {
      if (!pole.mat) continue;
      const g = new THREE.Mesh(
        new THREE.CylinderGeometry(pole.radius + 0.006, pole.radius + 0.006, pole.topY - pole.baseY + 0.02, 20),
        new THREE.MeshBasicMaterial({ color: GREEN, side: THREE.BackSide, transparent: true, opacity: 0.85, depthWrite: false }));
      g.position.set(pole.x, (pole.topY + pole.baseY) / 2, pole.z);
      g.visible = false;
      elements.group.add(g);
      pole.halo = g;
    }
  }

  update() {
    const half = FIELD.core.thickness / 2;
    const now = new Set();
    for (const robot of this.robots) {
      const ring = robot.claw?.held;
      if (!ring) continue;
      const p = ring.mesh.position;
      const pole = alignedPole(this.elements.poles, p.x, p.y, p.z, PHYSICS.core.placeAssist, half);
      if (pole) now.add(pole);
    }
    for (const pole of this.elements.poles) {
      if (!pole.mat) continue;
      const on = now.has(pole);
      if (on === this.lit.has(pole)) continue;
      pole.halo.visible = on;
      pole.mat.emissive.set(on ? 0x00ff66 : 0x000000);
      pole.mat.emissiveIntensity = on ? 0.9 : 0;
    }
    this.lit = now;
  }
}
