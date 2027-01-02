// src/main.js
// Starts everything and runs the loop: builds the field and a match, connects your keys, draws each frame.

import * as THREE from 'three';
import { PHYSICS } from '../config/physics.js';
import { KEYSETS, actionFor } from '../config/controls.js';
import { loadKeys, listenKeys } from './game/keymap.js';
import { applySavedSettings, startSettings, settingsAccess } from './ui/settings.js';
import { createWorld, FixedClock } from './game/world.js';
import { buildField } from './game/fieldBuild.js';
import { createLooks } from './game/looks.js';
import { startHomeView } from './ui/homeview.js';
import { startSidebar } from './ui/sidebar.js';
import { startKeyShow } from './ui/keyshow.js';
import { CAMERA } from '../config/camera.js';
import { Cameras } from './game/cameras.js';
import { Input } from './game/input.js';
import { loadModel } from './game/modelLoader.js';
import { Match } from './game/match.js';
import { setBotLevel } from '../config/bots.js';
import { makeSpaceBackground, makeStarfield } from './game/starfield.js';
import { Hud } from './ui/hud.js';
import { startGamepad } from './ui/gamepad.js';
import { Menus, loadOptions } from './ui/menus.js';
import { startTuner } from './ui/tuner.js';
import { Tutorial } from './ui/tutorial.js';
import { startMentor } from './ui/mentor.js';
import { TouchControls, wantsTouch } from './ui/touch.js';
import { startPhoneLayout } from './ui/phone.js';
import { startOffline } from './ui/offline.js';
import { startMusic } from './ui/music.js';
import { startSocial } from './ui/social.js';
import { startAccount } from './ui/account.js';
import { startShards } from './ui/shards.js';
import { startBoard } from './ui/board.js';
import { startTraining } from './ui/training.js';
import { matchFacts } from './game/rewards.js';
import { startPopups } from './ui/popups.js';
import { playIntro, shouldPlayIntro } from './ui/intro.js';
import { DEVICES } from '../config/device.js';
import { EASY } from '../config/easy.js';
import { Assist } from './game/assist.js';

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
  // #tutorial1 / #tutorial2 start the tutorial (one robot, or two with split screen); the saved Home page choices are left alone.
  const tut = location.hash === '#tutorial1' ? 1 : location.hash === '#tutorial2' ? 2 : 0;
  if (tut) { options.setup = tut === 1 ? 'solo' : 'tutorial2'; options.mode = 'arcade'; }
  const autoPlay = location.hash === '#play' || tut > 0;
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
  const hemisphere = new THREE.HemisphereLight(0xeaf0ff, 0x5a6075, 1.7);
  scene.add(hemisphere);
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
  const easy = options.easy === 'on' && !tut;
  if (easy) for (const [path, v] of Object.entries(EASY.physics)) { const [g, k] = path.split('.'); PHYSICS[g][k] = v; }   // Easy mode numbers (config/easy.js)
  applySavedSettings();      // sliders from the Settings panel, saved last time (they win over Easy mode)
  // Two key sets: 1 player (the usual keys) and 2 players (Player 1 left half, Player 2 right half). The match uses the one that fits.
  const keysets = { one: loadKeys(undefined, 'one'), two: loadKeys(undefined, 'two') };
  const input = new Input(keysets.one);   // switched to the right set just below, once we know how many people play
  input.enabled = false;
  const match = new Match({ scene, RAPIER, world, makeModel, mode: options.mode, setup: options.setup, input });
  const p1 = match.players[1];
  const looks = createLooks({ scene, arena: arenaModel.group, match, lights: { hemisphere, sun, squad: [redGlow, blueGlow] } });
  looks.set(options.arena);
  const activeSet = Object.keys(match.players).length > 1 ? 'two' : 'one';
  const keys = keysets[activeSet];
  input.setKeymap(listenKeys(keys, activeSet));
  const humans = [match.players[1], match.players[2]].filter(Boolean);
  if (tut) match.tutorial = true;
  const cameras = new Cameras(renderer, humans, p1 ? p1.squad : 'red', tut ? CAMERA.tutorial : CAMERA.chase, !tut);
  if (tut === 1) { cameras.mode = 'chase'; cameras.resize(window.innerWidth, window.innerHeight); }   // one player: a close chase camera, no split
  if (cameras.split) { document.getElementById('split-labels').hidden = false; }

  for (const n of Object.keys(match.players).map(Number)) {
    for (const a of PRESS_ACTIONS) input.whenPressed(actionFor(n, a), () => match.press(n, a));
  }
  input.whenPressed('switchCamera', () => cameras.toggle());

  const hud = new Hud({ robot: robotModel.status, arena: arenaModel.status, keysets, players: Object.keys(match.players).map(Number), easy });
  const assist = easy ? new Assist({ robots: Object.values(match.players), elements: match.elements }) : null;   // green pole glow
  const testMode = options.testMode === 'on' && !tut;
  const popups = startPopups({ setup: options.setup, difficulty: options.difficulty, assist: easy });   // "+5 CORE" under the timer
  document.getElementById('testbadge').hidden = !testMode;
  const restart = (opts) => { location.hash = '#play'; location.reload(); void opts; };
  let paused = true;
  const music = startMusic();
  const social = startSocial();   // the Share and Feedback buttons and pop-ups
  const account = startAccount(); // sign in with email, or play as a guest
  const shards = startShards();   // Shards and ranking points (config/rewards.js)
  const board = startBoard();     // the leaderboard button (under Sign in)
  // secure training mode (More -> Training): only matches a person drives, never the tutorial
  const training = startTraining({ match, allowed: !tut && Object.keys(match.players).length > 0,
    info: { mode: options.mode, setup: options.setup, difficulty: options.difficulty, assist: easy, testMode, device: options.device } });
  const menus = new Menus({
    keysets, activeSet, input,
    onShow: (which) => { music(which); account.screen(which); social.screen(which); shards.screen(which); board.screen(which); },
    onPlay: (opts) => {
      if (tut || opts.setup !== options.setup || opts.mode !== options.mode || opts.easy !== options.easy || opts.device !== options.device || opts.difficulty !== options.difficulty || opts.testMode !== options.testMode || match.ended) return restart(opts);
      if (!match.started) match.start();
      paused = false;
      menus.showPlaying();
    },
    onAgain: () => restart(options),
    onLook: (name) => looks.set(name),
    onHome: () => { paused = true; },
    onScreen: (playing) => settingsAccess(playing, testMode),
    onKeysChanged: (set) => { if (set === activeSet) input.setKeymap(listenKeys(keysets[set], set)); hud.showKeys(); },
  });
  // End game: the button, or Cmd/Ctrl + Delete (Backspace). It asks first, so a stray key press cannot end a match.
  // While the question is open the match is paused; pressing the shortcut again counts as "yes", Escape as "no".
  const confirmBox = document.getElementById('endconfirm');
  const askEnd = () => {
    if (tut || !match.started || match.ended || !confirmBox.hidden || !input.enabled) return;
    confirmBox.hidden = false; paused = true; input.enabled = false;
  };
  const closeEnd = (end) => {
    if (confirmBox.hidden) return;
    confirmBox.hidden = true; paused = false; input.enabled = true; input.held.clear();
    if (end) match.endNow();
  };
  document.getElementById('end-btn').onclick = (e) => { e.currentTarget.blur(); askEnd(); };
  document.getElementById('end-yes').onclick = () => closeEnd(true);
  document.getElementById('end-no').onclick = () => closeEnd(false);
  window.addEventListener('keydown', (e) => {
    if (!confirmBox.hidden && e.code === 'Escape') { e.preventDefault(); closeEnd(false); return; }
    if ((e.metaKey || e.ctrlKey) && (e.code === 'Backspace' || e.code === 'Delete')) {
      e.preventDefault();
      if (confirmBox.hidden) askEnd(); else closeEnd(true);
    }
  });
  startSettings();
  startSidebar();                              // More (top right of Home) -> all settings
  startKeyShow({ input, match, keys });        // lights up the keys you press
  const drawHome = startHomeView({ renderer, scene, match });   // your robot behind the Home menu
  if (wantsTouch()) startPhoneLayout();   // smaller buttons and fewer of them (src/ui/phone.css)
  startOffline();      // the Home screen's "Save for offline" button (nothing is saved unless it is pressed)
  if (location.search.includes('tune')) startTuner();
  if (location.search.includes('debug')) window.__hd = { match, cameras, input, keys, world, RAPIER, get assist() { return assist; } }; // for testing only

  const clock = new FixedClock((dt) => match.step(dt), hz);
  if (!autoPlay && shouldPlayIntro()) playIntro(robotModel.group, options.intro);   // the opening animation sits on top of the loading screen and the Home screen
  loader.hide();
  const touch = wantsTouch() ? new TouchControls(input) : null;
  if (touch) document.body.classList.add('touch');   // on-screen buttons on phones and iPads (or add ?touch to the address)
  startGamepad({ input, match });                    // game controllers
  let tutorial = null;
  if (autoPlay) {
    if (tut) document.body.classList.add('tutorial');   // set first, so the music knows this is not a match
    match.start(); paused = false; menus.showPlaying();
    if (tut) {
      document.getElementById('scorebar').style.display = 'none';   // the tutorial has no score
      document.getElementById('keys-btn').hidden = true;   // the tutorial cards already show the keys
      tutorial = new Tutorial({ input, keys, match, players: Object.keys(match.players).map(Number), onExit: () => { location.hash = ''; location.reload(); } });
      const mentors = startMentor({ scene, RAPIER, world, makeModel, match, tutorial, cameras, keys });   // the golden guide robot
      if (window.__hd) Object.assign(window.__hd, { tutorial, mentors });
    }
  } else menus.showHome();

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    cameras.resize(window.innerWidth, window.innerHeight);
  });

  let last = performance.now();
  let overShown = false;
  const minFrameMs = (1000 / (DEVICES[options.device] ?? DEVICES.laptop).fps) * 0.9;   // Laptop 60 fps, Mobile 30 fps
  function frame(now) {
    if (now - last < minFrameMs) { requestAnimationFrame(frame); return; }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.body.classList.contains('intro-on')) { requestAnimationFrame(frame); return; }   // the intro covers the screen
    if (!paused || !match.started) clock.advance(dt);
    match.frame(paused && match.started ? 0 : dt);
    training.update(paused);
    looks.update();
    menus.updateBar(match);
    if (tutorial) tutorial.update(dt);
    if (assist) assist.update();
    if (touch) { touch.show(input.enabled && !match.ended); touch.update(match); }
    menus.updateFeed(match);
    popups.update(match);
    hud.update({ cameraMode: cameras.mode, match });
    if (match.ended && !overShown) {
      overShown = true; paused = true; menus.showOver(match);
      training.finished();
      shards.matchFinished(testMode ? null : matchFacts(match, { setup: options.setup, difficulty: options.difficulty, assist: easy }));
      // a full match that somebody played (not the tutorial, "Watch bots" or End game)
      if (!tut && !match.endedEarly && Object.keys(match.players).length) {
        social.matchFinished();
        account.matchFinished(match.score[match.players[1].squad].total);   // saved only if signed in
      }
    }
    if (cameras.mode === 'orbit') cameras.controls.update();
    cameras.update(dt);
    const onHome = !document.getElementById('home').hidden;
    document.getElementById('split-labels').hidden = onHome || !cameras.split;
    if (onHome) drawHome(); else cameras.render(renderer, scene);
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
