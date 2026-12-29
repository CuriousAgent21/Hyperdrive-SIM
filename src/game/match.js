// src/game/match.js
// One match: the field elements, up to 4 robots (you, a second player, bots), the Human Players,
// the timer, scoring, STARBURST and automatic fouls. main.js only draws it and passes in key presses.

import * as THREE from 'three';
import { PHYSICS } from '../../config/physics.js';
import { FIELD } from '../../config/field.js';
import { STARBURST } from '../../config/rules.js';
import { BOT } from '../../config/bots.js';
import { actionFor } from '../../config/controls.js';
import { Elements } from './elements.js';
import { Robot } from './robot.js';
import { Claw } from './claw.js';
import { Bot } from './bot.js';
import { Planner } from './planner.js';
import { MatchTimer } from './matchTimer.js';
import { Fouls } from './fouls.js';
import { computeScore, randomStarMap, starburstThreshold, poleOfRing, ringInDropZone } from './scoring.js';
import { sidesFromKeys, sidesFromStick } from './tankDrive.js';
import { stepSpeed } from './speed.js';
import { inSourceZone, inDropZone, anyInside } from './geometry.js';

const other = (s) => (s === 'red' ? 'blue' : 'red');

// Who drives what. Each entry: { squad, slot, driver: 1 | 2 | 'bot' }
export const SETUPS = {
  solo:    [{ squad: 'red', slot: 0, driver: 1 }],
  onePlayer: [{ squad: 'red', slot: 0, driver: 1 }, { squad: 'red', slot: 1, driver: 'bot' },
              { squad: 'blue', slot: 0, driver: 'bot' }, { squad: 'blue', slot: 1, driver: 'bot' }],
  versus:  [{ squad: 'red', slot: 0, driver: 1 }, { squad: 'red', slot: 1, driver: 'bot' },
            { squad: 'blue', slot: 0, driver: 2 }, { squad: 'blue', slot: 1, driver: 'bot' }],
  coop:    [{ squad: 'red', slot: 0, driver: 1 }, { squad: 'red', slot: 1, driver: 2 },
            { squad: 'blue', slot: 0, driver: 'bot' }, { squad: 'blue', slot: 1, driver: 'bot' }],
  tutorial2: [{ squad: 'red', slot: 0, driver: 1 }, { squad: 'blue', slot: 0, driver: 2 }],   // the 2-player tutorial: one robot each, no bots
  bots:    [{ squad: 'red', slot: 0, driver: 'bot' }, { squad: 'red', slot: 1, driver: 'bot' },
            { squad: 'blue', slot: 0, driver: 'bot' }, { squad: 'blue', slot: 1, driver: 'bot' }],
};

