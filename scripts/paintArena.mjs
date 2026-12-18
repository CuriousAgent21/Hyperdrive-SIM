// scripts/paintArena.mjs
// One-off tool: repaints public/models/arena.glb's vertex colours (it currently has none - the STL it
// came from had no colour, so every vertex is flat grey). Run with: node scripts/paintArena.mjs
//
// This is NOT real colour data from your robot/arena - it's my guess at a sensible look (dark foam
// tiles, tan walls, metal poles), picked by each vertex's height and, for poles, nearness to a pole's
// measured centre from config/field.js. Tell me if you want different colours and I'll adjust the rules.
//
// Edits the .glb's binary COLOR_0 bytes directly (same file size, nothing else in the file changes) -
// no 3D library needed for this part, just the glTF binary layout.

import fs from 'node:fs';
import { FIELD, IN } from '../config/field.js';
import { inDropZone, inSourceZone } from '../src/game/geometry.js';

const PATH = new URL('../public/models/arena.glb', import.meta.url);
const buf = fs.readFileSync(PATH);

if (buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a .glb file');
const length = buf.readUInt32LE(8);
let offset = 12, json = null, jsonStart = 0, binStart = 0, binLen = 0;
while (offset < length) {
  const chunkLen = buf.readUInt32LE(offset);
  const chunkType = buf.toString('ascii', offset + 4, offset + 8);
  const dataStart = offset + 8;
  if (chunkType === 'JSON') { json = JSON.parse(buf.toString('utf8', dataStart, dataStart + chunkLen)); jsonStart = dataStart; }
  else if (chunkType.startsWith('BIN')) { binStart = dataStart; binLen = chunkLen; }
  offset = dataStart + chunkLen;
}
if (!json || !binStart) throw new Error('could not read the glb chunks');

const prim = json.meshes[0].primitives[0];
const posAcc = json.accessors[prim.attributes.POSITION];
const colAcc = json.accessors[prim.attributes.COLOR_0];
if (colAcc.componentType !== 5121 || colAcc.type !== 'VEC4' || !colAcc.normalized) throw new Error('unexpected COLOR_0 layout - check the file');
const posView = json.bufferViews[posAcc.bufferView];
const colView = json.bufferViews[colAcc.bufferView];
const posOff = binStart + posView.byteOffset + (posAcc.byteOffset || 0);
const colOff = binStart + colView.byteOffset + (colAcc.byteOffset || 0);
const n = posAcc.count;
if (colAcc.count !== n) throw new Error('position/colour counts do not match');

// ---- colours ----
const FLOOR = [0xd9, 0xdc, 0xe6];   // near-white light grey foam, like the real arena photo
const WALL = [0x17, 0x17, 0x1e];     // black walls, like the real arena
const WALL_LOW = [0x26, 0x26, 0x2e];
const POLE = [0xaa, 0xb4, 0xbd];
const POST = [0x8f, 0xa3, 0xb5];
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const RED = hex('#' + FIELD.squads.red.color.toString(16).padStart(6, '0'));
const BLUE = hex('#' + FIELD.squads.blue.color.toString(16).padStart(6, '0'));

const metalSpots = [];
const RED_POLE = [0xe2, 0x36, 0x2d], BLUE_POLE = [0x2f, 0x62, 0xe0];
for (const squad of ['red', 'blue']) {
  for (const [x, z] of FIELD.positions.highPoles[squad]) metalSpots.push({ x, z, r: FIELD.highPole.baseDiameter / 2 + 0.01, col: squad === 'red' ? RED_POLE : BLUE_POLE });
  for (const [x, z] of FIELD.positions.starPoles[squad]) metalSpots.push({ x, z, r: FIELD.starPole.baseDiameter / 2 + 0.01, col: squad === 'red' ? RED_POLE : BLUE_POLE });
  for (const [x, z] of FIELD.positions.apexPoles[squad]) metalSpots.push({ x, z, r: FIELD.apexPole.shaftDiameter / 2 + 0.015, col: squad === 'red' ? RED_POLE : BLUE_POLE });
}
for (const p of FIELD.positions.tallPostMeasured) metalSpots.push({ x: p.x * IN, z: p.z * IN, r: 0.03, col: POST });
function nearMetal(x, z) { for (const s of metalSpots) if (Math.hypot(x - s.x, z - s.z) <= s.r) return s.col; return null; }

function tileShade(x, z) {
  const tx = Math.floor(x / FIELD.tile.size), tz = Math.floor(z / FIELD.tile.size);
  const h = Math.sin(tx * 12.9898 + tz * 78.233) * 43758.5453;
  return (h - Math.floor(h)) * 0.08 - 0.04;
}
const clamp8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
function lerp(a, b, t) { return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t); }

let floorN = 0, wallN = 0, metalN = 0;
for (let i = 0; i < n; i++) {
  const x = buf.readFloatLE(posOff + i * 12 + 0);
  const y = buf.readFloatLE(posOff + i * 12 + 4);
  const z = buf.readFloatLE(posOff + i * 12 + 8);

  let rgb;
  const pc = nearMetal(x, z);
  if (pc && y > 0.015) { rgb = pc; metalN++; }
  else if (y < 0.015) {
    rgb = FLOOR.map((c) => c + tileShade(x, z) * 255);
    floorN++;
  } else { rgb = y < 0.03 ? WALL_LOW : WALL; wallN++; }

  const o = colOff + i * 4;
  buf.writeUInt8(clamp8(rgb[0]), o);
  buf.writeUInt8(clamp8(rgb[1]), o + 1);
  buf.writeUInt8(clamp8(rgb[2]), o + 2);
  // byte 3 (alpha) is left as-is (255)
}
console.log(`painted ${n} vertices: floor ${floorN}, wall ${wallN}, metal ${metalN}`);
fs.writeFileSync(PATH, buf);
console.log('wrote', PATH.pathname);
