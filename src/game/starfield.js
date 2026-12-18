// src/game/starfield.js
// Looks only, for the fair: a dark space-themed backdrop and a field of distant stars around the arena.
// None of this touches physics or scoring.

import * as THREE from 'three';

// A soft dark gradient (navy -> near-black) behind everything, instead of one flat colour.
export function makeSpaceBackground() {
  const c = document.createElement('canvas');
  c.width = 2; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#03051a');
  g.addColorStop(0.55, '#070c2b');
  g.addColorStop(1, '#0d1740');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// A shell of small points around the field, well outside the play area and above the horizon, so it
// reads as a starfield without ever being in the way of the robots or the camera.
export function makeStarfield(count = 3200, radius = 30) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.9); // biased upward, away from the floor
    const r = radius * (0.55 + Math.random() * 0.45);
    positions[i * 3 + 0] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi) + 2;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const warm = Math.random() < 0.12;
    tint.setHSL(warm ? 0.09 : 0.6, 0.3, 0.72 + Math.random() * 0.25);
    colors[i * 3 + 0] = tint.r; colors[i * 3 + 1] = tint.g; colors[i * 3 + 2] = tint.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({ size: 0.17, vertexColors: true, sizeAttenuation: true, depthWrite: false, transparent: true, opacity: 0.9 });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}