export class Match {
  // makeModel: function returning a fresh copy of your robot model (or null for the placeholder box)
  constructor({ scene, RAPIER, world, makeModel = () => null, mode = 'arcade', setup = 'onePlayer', starMap = randomStarMap(), input = null }) {
    this.scene = scene; this.RAPIER = RAPIER; this.world = world;
    this.mode = mode;
    this.input = input;
    this.elements = new Elements({ scene, RAPIER, world });
    this.starMap = starMap;
    this.timer = new MatchTimer();
    this.fouls = new Fouls();
    this.fouls.onCall = (f) => this.say(`${f.size === 'major' ? 'MAJOR' : 'Minor'} foul ${f.id} on ${f.squad.toUpperCase()}${f.robot ? ` (${f.robot})` : ''}: ${f.text} (+${f.pts} to ${other(f.squad)})`, f.squad);
    this.time = 0;
    this.messages = [];                       // { time, text, squad }
    this.starburst = { red: { active: false, at: null }, blue: { active: false, at: null } };
    this.planner = new Planner(this.elements);
    this.robots = [];
    this.bots = [];
    this.players = {};                        // 1 / 2 -> robot
    this.colliderRobot = new Map();
    for (const s of (SETUPS[setup] || SETUPS.onePlayer)) {
      const robot = new Robot({ scene, RAPIER, world, squad: s.squad, slot: s.slot, model: makeModel(), mode,
        name: s.driver === 'bot' ? `${s.squad} bot ${s.slot + 1}` : `Player ${s.driver}` });
      robot.claw = new Claw({ robot, elements: this.elements });
      robot.driver = s.driver;
      robot.payload = this.elements.addPayload(s.squad, robot.id);
      for (const c of [...robot.chassisParts, ...robot.armColliders.map((a) => a.collider)]) this.colliderRobot.set(c.handle, robot);
      this.robots.push(robot);
      if (s.driver === 'bot') { const b = new Bot(robot, this); robot.bot = b; this.bots.push(b); robot.addOutline(FIELD.squads[s.squad].color); }
      else { this.players[s.driver] = robot; robot.speedPercent = PHYSICS.drive.startSpeedPercent; robot.setSpeedScale(robot.speedPercent); }
    }
    this.humanSquads = new Set(Object.values(this.players).map((r) => r.squad));
    this.hpClock = { red: 0, blue: 0 };
    this.checkClock = 0;
    this.ringMoves = new Map();
    this.scoredSet = new Set();
    this.score = computeScore(this.#scoreArgs());
    this.ended = false;
    this.endedEarly = false;
    this.tutorial = false;                    // main.js sets this for the tutorial: the clock stands still and nothing is scored as a foul
  }

  get started() { return this.timer.state !== 'idle'; }
  start() { this.timer.start(); this.say('Match start! The STAR MAP is shown at the top.'); }
  say(text, squad = null) { this.messages.push({ time: this.time, text, squad }); }

  // ---------- player actions (key presses) ----------
  press(player, action) {
    const robot = this.players[player];
    if (!robot || this.timer.state !== 'running') return;
    switch (action) {
      case 'clawToggle': {
        robot.toggleClaw();
        const v = this.elements.vaults[robot.squad], g = robot.grabWorld(new THREE.Vector3());
        if (!v.open && Math.hypot(g.x - v.x, g.z - v.z) < 0.25) this.say('The Vault is locked until your STARBURST is active.', robot.squad);
        break;
      }
      case 'cargo': this.cargo(robot); break;
      case 'starburst':
        if (this.tutorial) this.say('In a match you press this once your Squad has scored enough CORE. Pressing it early is a Major foul.', robot.squad);
        else this.pressStarburst(robot.squad, robot.name);
        break;
      case 'hpCore': this.hpCore(robot.squad); break;
      case 'hpPayload': this.hpPayload(robot.squad); break;
      case 'speedUp': case 'speedDown': {
        robot.speedPercent = stepSpeed(robot.speedPercent ?? PHYSICS.drive.startSpeedPercent, action === 'speedUp' ? 1 : -1, PHYSICS.drive.speedSteps);
        robot.setSpeedScale(robot.speedPercent);
        break;
      }
    }
  }

  cargo(robot) {
    if (robot.cargo) { robot.dumpCargo(); return; }
    const t = robot.body.translation(), yaw = robot.yaw();
    const bx = t.x - Math.sin(yaw) * 0.22, bz = t.z - Math.cos(yaw) * 0.22;     // just behind the robot
    const p = this.elements.payloads.find((q) => q.squad === robot.squad && q.state === 'floor'
      && Math.hypot(q.body.translation().x - bx, q.body.translation().z - bz) < 0.16 && inSourceZone(robot.squad, q.body.translation().x, q.body.translation().z));
    if (p) robot.loadCargo(p);
  }

  hpCore(squad) {
    const robotInZone = this.robots.some((r) => r.squad === squad && anyInside(r.footprint(), (x, z) => inSourceZone(squad, x, z)));
    const ring = this.elements.hpPlaceCore(squad);
    if (ring && robotInZone) this.fouls.call(squad, 'G4.10', `${squad} Human Player`);
    if (!ring) this.say(this.elements.hpReserve[squad] <= 0 ? 'No CORE left for the Human Player.' : 'No room in the Source Zone.', squad);
  }

  hpPayload(squad) {
    // The Payload only ever goes INTO a Cargo Bay (never onto the floor, where it gets in the way).
    const mine = this.robots.filter((r) => r.squad === squad && !r.bot);
    const need = mine.filter((r) => !r.cargo && r.payload?.state === 'reserve');
    if (!need.length) return;
    const robot = need.find((r) => r.footprint().every((q) => inSourceZone(squad, q.x, q.z)));
    if (robot) { robot.loadCargo(robot.payload); this.say(`Payload loaded onto ${robot.name}.`, squad); return; }
    this.say('Drive fully into your Source Zone and stop: the Payload loads into your Cargo Bay by itself.', squad);
  }

  pressStarburst(squad, who = '') {
    const sb = this.starburst[squad];
    if (sb.active) return;
    const s = this.score[squad];
    const early = s.payloadScored && s.coresScored >= starburstThreshold(true);
    if (early) this.#activate(squad, `${squad.toUpperCase()} pressed the STARBURST button!`);
    else this.fouls.call(squad, 'H1', who, s.payloadScored ? `STARBURST button pressed with only ${s.coresScored} CORE scored (need ${starburstThreshold(true)})` : 'STARBURST button pressed before scoring a Payload');
  }

  #activate(squad, text) {
    this.starburst[squad] = { active: true, at: this.timer.remaining };
    this.elements.setStarburstGlow(squad);
    this.elements.openVault(squad);
    this.say(`${text} STARBURST: the ${squad} Vault is open - get the Golden CORE!`, squad);
  }

