// src/game/looks.js
// Switches the arena between the Neon look and the Real look. Looks only.
// It remembers the original colours first, so switching back gives exactly the old arena.

import * as THREE from 'three';
import { NEON } from '../../config/looks.js';
import { FIELD } from '../../config/field.js';

export function createLooks({ scene, arena, match, lights }) {
  const half = FIELD.size / 2;
  const extras = new THREE.Group();   // everything Neon adds; hidden in the Real look
  scene.add(extras);

  const glow = (color, opacity) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const bar = (w, h, d, x, y, z, color, opacity) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glow(color, opacity));
    m.position.set(x, y, z);
    extras.add(m);
  };

  // tile lines
  const n = FIELD.tile.perSide;
  for (let i = 0; i <= n; i++) {
    const p = -half + i * FIELD.tile.size;
    bar(0.008, 0.002, FIELD.size, p, 0.004, 0, NEON.grid, NEON.gridOpacity);
    bar(FIELD.size, 0.002, 0.008, 0, 0.004, p, NEON.grid, NEON.gridOpacity);
  }
  // wall strips: a bright line plus a wider faint one around it (that is the "glow")
  const inner = half - FIELD.wall.thickness;
  for (const squad of ['red', 'blue']) {
    const z = FIELD.squads[squad].zSide * inner;
    bar(FIELD.size, 0.02, 0.025, 0, 0.14, z, NEON[squad], 1);
    bar(FIELD.size, 0.07, 0.09, 0, 0.14, z, NEON[squad], 0.18);
  }
  for (const x of [-inner, inner]) {
    bar(0.02, 0.015, FIELD.size, x, 0.14, 0, NEON.side, 0.9);
    bar(0.08, 0.06, FIELD.size, x, 0.14, 0, NEON.side, 0.12);
  }

  // a soft round light under every robot
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  const pads = match.robots.map((robot) => {
    const mat = glow(NEON.underglow[robot.squad], NEON.underglow.opacity);
    mat.map = texture;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(NEON.underglow.size, NEON.underglow.size), mat);
    mesh.rotation.x = -Math.PI / 2;
    extras.add(mesh);
    return { robot, mesh, rest: robot.body.translation().y };
  });

  // the arena model keeps one colour per corner (vertex colours); keep a copy, then paint a dark one
  const painted = [];
  arena?.updateMatrixWorld(true);
  arena?.traverse((o) => {
    const color = o.isMesh && o.geometry.attributes.color;
    if (!color) return;
    const position = o.geometry.attributes.position;
    const real = color.array.slice();
    const v = new THREE.Vector3();
    for (let i = 0; i < color.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      const r = color.getX(i), gr = color.getY(i), b = color.getZ(i);
      const max = Math.max(r, gr, b), spread = max - Math.min(r, gr, b);
      if (max > 0.5 && spread < 0.2 && v.y < 0.03) color.setXYZ(i, ...NEON.floor);                    // pale floor
      else if (spread > 0.3 && v.y < 0.01) color.setXYZ(i, r * NEON.zoneDim[0], gr * NEON.zoneDim[1], b * NEON.zoneDim[2]);   // zones
    }
    painted.push({ color, real, neon: color.array.slice() });
  });

  const background = scene.background;
  const dark = new THREE.Color(NEON.background);
  const realLights = { hemisphere: lights.hemisphere.intensity, sun: lights.sun.intensity, squad: lights.squad[0].intensity };
  const stars = scene.children.filter((o) => o.isPoints);
  const realStarSize = stars[0]?.material.size;

  function set(name) {
    const neon = name !== 'real';
    extras.visible = neon;
    for (const p of painted) { p.color.array.set(neon ? p.neon : p.real); p.color.needsUpdate = true; }
    scene.background = neon ? dark : background;
    lights.hemisphere.intensity = neon ? NEON.lights.hemisphere : realLights.hemisphere;
    lights.sun.intensity = neon ? NEON.lights.sun : realLights.sun;
    for (const l of lights.squad) l.intensity = neon ? NEON.lights.squad : realLights.squad;
    for (const s of stars) s.material.size = neon ? NEON.starSize : realStarSize;
    for (const [kind, mat] of Object.entries(match.elements.mats)) {
      mat.emissive.set(neon ? NEON.ringGlow[kind] : 0x000000);
      mat.emissiveIntensity = neon ? NEON.ringGlow.strength : 1;
    }
  }

  // every frame: keep each underglow below its robot (also when the robot climbs a Space Station)
  function update() {
    for (const { robot, mesh, rest } of pads) {
      const t = robot.body.translation();
      mesh.position.set(t.x, Math.max(0.009, t.y - rest + 0.009), t.z);
    }
  }

  return { set, update };
}
