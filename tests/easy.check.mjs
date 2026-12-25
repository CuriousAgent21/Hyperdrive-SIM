// tests/easy.check.mjs - Easy mode: which pole is "lined up", and the Easy settings file.
import { alignedPole } from '../src/game/assist.js';
import { EASY } from '../config/easy.js';
import { DEVICES } from '../config/device.js';
import { PHYSICS } from '../config/physics.js';

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${extra}`); if (!ok) failed++; };

const poles = [
  { x: 0, z: 0, baseY: 0.006, topY: 0.20 },
  { x: 0.5, z: 0, baseY: 0.006, topY: 0.20 },
];
const half = 0.015;
check('ring right over a pole is lined up', alignedPole(poles, 0.01, 0.15, 0, 0.045, half) === poles[0]);
check('ring 3 cm off still counts in Easy mode (4.5 cm)', alignedPole(poles, 0.03, 0.15, 0, 0.045, half) === poles[0]);
check('ring 8 cm off does not count', alignedPole(poles, 0.08, 0.15, 0, 0.045, half) === null);
check('normal 1.2 cm help: 3 cm off does not count', alignedPole(poles, 0.03, 0.15, 0, 0.012, half) === null);
check('help off (0) never lines up', alignedPole(poles, 0, 0.15, 0, 0, half) === null);
check('ring far above the pole top does not count', alignedPole(poles, 0, 0.5, 0, 0.045, half) === null);
check('the nearer of two poles wins', alignedPole([{ x: 0, z: 0, baseY: 0, topY: 0.2 }, { x: 0.05, z: 0, baseY: 0, topY: 0.2 }], 0.04, 0.1, 0, 0.045, half).x === 0.05);

// every Easy number must name a real PHYSICS value, and make things easier
let allReal = true;
for (const path of Object.keys(EASY.physics)) { const [g, k] = path.split('.'); if (typeof PHYSICS[g]?.[k] !== 'number') allReal = false; }
check('every config/easy.js number matches a value in config/physics.js', allReal);
check('Easy: slower top speed', EASY.physics['drive.maxWheelSpeed'] < PHYSICS.drive.maxWheelSpeed);
check('Easy: bigger grab reach', EASY.physics['claw.grabRadius'] > PHYSICS.claw.grabRadius);
check('Easy: bigger pole help', EASY.physics['core.placeAssist'] > PHYSICS.core.placeAssist);
check('Laptop = Realistic 60 fps, Mobile = Arcade and fewer fps', DEVICES.laptop.mode === 'realistic' && DEVICES.laptop.fps === 60 && DEVICES.mobile.mode === 'arcade' && DEVICES.mobile.fps < 60);

if (failed) { console.log(`\n${failed} easy check(s) FAILED`); process.exit(1); }
console.log('\nAll Easy mode checks passed.');