  // ---------- every physics step ----------
  step(dt) {
    const running = this.timer.state === 'running';
    for (const r of this.robots) r.disabled = !running;
    for (const r of this.robots) {
      if (r.bot) { if (running) r.bot.update(dt); else { r.setDrive(0, 0, dt); r.setManipulator(0, 0, dt); } continue; }
      const inp = this.input, a = (n) => (inp ? inp.down(actionFor(r.driver, n)) : false);
      const sides = sidesFromKeys({ forward: a('forward'), back: a('back'), turnLeft: a('turnLeft'), turnRight: a('turnRight') });
      // A controller stick (up to 100 %) takes over from the on/off keys while it is pushed
      const stick = inp?.enabled ? inp.sticks[r.driver] : null;
      const push = stick ? sidesFromStick(stick.x, stick.y) : null;
      const analog = push && (push.left || push.right);
      r.setSpeedScale(analog ? 100 : r.speedPercent);
      const drive = analog ? push : sides;
      r.setDrive(drive.left, drive.right, dt);
      r.setManipulator((a('armUp') ? 1 : 0) - (a('armDown') ? 1 : 0), 0, dt);
    }
    this.elements.update(dt, this.robots);
    this.world.step();
    if (running) {
      this.time += dt;
      if (!this.tutorial) this.timer.advance(dt);
      for (const r of this.robots) {
        if (r.bot) continue;
        const still = Math.hypot(r.body.linvel().x, r.body.linvel().z) < 0.05 && r.footprint().every((q) => inSourceZone(r.squad, q.x, q.z));
        r.waitInSource = still ? (r.waitInSource || 0) + dt : 0;
      }
      this.#humanPlayers(dt);
      if (this.timer.state === 'over') this.#end();
    }
  }

