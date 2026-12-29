// src/ui/mentor.js
// The golden mentor robot in the tutorial. Before each lesson it takes over your screen (or your half), shows the move
// with its key lit in gold, then hands back to you. For "pick up" and "score" it really plays, using the bot driver.
import * as THREE from 'three';
import './mentor.css';
import { actionFor, KEY_LABELS } from '../../config/controls.js';
import { keyName } from '../game/keymap.js';
import { Robot } from '../game/robot.js';
import { Claw } from '../game/claw.js';
import { Bot } from '../game/bot.js';
import { inSourceZone, inDropZone } from '../game/geometry.js';

const GOLD = 0xffc933;

// One lesson per tutorial card (same order as STEPS in tutorial.js).
// moves: [action, seconds] the mentor acts out. auto: 'pick' or 'score' = the mentor plays it for real.
const LESSONS = {
  'Drive': { say: 'Watch me. This drives forward, then back.', moves: [['forward', 1.4], ['back', 1.4]] },
  'Turn': { say: 'Turning on the spot, both ways.', moves: [['turnLeft', 1.2], ['turnRight', 1.2]] },
  'Arm': { say: 'Arm up, then arm down.', moves: [['armUp', 1.3], ['armDown', 1.3]] },
  'Claw': { say: 'One key closes the claw and opens it again.', moves: [['clawToggle', 1], ['clawToggle', 1]] },
  'Speed': { say: 'Slower is more exact. Faster crosses the field.', moves: [['speedDown', 1], ['speedUp', 1]] },
  'Cargo Bay': { say: 'This tips the Payload out of the back.', moves: [['cargo', 1.4]] },
  'Challenge: pick up a CORE': { say: 'Arm low, CORE between the fingers, close, lift. Watch.', auto: 'pick' },
  'Challenge: score a CORE': { say: 'Now onto a pole in our colour, and let go.', auto: 'score' },
  'Challenge: take a Golden CORE': { say: 'The Vault is open. Straight at the opening, close on the bottom CORE, back out.', auto: 'gold' },
  'Challenge: score the Payload': { say: 'Payload from the Source Zone, then back into the Drop Zone and tip it out.', auto: 'payload' },
  'Challenge: climb the Space Station': { say: 'Up the ramp, and stop in the middle.', auto: 'climb' },
};

function paintGold(robot) {
  const gold = new THREE.MeshStandardMaterial({ color: GOLD, emissive: 0xb07d00, emissiveIntensity: 0.55, metalness: 0.1, roughness: 0.5, flatShading: true });
  robot.visual.traverse((o) => { if (o.isMesh) o.material = gold; });
  robot.addOutline(0xfff0a8);
}

