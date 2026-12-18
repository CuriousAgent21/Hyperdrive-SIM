// src/game/fieldBuild.js
// Builds the placeholder field: floor tiles, walls and the two Start Zones.
// Sizes come from config/field.js. Poles, Vaults etc. are added in a later step.

import * as THREE from 'three';
import { FIELD } from '../../config/field.js';

function addZone(group, cx, cz, width, depth, tape, color) {
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.92, roughness: 0.9 })
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.set(cx, 0.0015, cz);
  fill.receiveShadow = true;
  group.add(fill);

  const tapeMat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  const strips = [
    [width, tape, cx, cz - depth / 2 + tape / 2],
    [width, tape, cx, cz + depth / 2 - tape / 2],
    [tape, depth, cx - width / 2 + tape / 2, cz],
    [tape, depth, cx + width / 2 - tape / 2, cz],
  ];
  for (const [w, d, x, z] of strips) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, d), tapeMat);
    s.rotation.x = -Math.PI / 2;
    s.position.set(x, 0.002, z);
    group.add(s);
  }
}

function floorShape(group, points, color, opacity, y) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  const mesh = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;   // shape (x, y) becomes field (x, -z)
  mesh.scale.y = -1;                // so keep the field z as it is
  mesh.position.y = y;
  mesh.receiveShadow = true;
  group.add(mesh);
}

function addLine(group, [x1, z1], [x2, z2], width, color, y) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, width), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = Math.atan2(-(z2 - z1), x2 - x1);
  m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
  group.add(m);
}

// Drop Zone: right triangle in a corner (25 in legs). Source Zone: 26 in square in a corner with a diagonal line.
function addCornerZones(group, squad) {
  const inner = FIELD.size / 2 - FIELD.wall.thickness;
  const tape = FIELD.dropZone.tape;
  const [dx, dz] = squad.dropCorner, [sx, sz] = squad.sourceCorner;
  const leg = FIELD.dropZone.leg;
  const d0 = [dx * inner, dz * inner], d1 = [dx * (inner - leg), dz * inner], d2 = [dx * inner, dz * (inner - leg)];
  floorShape(group, [d0, d1, d2], squad.color, 0.92, 0.0016);
  addLine(group, d1, d2, tape, squad.color, 0.002);
  addLine(group, d0, d1, tape, squad.color, 0.002);
  addLine(group, d0, d2, tape, squad.color, 0.002);

  const side = FIELD.sourceZone.size;
  const c0 = [sx * inner, sz * inner], c1 = [sx * (inner - side), sz * inner], c2 = [sx * (inner - side), sz * (inner - side)], c3 = [sx * inner, sz * (inner - side)];
  floorShape(group, [c0, c1, c2, c3], squad.color, 0.92, 0.0016);
  for (const [a, b] of [[c0, c1], [c1, c2], [c2, c3], [c3, c0], [c1, c3]]) addLine(group, a, b, tape, squad.color, 0.002);
}

// hideLooks: true when the real arena model is shown, so the plain tiles/walls are not drawn (collision stays).
export function buildField({ scene, RAPIER, world, hideLooks = false }) {
  const half = FIELD.size / 2;
  const wallT = FIELD.wall.thickness;
  const wallH = FIELD.wall.height;
  const group = new THREE.Group();
  scene.add(group);

  // Dark base under the tiles so the gaps between tiles show as thin lines.
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(FIELD.size, 0.004, FIELD.size),
    new THREE.MeshStandardMaterial({ color: 0x2a2d33 })
  );
  base.position.y = -FIELD.tile.thickness + 0.002;
  base.visible = !hideLooks;
  group.add(base);

  // 36 foam tiles (6 x 6). The top surface is at y = 0.
  const gap = 0.003;
  const tileGeo = new THREE.BoxGeometry(FIELD.tile.size - gap, FIELD.tile.thickness, FIELD.tile.size - gap);
  const tileMat = new THREE.MeshStandardMaterial({ color: 0x9da1a8, roughness: 0.95 });
  for (let ix = 0; ix < FIELD.tile.perSide; ix++) {
    for (let iz = 0; iz < FIELD.tile.perSide; iz++) {
      const tile = new THREE.Mesh(tileGeo, tileMat);
      tile.position.set(
        -half + (ix + 0.5) * FIELD.tile.size,
        -FIELD.tile.thickness / 2,
        -half + (iz + 0.5) * FIELD.tile.size
      );
      tile.receiveShadow = true;
      tile.visible = !hideLooks;
      group.add(tile);
    }
  }

  // Floor collider (one flat box under the whole field).
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(half, FIELD.tile.thickness / 2, half)
      .setTranslation(0, -FIELD.tile.thickness / 2, 0)
  );

  // Four walls. Outer edge of the wall is the 144 in edge of the field.
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3a3e47, roughness: 0.7 });
  const longLen = FIELD.size;
  const shortLen = FIELD.size - 2 * wallT;
  const edge = half - wallT / 2;
  const walls = [
    { x: 0,     z: -edge, w: longLen, d: wallT },
    { x: 0,     z:  edge, w: longLen, d: wallT },
    { x: -edge, z: 0,     w: wallT,   d: shortLen },
    { x:  edge, z: 0,     w: wallT,   d: shortLen },
  ];
  for (const wall of walls) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(wall.w, wallH, wall.d), wallMat);
    mesh.position.set(wall.x, wallH / 2, wall.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = !hideLooks;
    group.add(mesh);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(wall.w / 2, wallH / 2, wall.d / 2)
        .setTranslation(wall.x, wallH / 2, wall.z)
    );
  }

  // Start Zones: 48 x 24 in, centred on each Squad's edge, touching the wall.
  const sz = FIELD.startZone;
  for (const squad of Object.values(FIELD.squads)) {
    const cz = squad.zSide * (half - wallT - sz.depth / 2);
    addZone(group, 0, cz, sz.width, sz.depth, sz.tape, squad.color);
  }

  for (const squad of Object.values(FIELD.squads)) addCornerZones(group, squad);

  // Coloured tape line running through each Squad's three High Poles, as on the real arena.
  for (const [name, squad] of Object.entries(FIELD.squads)) {
    const row = FIELD.positions.highPoles[name];
    addLine(group, row[0], row[row.length - 1], FIELD.dropZone.tape, squad.color, 0.002);
  }

  return { group };
}
