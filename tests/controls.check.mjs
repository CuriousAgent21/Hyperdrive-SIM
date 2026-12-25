// tests/controls.check.mjs
// Checks the key map, speed steps, match timer and the claw open/close toggle. Run with:  npm run check
import * as THREE from 'three';
import { createWorld } from '../src/game/world.js';
import { buildField } from '../src/game/fieldBuild.js';
import { Robot } from '../src/game/robot.js';
import { KEYS, KEYS_2P, KEYSETS } from '../config/controls.js';
import { listenKeys } from '../src/game/keymap.js';
import { PHYSICS } from '../config/physics.js';
import { MATCH } from '../config/rules.js';
import { loadKeys, saveKeys, rebind, keyName } from '../src/game/keymap.js';
import { stepSpeed } from '../src/game/speed.js';
import { MatchTimer } from '../src/game/matchTimer.js';

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`); if (!ok) failures++; };

// Default keys you asked for
check('W A S D move', KEYS.forward === 'KeyW' && KEYS.turnLeft === 'KeyA' && KEYS.back === 'KeyS' && KEYS.turnRight === 'KeyD');
check('E is the claw key', KEYS.clawToggle === 'KeyE');
check('G Cargo Bay, R / F Human Player', KEYS.cargo === 'KeyG' && KEYS.hpCore === 'KeyR' && KEYS.hpPayload === 'KeyF');
check('Player 2 has a full set of keys', ['forward','back','turnLeft','turnRight','armUp','armDown','clawToggle','starburst','speedDown','speedUp','cargo','hpCore','hpPayload'].every((a) => KEYS['p2_' + a]));
check('Arrow up / down move the arm', KEYS.armUp === 'ArrowUp' && KEYS.armDown === 'ArrowDown');
check('Space is STARBURST', KEYS.starburst === 'Space');
check('Left / Right arrows change speed', KEYS.speedDown === 'ArrowLeft' && KEYS.speedUp === 'ArrowRight');
check('no key is used twice', new Set(Object.values(KEYS)).size === Object.keys(KEYS).length);

// 2-player keys: Player 1 only on the left half of the keyboard, Player 2 only on the right half
const LEFT = new Set(['KeyQ','KeyW','KeyE','KeyR','KeyT','KeyA','KeyS','KeyD','KeyF','KeyG','KeyZ','KeyX','KeyC','KeyV','KeyB']);
const RIGHT = new Set(['KeyY','KeyU','KeyI','KeyO','KeyP','KeyH','KeyJ','KeyK','KeyL','KeyN','KeyM','Comma','Period']);
const p1k = Object.entries(KEYS_2P).filter(([a]) => !a.startsWith('p2_')).map(([, c]) => c);
const p2k = Object.entries(KEYS_2P).filter(([a]) => a.startsWith('p2_')).map(([, c]) => c);
check('2-player: Player 1 keys are all on the left half', p1k.every((c) => LEFT.has(c)), p1k.join(' '));
check('2-player: Player 2 keys are all on the right half', p2k.every((c) => RIGHT.has(c)), p2k.join(' '));
check('2-player: no key is used twice', new Set(Object.values(KEYS_2P)).size === Object.keys(KEYS_2P).length);
check('2-player: same actions as the 1-player set (plus camera for P1)', Object.keys(KEYS_2P).sort().join() === Object.keys(KEYS).sort().join());
check('2-player: no arrow keys or Space', !Object.values(KEYS_2P).some((c) => c.startsWith('Arrow') || c === 'Space'));
check('1-player keys did not change (W/A/S/D, arrows, Space)', KEYSETS.one === KEYS && KEYS.armUp === 'ArrowUp' && KEYS.starburst === 'Space');
const mem2 = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
saveKeys({ ...KEYS_2P, forward: 'KeyS' }, mem2, 'two');   // duplicate of "back"
const k2 = loadKeys(mem2, 'two');
check('2-player save: a duplicate falls back to the 2-player defaults', k2.forward === 'KeyW' && k2.back === 'KeyS');
check('a 2-player save does not touch the 1-player keys', loadKeys(mem2, 'one').armUp === 'ArrowUp');
saveKeys(rebind(KEYS_2P, 'forward', 'KeyB').keys, mem2, 'two');
check('2-player rebind saves and loads', loadKeys(mem2, 'two').forward === 'KeyB' && loadKeys(mem2, 'one').forward === 'KeyW');

// 1-player set: giving Player 1 a key that is a default Player 2 key (here I) must work and survive a reload
const memI = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
saveKeys(rebind({ ...KEYS }, 'forward', 'KeyI').keys, memI, 'one');   // forward = I, and the hidden p2_forward is I too
const kI = loadKeys(memI, 'one');
check('1-player: forward = I survives a reload (hidden Player 2 key does not clash)', kI.forward === 'KeyI');
const listen = listenKeys(kI, 'one');
check('1-player: the game listens only to Player 1 keys', !Object.keys(listen).some((a) => a.startsWith('p2_')) && listen.forward === 'KeyI');
check('2-player: the game listens to both players', Object.keys(listenKeys(KEYS_2P, 'two')).length === Object.keys(KEYS_2P).length);

// Rebinding
const r1 = rebind(KEYS, 'forward', 'KeyT');
check('rebind to a free key', r1.keys.forward === 'KeyT' && r1.swappedWith === null);
const r2 = rebind(KEYS, 'forward', 'KeyS');
check('rebind to a used key swaps the two', r2.keys.forward === 'KeyS' && r2.keys.back === 'KeyW' && r2.swappedWith === 'back');
check('rebinding never makes a duplicate', new Set(Object.values(r2.keys)).size === Object.keys(KEYS).length);
const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
saveKeys(r1.keys, mem);
check('saved keys come back', loadKeys(mem).forward === 'KeyT');
mem.d['hyperdrive.keys.v1'] = JSON.stringify({ forward: 'KeyS' });   // duplicate of "back"
check('a broken save falls back to the defaults', loadKeys(mem).forward === 'KeyW');
check('no storage = defaults', loadKeys(undefined).forward === 'KeyW');
check('key names are readable', keyName('KeyW') === 'W' && keyName('ArrowUp') === '↑' && keyName('Space') === 'Space');

// Speed steps
const S = PHYSICS.drive.speedSteps;
check('speed steps are 25 / 50 / 75 / 100', JSON.stringify(S) === '[25,50,75,100]');
check('up goes 50 -> 75', stepSpeed(50, +1, S) === 75);
check('down goes 50 -> 25', stepSpeed(50, -1, S) === 25);
check('speed stops at 100 and at 25', stepSpeed(100, +1, S) === 100 && stepSpeed(25, -1, S) === 25);

// Match timer
const t = new MatchTimer();
check('timer shows 2:30 before the start', t.text === '2:30' && t.state === 'idle');
t.advance(5); check('timer waits until Play', t.text === '2:30');
t.start();
for (let i = 0; i < 120 * 10; i++) t.advance(1 / 120);
check('after 10 s it shows 2:20', t.text === '2:20', t.text);
check('LEVEL UP is off at 2:20', !t.levelUp);
for (let i = 0; i < 120 * 110; i++) t.advance(1 / 120);
check('LEVEL UP starts with 30 s left', t.levelUp && t.text === '0:30', t.text);
for (let i = 0; i < 120 * 31; i++) t.advance(1 / 120);
check('timer ends at 0:00 and stops', t.state === 'over' && t.text === '0:00');
check(`match length is ${MATCH.durationSeconds} s (2:30)`, MATCH.durationSeconds === 150);

// Claw toggle and speed scale on a real robot
const { RAPIER, world } = await createWorld();
const scene = new THREE.Scene();
buildField({ scene, RAPIER, world });
const robot = new Robot({ scene, RAPIER, world, squad: 'red' });
const C = PHYSICS.claw, dt = 1 / 120;
const run = (sec) => { for (let i = 0; i < sec * 120; i++) { robot.setManipulator(0, 0, dt); } };
check('claw starts at the open position', robot.clawDeg === C.openDeg, String(robot.clawDeg));
robot.toggleClaw(); run(2);
check('E once: claw goes to the closed position', robot.clawDeg === C.closeDeg, String(robot.clawDeg));
robot.toggleClaw(); run(2);
check('E again: claw goes back to the open position', robot.clawDeg === C.openDeg, String(robot.clawDeg));
robot.toggleClaw(); run(0.1);
check('claw moves at servo speed, not instantly', robot.clawDeg > C.openDeg && robot.clawDeg < C.closeDeg, robot.clawDeg.toFixed(1));
robot.clawCloseLimit = C.holdDeg; run(2);
check('a ring between the fingers stops the claw', Math.abs(robot.clawDeg - C.holdDeg) < 1e-9, String(robot.clawDeg));
check('open position is wider than the CAD pose', C.openDeg < 0);
robot.clawCloseLimit = null;
robot.setSpeedScale(50); for (let i = 0; i < 120; i++) robot.setDrive(1, 1, dt);
check('50 % speed halves the wheel speed', Math.abs(robot.state.v - PHYSICS.drive.maxWheelSpeed / 2) < 1e-9, robot.state.v.toFixed(2));
robot.setSpeedScale(100); for (let i = 0; i < 120; i++) robot.setDrive(1, 1, dt);
check('100 % speed is full speed', Math.abs(robot.state.v - PHYSICS.drive.maxWheelSpeed) < 1e-9);

console.log(failures === 0 ? '\nAll controls checks passed.' : `\n${failures} controls check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