  // Bot Squads' Human Players keep a couple of CORE in their Source Zone.
  #humanPlayers(dt) {
    for (const sq of ['red', 'blue']) {
      const human = this.humanSquads.has(sq);
      if (human && !BOT.autoHumanPlayer) continue;     // a person's Squad: only works by itself if BOT.autoHumanPlayer is on
      // Payload into a robot waiting in the Source Zone: a bot that asked for it, or (if allowed) a robot a person drives
      for (const r of this.robots) {
        if (r.squad !== sq || r.cargo || r.payload?.state !== 'reserve') continue;
        const waiting = r.bot ? r.bot.state === 'getPayload' : (BOT.autoPayloadForPlayers && r.waitInSource > BOT.playerPayloadWait);
        if (!waiting) continue;
        if (r.footprint().every((q) => inSourceZone(sq, q.x, q.z)) && Math.hypot(r.body.linvel().x, r.body.linvel().z) < 0.05) { r.loadCargo(r.payload); if (!r.bot) this.say(`Payload loaded onto ${r.name}.`, sq); }
      }
      const s = this.score[sq];
      // the STARBURST button is still pressed by a person on a person's Squad (that is their strategy choice)
      if (!human && !this.starburst[sq].active && s.payloadScored && s.coresScored >= starburstThreshold(true)) this.pressStarburst(sq, `${sq} Human Player`);
      this.hpClock[sq] += dt;
      if (this.hpClock[sq] < (human ? BOT.playerCoreEvery : BOT.humanPlayerEvery)) continue;
      this.hpClock[sq] = 0;
      const lying = this.elements.rings.filter((g) => g.squad === sq && g.state === 'floor' && inSourceZone(sq, g.body.translation().x, g.body.translation().z)).length;
      const robotIn = this.robots.some((r) => r.squad === sq && anyInside(r.footprint(), (x, z) => inSourceZone(sq, x, z)));
      // your Human Player watches the game: with few CORE left out on the field it keeps one more ready
      const loose = this.elements.rings.filter((g) => g.squad === sq && g.kind !== 'gold' && g.state === 'floor' && !poleOfRing(g, this.elements.poles)).length;
      const keep = !human ? BOT.humanPlayerKeep : loose >= BOT.playerCoreBusy ? 1 : 2;
      if (lying < keep && !robotIn) this.elements.hpPlaceCore(sq);
    }
  }

  // End the match right now (the End game button, or Cmd/Ctrl + Delete). Scores what is on the field at this moment.
  endNow() {
    if (this.timer.state !== 'running' || this.ended) return;
    this.endedEarly = true;
    this.timer.state = 'over';
    this.#end();
  }

  #end() {
    if (this.ended) return;
    this.ended = true;
    for (const r of this.robots) { r.disabled = true; r.setDrive(0, 0); }
    this.score = computeScore(this.#scoreArgs());
    const { red, blue } = this.score;
    const head = this.endedEarly ? 'Game ended.' : 'Time!';
    this.say(red.total === blue.total ? `${head} It is a tie, ${red.total} - ${blue.total}.` : `${head} ${red.total > blue.total ? 'RED' : 'BLUE'} wins ${Math.max(red.total, blue.total)} - ${Math.min(red.total, blue.total)}.`);
  }

  // ---------- once per drawn frame ----------
  frame(dt) {
    for (const r of this.robots) r.syncVisual(dt);
    for (const r of this.robots) r.claw.update();
    this.elements.sync();
    this.checkClock += dt;
    if (this.checkClock >= 0.1) {             // scoring and fouls: 10 times a second
      const step = this.checkClock;
      this.checkClock = 0;
      this.#payloadRules();
      const before = this.scoredSet;
      this.score = computeScore(this.#scoreArgs());
      this.scoredSet = this.#stableScored(this.#scoredRings(), step);
      if (this.timer.state === 'running') {
        const contacts = this.contacts();
        this.#trackRingMoves(contacts);
        this.recentTouch ||= new Map();
        for (const r of this.robots) for (const g of contacts.get(r).rings) this.recentTouch.set(g, { robot: r, time: this.time });
        this.fouls.check(step, { robots: this.robots, elements: this.elements, contacts, scoredBefore: before, scoredNow: this.scoredSet, ringMoves: this.ringMoves, recentTouch: this.recentTouch, time: this.time });
        for (const sq of ['red', 'blue']) {
          if (!this.starburst[sq].active && this.score[sq].coresScored >= STARBURST.threshold) this.#activate(sq, `${sq.toUpperCase()} scored ${this.score[sq].coresScored} CORE.`);
        }
      }
    }
  }

  // The score counting only what this robot scored (Shards, ranking points and pop-ups use it).
  scoreOf(robot) { return computeScore({ ...this.#scoreArgs(), only: robot }); }

  #scoreArgs() {
    const levelUp = this.timer.remaining <= this.timer.levelUpSeconds;   // also true once time is up
    return { elements: this.elements, robots: this.robots, starMap: this.starMap, foulPoints: this.fouls.points, levelUp };
  }

  // A ring only counts as "scored" for the de-scoring foul after 1 s on its pole/zone, and "de-scored" after 0.5 s off it,
  // so a ring that just wobbles when a robot bumps the pole does not cause a foul.
  #stableScored(now, dt) {
    this.scoreTimes ||= new Map();
    const out = new Set();
    for (const g of this.elements.rings) {
      const t = this.scoreTimes.get(g) || { on: 0, off: 0, stable: false };
      if (now.has(g)) { t.on += dt; t.off = 0; } else { t.off += dt; t.on = 0; }
      if (!t.stable && t.on >= 1) t.stable = true;
      if (t.stable && t.off >= 0.5) t.stable = false;
      this.scoreTimes.set(g, t);
      if (t.stable) out.add(g);
    }
    return out;
  }

  #scoredRings() {
    const set = new Set();
    for (const g of this.elements.rings) {
      if (poleOfRing(g, this.elements.poles) || ringInDropZone(g, g.squad)) set.add(g);
    }
    return set;
  }

  // A Payload that touches the floor outside its Drop Zone or Source Zone must go back to the Human Player (3.7).
  #payloadRules() {
    for (const p of this.elements.payloads) {
      if (p.state !== 'floor') continue;
      const t = p.body.translation();
      const onFloor = t.y < FIELD.payload.size / 2 + 0.01;
      if (onFloor && !inDropZone(p.squad, t.x, t.z) && !inSourceZone(p.squad, t.x, t.z)) {
        p.dirty = true;
        p.dirtyFor = (p.dirtyFor || 0) + 0.1;
        if (p.dirtyFor > 2) {
          p.state = 'reserve'; p.body.setEnabled(false); p.mesh.visible = false; p.dirtyFor = 0; p.fromCargo = false;
          this.say(`A ${p.squad} Payload touched the floor outside its zones and went back to the Human Player.`, p.squad);
        }
      } else p.dirtyFor = 0;
    }
  }

  #trackRingMoves(contacts) {
    for (const g of this.elements.rings) {
      if (g.state !== 'floor') continue;
      const toucher = this.robots.find((r) => contacts.get(r)?.rings.has(g));
      const t = g.body.translation();
      let m = this.ringMoves.get(g);
      if (!m) { m = { x: t.x, z: t.z, dist: 0, by: null }; this.ringMoves.set(g, m); }
      if (toucher) {
        if (m.by !== toucher) { m.by = toucher; m.dist = 0; }
        m.dist += Math.hypot(t.x - m.x, t.z - m.z);
      } else m.by = null;
      m.x = t.x; m.z = t.z;
    }
  }

  // What each robot is touching right now: { robots, rings, payloads }.
  contacts() {
    const out = new Map();
    const owner = this.elements.owner;
    for (const r of this.robots) {
      const c = { robots: new Set(), rings: new Set(), payloads: new Set() };
      for (const col of [...r.chassisParts, ...r.armColliders.map((a) => a.collider)]) {
        this.world.contactPairsWith(col, (o) => {
          let n = 0;
          this.world.contactPair(col, o, (m) => { n += m.numContacts(); });
          if (!n) return;
          const rb = this.colliderRobot.get(o.handle);
          if (rb && rb !== r) { c.robots.add(rb); return; }
          const w = owner.get(o.handle);
          if (w?.type === 'ring') c.rings.add(w.ref);
          else if (w?.type === 'payload') c.payloads.add(w.ref);
        });
      }
      out.set(r, c);
    }
    return out;
  }
}