export function startMentor({ scene, RAPIER, world, makeModel, match, tutorial, cameras, keys }) {
  const mentors = [];
  let extraStep = [];                     // functions run before each physics step while a demo is on
  const origStep = match.step.bind(match);
  match.step = (dt) => { for (const f of extraStep) f(dt); origStep(dt); };
  // the Space Station must feel the mentor's weight too, so it tips like it would for any robot
  const origUpdate = match.elements.update.bind(match.elements);
  match.elements.update = (dt, robots) => origUpdate(dt, [...robots, ...mentors.filter((m) => m.lesson?.auto === 'climb').map((m) => m.robot)]);

  tutorial.ps.forEach((p, index) => {
    const squad = p.robot.squad;
    const robot = new Robot({ scene, RAPIER, world, squad, slot: 1, model: makeModel(), mode: match.mode, name: 'Mentor' });
    robot.claw = new Claw({ robot, elements: match.elements });
    robot.setSpeedScale(60);
    paintGold(robot);
    robot.payload = match.elements.addPayload(squad, robot.id);

    const frame = Object.assign(document.createElement('div'), { className: `mentor-frame ${tutorial.ps.length > 1 ? `p${p.n}-half` : 'solo'}`, hidden: true });
    frame.innerHTML = '<div class="mentor-ui"><div class="mentor-keys"></div><div class="mentor-say"></div><button class="btn small">Skip demo</button></div>';
    document.body.appendChild(frame);
    const m = { p, index, robot, frame, lesson: null, seen: -1, bot: null, t: 0, move: 0, acted: -1, age: 0, done: 0, keys: '' };
    frame.querySelector('button').onclick = (e) => { e.currentTarget.blur(); finish(m); };
    m.stepFn = (dt) => act(m, dt);
    mentors.push(m);
  });

  const showKeys = (m, actions) => {
    const html = actions.map((a) => {
      const pad = window.hdPadGlyph?.(a, m.p.n);
      return `<div><b>${pad ?? keyName(keys[actionFor(m.p.n, a)])}</b>${KEY_LABELS[a]}</div>`;
    }).join('');
    if (html !== m.keys) { m.keys = html; m.frame.querySelector('.mentor-keys').innerHTML = html; }
  };

  function begin(m, lesson) {
    m.lesson = lesson; m.t = 0; m.move = 0; m.acted = -1; m.age = 0; m.done = 0; m.bot = null;
    m.p.demo = true;                                   // the card waits, and your presses do not count yet
    m.p.el.classList.add('mentor-hidden');
    m.frame.hidden = false;
    m.frame.querySelector('.mentor-say').textContent = lesson.say;
    cameras.players[m.index] = m.robot;                // the camera flies over to the mentor
    if (lesson.auto) {
      if ((lesson.auto === 'pick' || lesson.auto === 'score') && !m.robot.claw.held) match.elements.hpPlaceCore(m.robot.squad);
      m.bot = new Bot(m.robot, match);
      // only the Payload lesson fetches a Payload; before, the pick and score demos went off to get one first
      if (lesson.auto === 'pick' || lesson.auto === 'score') m.bot.wantsPayload = () => false;
      m.robot.setSpeedScale(70);
      if (lesson.auto === 'score' && m.robot.claw.held) m.bot.set('lift', m.robot.claw.held);
      if (lesson.auto === 'payload' || lesson.auto === 'climb') {
        if (m.robot.claw.held) m.robot.claw.release();
        home(m);
        m.robot.setSpeedScale(90);
        m.bot.keepingAway = () => false;                 // the clock stands still, so do not wait for LEVEL UP
        m.bot.set(lesson.auto === 'payload' ? 'getPayload' : 'dock', null);
      }
      if (lesson.auto === 'gold') startGold(m);
    }
    extraStep.push(m.stepFn);
  }

  // open this Squad's Vault and send the mentor to its bottom Golden CORE
  function startGold(m) {
    const squad = m.robot.squad, side = squad === 'red' ? 1 : -1;
    match.starburst[squad] = { active: true, at: match.timer.remaining };
    match.elements.openVault(squad);
    if (m.robot.claw.held) m.robot.claw.release();
    home(m);
    m.robot.body.setTranslation({ x: -0.8 * side, y: m.robot.centreY + 0.001, z: 1.25 * side }, true);   // near the Vault, so the demo is short
    m.bot.wantsPayload = () => false;
    m.bot.keepingAway = () => false;
    const ring = match.elements.vaults[squad].rings.find((g) => g.state === 'floor' && match.elements.vaultRank(g) === 0);
    if (ring) m.bot.set('approach', ring);
  }

  // put the mentor back where it started, out of everybody's way
  function home(m) {
    const { x, z, yaw } = m.robot.start;
    m.robot.body.setTranslation({ x, y: m.robot.centreY + 0.001, z }, true);
    m.robot.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    m.robot.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    m.robot.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  // take the mentor's Payload off the field again, so the Drop Zone is free for yours
  function putAwayPayload(m) {
    const q = m.robot.payload;
    m.robot.cargo = null; m.robot.cargoMove = 0; m.robot.cargoTilt = 0;
    q.state = 'reserve'; q.body.setEnabled(false); q.mesh.visible = false; q.fromCargo = false;
  }

  function finish(m) {
    if (!m.lesson) return;
    extraStep = extraStep.filter((f) => f !== m.stepFn);
    if (m.lesson.auto === 'score' && m.robot.claw.held) m.robot.claw.release();
    m.robot.setDrive(0, 0, 1 / 60);
    m.robot.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    m.robot.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (m.lesson.auto === 'payload') putAwayPayload(m);
    if (m.lesson.auto === 'gold') { if (m.robot.claw.held) m.robot.claw.release(); home(m); }
    if (m.lesson.auto === 'payload' || m.lesson.auto === 'climb') home(m);
    m.lesson = null; m.bot = null;
    m.p.demo = false;
    m.p.el.classList.remove('mentor-hidden');
    m.frame.hidden = true;
    showKeys(m, []);
    cameras.players[m.index] = m.p.robot;              // back to you
  }

  // runs once per physics step while the mentor is demonstrating
  function act(m, dt) {
    const L = m.lesson, r = m.robot;
    m.age += dt;
    if (m.age < 0.9) return;                           // let the camera arrive first
    if (L.auto) {
      const b = m.bot;
      const clawBefore = r.clawTargetDeg;
      b.update(dt);
      const c = b.cmd || { left: 0, right: 0 };
      const on = [];
      if (c.left + c.right > 0.25) on.push('forward'); else if (c.left + c.right < -0.25) on.push('back');
      if (c.right - c.left > 0.25) on.push('turnLeft'); else if (c.left - c.right > 0.25) on.push('turnRight');
      if (b.armDir > 0) on.push('armUp'); else if (b.armDir < 0) on.push('armDown');
      if (r.clawTargetDeg !== clawBefore) m.clawFlash = 0.6;
      if (m.clawFlash > 0) { m.clawFlash -= dt; on.push('clawToggle'); }
      showKeys(m, on);
      // the Payload goes into the Cargo Bay once the mentor stands in the Source Zone (the Human Player's job)
      if (b.state === 'getPayload' && !r.cargo && r.footprint().every((q) => inSourceZone(r.squad, q.x, q.z))) r.loadCargo(r.payload);
      if (r.cargoMove) on.push('cargo');
      const t = r.payload.body.translation();
      const delivered = L.auto === 'payload' && r.payload.state === 'floor' && inDropZone(r.squad, t.x, t.z) && b.state === 'dumpWait' && b.t > 1;
      const climbed = L.auto === 'climb' && b.state === 'docked' && b.t > 2;
      if (delivered || climbed) m.done = Math.max(m.done, 0.01);
      const picked = L.auto === 'pick' && r.claw.held && b.state !== 'grip' && r.armDeg > 20;
      const scored = L.auto === 'score' && (b.state === 'backoff');
      const v = match.elements.vaults[r.squad], held = r.claw.held;
      const gold = L.auto === 'gold' && held?.kind === 'gold' && Math.hypot(held.mesh.position.x - v.x, held.mesh.position.z - v.z) > 0.16;
      if (picked || scored || gold || m.done) m.done += dt;
      if (m.done > 1.2 || m.age > (L.auto === 'payload' || L.auto === 'climb' ? 100 : 40)) finish(m);
      return;
    }
    const move = L.moves[m.move];
    if (!move) { r.setDrive(0, 0, dt); r.setManipulator(0, 0, dt); showKeys(m, []); m.done += dt; if (m.done > 0.6) finish(m); return; }
    const [action, secs] = move;
    const drive = { forward: [1, 1], back: [-1, -1], turnLeft: [-0.7, 0.7], turnRight: [0.7, -0.7] }[action] || [0, 0];
    if (action === 'clawToggle' && m.acted !== m.move) { r.toggleClaw(); m.acted = m.move; }
    r.setDrive(drive[0], drive[1], dt);
    r.setManipulator(action === 'armUp' ? 1 : action === 'armDown' ? -1 : 0, 0, dt);
    showKeys(m, m.t < secs * 0.8 ? [action] : []);
    m.t += dt;
    if (m.t >= secs) { m.t = 0; m.move++; }
  }

  function watch() {
    let last = watch.last ?? performance.now();
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000); watch.last = now;
    for (const m of mentors) {
      m.robot.syncVisual(dt);
      m.robot.claw.update();
      if (tutorial.root.hidden) { finish(m); continue; }
      if (m.p.done) { finish(m); continue; }
      if (m.p.step !== m.seen) {
        finish(m);
        m.seen = m.p.step;
        const title = m.p.el.querySelector('.ttitle')?.firstChild?.textContent.trim();
        if (LESSONS[title]) begin(m, LESSONS[title]);
      }
    }
    requestAnimationFrame(watch);
  }
  requestAnimationFrame(watch);
  return mentors;
}
