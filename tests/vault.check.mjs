// tests/vault.check.mjs
// The Vault is a glass box: Golden CORE stand in a tube with an opening at the bottom two. Run with:  npm run check
import * as THREE from 'three';
import { createWorld } from '../src/game/world.js';
import { buildField } from '../src/game/fieldBuild.js';
import { Elements } from '../src/game/elements.js';
import { PHYSICS } from '../config/physics.js';
import { FIELD } from '../config/field.js';

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); if (!ok) failures++; };
const { RAPIER, world } = await createWorld();
const hz = PHYSICS.world.stepRateHz; world.timestep = 1 / hz;
const scene = new THREE.Scene(); buildField({ scene, RAPIER, world });
const el = new Elements({ scene, RAPIER, world });
const v = el.vaults.red;
const step = (s) => { for (let i = 0; i < s * hz; i++) { el.update(1 / hz, []); world.step(); } };
const inTube = () => v.rings.filter((r) => r.state !== 'held' && Math.hypot(r.body.translation().x - v.x, r.body.translation().z - v.z) < 0.03).length;
const stackTops = () => v.rings.filter((r) => r.state === 'floor').map((r) => r.body.translation().y).sort((a, b) => a - b);

step(1);
check('locked Vault: all 6 Golden CORE are inside the tube', inTube() === 6, `${inTube()} inside`);
check('the opening faces the field, not the wall', v.windowDir.x * (-v.x) + v.windowDir.z * (-v.z) > 0, `opening direction (${v.windowDir.x.toFixed(2)}, ${v.windowDir.z.toFixed(2)})`);
el.openVault('red'); step(2);
check('open Vault: the stack stays inside the box (no pile on the floor)', inTube() === 6, `${inTube()} inside`);
const ranks = v.rings.map((r) => el.vaultRank(r)).sort((a, b) => a - b).join('');
check('rings are ranked 0..5 from the bottom', ranks === '012345', ranks);
const reachable = v.rings.filter((r) => el.vaultRank(r) >= 0 && el.vaultRank(r) < FIELD.vault.windowRings).length;
check('only the bottom two can be taken', reachable === 2, `${reachable} reachable`);
for (let k = 1; k <= 3; k++) {
  const bottom = v.rings.find((r) => r.state === 'floor' && el.vaultRank(r) === 0);
  bottom.body.setEnabled(false); bottom.state = 'held';
  v.rings.filter((r) => r.state === 'floor').forEach((r) => r.body.wakeUp());
  step(1.5);
  const tops = stackTops(), want = tops.map((_, i) => FIELD.core.thickness * (i + 0.5));
  check(`take ${k}: the rest drop straight down, still in the box`, inTube() === 6 - k && tops.every((y, i) => Math.abs(y - want[i]) < 0.006), `${inTube()} inside, heights ${tops.map((y) => y.toFixed(3)).join(' ')}`);
}
console.log(failures === 0 ? '\nAll Vault checks passed.' : `\n${failures} Vault check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
