// src/main.js
// Starts everything and runs the loop: builds the field and a match, connects your keys, draws each frame.

import * as THREE from 'three';
import { PHYSICS } from '../config/physics.js';
import { KEYS, actionFor } from '../config/controls.js';
import { loadKeys } from './game/keymap.js';
import { createWorld, FixedClock } from './game/world.js';
import { buildField } from './game/fieldBuild.js';
import { Cameras } from './game/cameras.js';
import { Input } from './game/input.js';
import { loadModel } from './game/modelLoader.js';
import { Match } from './game/match.js';
import { setBotLevel } from '../config/bots.js';
import { makeSpaceBackground, makeStarfield } from './game/starfield.js';
import { Hud } from './ui/hud.js';
import { Menus, loadOptions } from './ui/menus.js';
import { startTuner } from './ui/tuner.js';

const PRESS_ACTIONS = ['clawToggle', 'starburst', 'speedDown', 'speedUp', 'cargo', 'hpCore', 'hpPayload'];

// Loading screen: a few named steps with how much of the bar each one fills.
function makeLoader() {
  const fill = document.getElementById('loader-fill');
  const status = document.getElementById('loader-status');
  let done = 0;
  return {
    step(label, weight) {
      status.textContent = label;
      done += weight;
      fill.style.width = `${Math.min(100, Math.round(done * 100))}%`;
    },
    hide() {
      status.textContent = 'Ready';
      fill.style.width = '100%';
      setTimeout(() => { document.getElementById('loading').hidden = true; }, 200);
    },
  };
}

async function main() {
  const options = loadOptions();
  const autoPlay = location.hash === '#play';
  if (autoPlay) history.replaceState(null, '', location.pathname + location.search);
  const loader = makeLoader();
  loader.step('Booting up...', 0.05);

  // --- Drawing setup ---
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  document.getElementById('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = makeSpaceBackground();
  scene.add(makeStarfield());
  scene.add(new THREE.HemisphereLight(0xeaf0ff, 0x5a6075, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2.8);
  sun.position.set(2.5, 5, -1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 12 });
  scene.add(sun);
  // Soft squad-colour accent lights, like a stage, one over each Squad's side of the field.
  const redGlow = new THREE.PointLight(0xff6a5a, 0.9, 8, 2);
  redGlow.position.set(-1.6, 1.7, -1.6);
  const blueGlow = new THREE.PointLight(0x5a8cff, 0.9, 8, 2);
  blueGlow.position.set(1.6, 1.7, 1.6);
  scene.add(redGlow, blueGlow);

  // --- Physics world (Realistic mode steps faster) ---
  loader.step('Spinning up physics...', 0.15);
  const { RAPIER, world } = await createWorld();
  const hz = options.mode === 'realistic' ? PHYSICS.realistic.stepRateHz : PHYSICS.world.stepRateHz;
  world.timestep = 1 / hz;

  // --- Models and field ---
  loader.step('Loading arena...', 0.3);
  const arenaModel = await loadModel('arena');
  if (arenaModel.group) {
    arenaModel.group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    scene.add(arenaModel.group);
  }
  loader.step('Calibrating field...', 0.15);
  buildField({ scene, RAPIER, world, hideLooks: !!arenaModel.group });
  loader.step('Loading robot...', 0.2);
  const robotModel = await loadModel('robot');
  const makeModel = () => (robotModel.group ? robotModel.group.clone(true) : null);

  loader.step('Pairing ESP Wi-Fi...', 0.1);
  setBotLevel(options.difficulty);
  const keys = loadKeys();
  const input = new Input(keys);
  input.enabled = false;
  const match = new Match({ scene, RAPIER, world, makeModel, mode: options.mode, setup: options.setup, input });
  const p1 = match.players[1];
  const humans = [match.players[1], match.players[2]].filter(Boolean);
  const cameras = new Cameras(renderer, humans, p1 ? p1.squad : 'red');
  if (cameras.split) { document.getElementById('split-labels').hidden = false; }

  for (const n of Object.keys(match.players).map(Number)) {
    for (const a of PRESS_ACTIONS) input.whenPressed(actionFor(n, a), () => match.press(n, a));
  }
  input.whenPressed('switchCamera', () => cameras.toggle());

  const hud = new Hud({ robot: robotModel.status, arena: arenaModel.status, keys });
  hud.showKeys(keys, Object.keys(match.players).map(Number));
  const restart = (opts) => { location.hash = '#play'; location.reload(); void opts; };
  let paused = true;
  const menus = new Menus({
    keys, input, defaults: KEYS,
    onPlay: (opts) => {
      if (opts.setup !== options.setup || opts.mode !== options.mode || opts.difficulty !== options.difficulty || match.ended) return restart(opts);
      if (!match.started) match.start();
      paused = false;
      menus.showPlaying();
    },
    onAgain: () => restart(options),
    onHome: () => { paused = true; },
    onKeysChanged: (k) => { input.setKeymap(k); hud.showKeys(k, Object.keys(match.players).map(Number)); },
  });
  if (location.search.includes('tune')) startTuner();
  if (location.search.includes('debug')) window.__hd = { match, cameras, input, keys, world, RAPIER }; // for testing only

  const clock = new FixedClock((dt) => match.step(dt), hz);
  loader.hide();
  if (autoPlay) { match.start(); paused = false; menus.showPlaying(); } else menus.showHome();

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    cameras.resize(window.innerWidth, window.innerHeight);
  });

  let last = performance.now();
  let overShown = false;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused || !match.started) clock.advance(dt);
    match.frame(paused && match.started ? 0 : dt);
    menus.updateBar(match);
    menus.updateFeed(match);
    hud.update({ cameraMode: cameras.mode, match });
    if (match.ended && !overShown) { overShown = true; paused = true; menus.showOver(match); }
    if (cameras.mode === 'orbit') cameras.controls.update();
    cameras.update(dt);
    document.getElementById('split-labels').hidden = !cameras.split;
    cameras.render(renderer, scene);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

main().catch((err) => {
  console.error(err);
  const box = document.getElementById('error');
  box.hidden = false;
  box.textContent = 'The game could not start: ' + err.message + ' (open the browser console with F12 for details)';
});
