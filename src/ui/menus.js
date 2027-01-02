// src/ui/menus.js
// The Home page (who plays, physics), Button Mapping, the scoreboard, the message feed and the "Time!" screen.

import { KEY_LABELS, PLAYER_ACTIONS, KEYSETS } from '../../config/controls.js';
import { PHYSICS } from '../../config/physics.js';
import { rebind, keyName, saveKeys, p1Only } from '../game/keymap.js';
import { starburstThreshold } from '../game/scoring.js';
import { DEVICES } from '../../config/device.js';
import { wantsTouch } from './touch.js';

const $ = (id) => document.getElementById(id);
const STORE = 'hyperdrive.options.v1';

const HINTS = {
  onePlayer: 'You drive Red robot 1. A bot drives your teammate; two bots play Blue. You are also the Red Human Player.',
  versus: 'Player 1 drives Red, Player 2 drives Blue (2-player keys: Player 1 on the left half of the keyboard, Player 2 on the right half; see the Keys button). Each has a bot teammate.',
  coop: 'Player 1 and Player 2 both drive Red robots against two Blue bots.',
  solo: 'Just you on the field, no other robots: good for practising.',
  bots: 'Four bots play a full match while you watch (use the camera key to change view).',
  'device:laptop': 'Laptop: Realistic physics and up to 60 frames per second.',
  'device:mobile': 'Mobile: lighter Arcade physics and fewer frames per second, so a phone stays smooth.',
  'easy:on': 'Assist Mode (earns one third of the Shards and points): slower robot, a bigger grab reach, the ring snaps onto a pole when you let go close to it, and the pole glows green when you are lined up.',
  'easy:off': 'Assist Mode off: the full real-robot challenge.',
  'arena:neon': 'Neon: a dark arena with glowing lines. Looks only.',
  'arena:real': 'Real arena: the pale floor, like the real one.',
  'intro:short': 'Short intro: a quick look at your robot, straight at the screen. You see it from your next visit.',
  'intro:long': 'Long intro: your robot is built part by part, comes at the screen, then the title shows. You see it from your next visit.',
  arcade: 'Arcade: the robot never slips or tips, it goes exactly where the wheels say.',
  realistic: 'Realistic: four wheels with grip and motor force. Robots can push each other, slide and tip on the Space Station.',
  on: 'Test mode: the Settings panel stays open DURING the match so you can try values live. Normal matches only show Settings before and after.',
  off: 'Normal match: Settings are only available on this screen and after the match, never during it.',
  easy: 'Bots wander and grab a ring now and then. Good for a first try.',
  medium: 'Bots run CORE and Payload scoring but don\'t chase the end-game Balance.',
  hard: 'Bots play the real-match plan: one on Payload, one on CORE, early STARBURST, Star Poles, double Balance at the end.',
  ultra: 'Hard bots that cross the field at full speed. Earns 3x Shards and ranking points.',
};

// Defaults: 1 player + a bot vs 2 bots, medium bots, Realistic physics on a laptop (Arcade on a phone), Easy mode on.
// Easy mode is switched on by itself the first time a person plays (no saved choice for it yet).
export function loadOptions() {
  const device = wantsTouch() ? 'mobile' : 'laptop';
  const o = { setup: 'onePlayer', device, mode: DEVICES[device].mode, difficulty: 'medium', testMode: 'off', easy: 'on', arena: 'neon', intro: 'short' };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    Object.assign(o, saved);
    // A save from before the Laptop / Mobile choice existed: the physics follows the device now (Realistic on a laptop).
    if (!saved.device) o.mode = DEVICES[o.device].mode;
  } catch { /* defaults */ }
  return o;
}
function saveOptions(o) { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch { /* ignore */ } }

const OPT_GROUPS = [['opt-setup', 'setup'], ['opt-setup2', 'setup'], ['opt-device', 'device'], ['opt-easy', 'easy'], ['opt-mode', 'mode'], ['opt-difficulty', 'difficulty'], ['opt-precision', 'difficulty'], ['opt-test', 'testMode'], ['opt-arena', 'arena'], ['opt-intro', 'intro']];
const hintFor = (key, v) => HINTS[['device', 'easy', 'arena', 'intro'].includes(key) ? `${key}:${v}` : v];

export class Menus {
  constructor({ keysets, activeSet, input, onPlay, onAgain, onKeysChanged, onHome, onScreen, onShow, onLook }) {
    this.onScreen = onScreen;
    this.onShow = onShow;
    this.keysets = keysets; this.mapSet = activeSet; this.activeSet = activeSet; this.input = input;
    this.onKeysChanged = onKeysChanged;
    this.options = loadOptions();
    for (const [group, key] of OPT_GROUPS) {
      for (const b of $(group).querySelectorAll('button')) {
        b.onclick = () => {
          this.options[key] = b.dataset.v;
          if (key === 'device') this.options.mode = DEVICES[b.dataset.v].mode;   // Laptop / Mobile also picks the physics
          saveOptions(this.options); this.#showOptions(hintFor(key, b.dataset.v), true);
          if (key === 'arena') onLook?.(b.dataset.v);                             // changes straight away, no reload
        };
      }
    }
    this.#showOptions();
    $('more-btn').onclick = () => { $('more-menu').hidden = !$('more-menu').hidden; };
    $('play').onclick = () => onPlay(this.options);
    $('again').onclick = onAgain;
    $('tomenu').onclick = () => { this.showHome(); onHome?.(); };
    $('menu-btn').onclick = () => { this.showHome(); onHome?.(); };
    $('mapping').onclick = () => this.showMapping();
    $('tut1').onclick = () => { location.hash = '#tutorial1'; location.reload(); };
    $('tut2').onclick = () => { location.hash = '#tutorial2'; location.reload(); };
    $('map-back').onclick = () => { this.stopCapture(); this.showHome(); };
    $('map-reset').onclick = () => { this.setKeys({ ...KEYSETS[this.mapSet] }); $('map-msg').textContent = 'Keys reset to the defaults.'; };
    for (const b of $('map-mode').querySelectorAll('button')) b.onclick = () => { this.stopCapture(); this.mapSet = b.dataset.v; $('map-msg').textContent = ''; this.renderMapping(); };
  }

  #showOptions(hint, isText) {
    for (const [group, key] of OPT_GROUPS) {
      for (const b of $(group).querySelectorAll('button')) b.classList.toggle('sel', b.dataset.v === this.options[key]);
    }
    $('opt-hint').textContent = (isText ? hint : HINTS[this.options.setup]) || '';
  }

  show(which) {
    for (const id of ['home', 'mappingscreen', 'over']) $(id).hidden = id !== which;
    this.input.enabled = which === null;
    this.onScreen?.(which === null);   // true = the match is being played
    this.onShow?.(which);              // the music needs to know which screen is up
    $('match-mute').hidden = which !== null;   // the sound button is only for the match
    $('end-btn').hidden = which !== null;   // End game is only shown while playing
  }
  showHome() { this.stopCapture(); this.show('home'); $('menu-btn').hidden = true; }
  showPlaying() { document.activeElement?.blur?.(); this.show(null); $('menu-btn').hidden = false; $('scorebar').hidden = false; $('speeds').hidden = false; }

  showOver(match) {
    this.show('over');
    const { red, blue } = match.score;
    const head = match.endedEarly ? 'Game ended' : 'Time';
    $('over-title').textContent = red.total === blue.total ? `${head}! It's a tie` : `${head}! ${red.total > blue.total ? 'RED' : 'BLUE'} wins`;
    $('over-sub').textContent = `Red ${red.total}  -  Blue ${blue.total}`;
    const rows = [
      ['High Pole CORE', 'highPole'], ['Star Pole CORE', 'starPole'], ['Star Pole Golden CORE', 'goldenStarPole'],
      ['Star Bonus (Star Map)', 'starBonus'], ['Apex Pole CORE', 'apexPole'], ['Drop Zone CORE', 'dropZone'],
      ['Drop Zone Golden CORE', 'goldenDropZone'], ['Space Station', 'station'], ['Payload Bonus', 'payloadBonus'],
      ['Points from the other Squad\'s fouls', 'fouls'],
    ];
    const st = (s) => s.stations.map((x) => x.status).join(' / ') || '-';
    $('results').innerHTML = `<tr><th></th><th style="color:var(--red)">RED</th><th style="color:#6f97ff">BLUE</th></tr>`
      + rows.filter(([, k]) => red[k] || blue[k]).map(([label, k]) => `<tr><td>${label}</td><td>${red[k]}</td><td>${blue[k]}</td></tr>`).join('')
      + `<tr><td>Space Station status</td><td>${st(red)}</td><td>${st(blue)}</td></tr>`
      + `<tr class="total"><td>Total</td><td>${red.total}</td><td>${blue.total}</td></tr>`;
  }

  // ---------- Button Mapping ----------
  get keys() { return this.keysets[this.mapSet]; }     // the key set being edited
  setKeys(next) {
    Object.assign(this.keys, next);
    saveKeys(this.keys, undefined, this.mapSet);
    this.onKeysChanged(this.mapSet);
    this.renderMapping();
  }
  showMapping() { this.show('mappingscreen'); $('map-msg').textContent = ''; this.renderMapping(); }
  label(action) { return action.startsWith('p2_') ? KEY_LABELS[action.slice(3)] : KEY_LABELS[action]; }

  renderMapping() {
    const list = $('mapping-list'); list.innerHTML = '';
    for (const b of $('map-mode').querySelectorAll('button')) b.classList.toggle('sel', b.dataset.v === this.mapSet);
    const cols = [[this.mapSet === 'two' ? 'Player 1 (left half)' : 'Player 1', [...PLAYER_ACTIONS, 'switchCamera']]];
    if (this.mapSet === 'two') cols.push(['Player 2 (right half)', PLAYER_ACTIONS.map((a) => `p2_${a}`)]);
    for (const [title, actions] of cols) {
      const col = document.createElement('div'); col.className = 'map-col';
      col.innerHTML = `<h3>${title}</h3>`;
      for (const action of actions) {
        const row = document.createElement('div'); row.className = 'map-row';
        const name = document.createElement('span'); name.textContent = this.label(action);
        const btn = document.createElement('button'); btn.textContent = keyName(this.keys[action]);
        btn.onclick = () => this.startCapture(action, btn);
        row.append(name, btn); col.appendChild(row);
      }
      list.appendChild(col);
    }
  }

  startCapture(action, btn) {
    this.stopCapture();
    btn.textContent = 'press a key...'; btn.classList.add('waiting');
    this.input.capture = (code) => {
      if (code === 'Escape') { this.stopCapture(); this.renderMapping(); return; }
      // 1 player: only Player 1's keys can swap with each other (the hidden Player 2 keys are not part of it)
      const { keys, swappedWith } = rebind(this.mapSet === 'one' ? p1Only(this.keys) : this.keys, action, code);
      this.stopCapture();
      this.setKeys(keys);
      $('map-msg').textContent = swappedWith
        ? `${keyName(code)} was used by "${this.label(swappedWith)}", so the two keys were swapped.`
        : `${this.label(action)} is now ${keyName(code)}.`;
    };
  }
  stopCapture() { this.input.capture = null; }

  // ---------- every frame while playing ----------
  updateBar(match) {
    const t = match.timer;
    $('timer').textContent = t.text;
    $('timer').classList.toggle('low', t.state === 'running' && t.remaining <= 10);
    const ph = $('phase');
    ph.textContent = t.state === 'idle' ? 'ready' : t.state === 'over' ? "time's up" : t.levelUp ? 'LEVEL UP' : 'match';
    ph.classList.toggle('levelup', t.levelUp);
    for (const sq of ['red', 'blue']) {
      const s = match.score[sq];
      $(`score-${sq}`).textContent = s.total;
      const sb = $(`sb-${sq}`);
      // The bar needs 10 CORE, or 4 once your Payload is SCORED in the Drop Zone (manual 4.5.1)
      const need = starburstThreshold(s.payloadScored);
      const have = Math.min(s.coresScored, need);
      const active = match.starburst[sq].active;
      const key = `${active} ${have}/${need}`;
      if (sb.dataset.key !== key) {                 // only redraw when something changed
        sb.dataset.key = key;
        sb.classList.toggle('on', active);
        sb.innerHTML = active ? 'STARBURST ACTIVE'
          : `STARBURST ${have}/${need}<span class="sbbar">${Array.from({ length: need }, (_, i) => `<i class="${i < have ? 'on' : ''}"></i>`).join('')}</span>`;
      }
    }
    // Pop-up: "STARBURST READY - press SPACE" while a person's Squad may press the button (a Payload is scored and it has enough CORE)
    const ready = [];
    if (t.state === 'running' && !match.tutorial) {
      const seen = new Set();
      for (const [n, r] of Object.entries(match.players)) {
        const s = match.score[r.squad];
        if (seen.has(r.squad) || match.starburst[r.squad].active || !s.payloadScored || s.coresScored < starburstThreshold(true)) continue;
        seen.add(r.squad);
        const key = document.body.classList.contains('touch') ? 'STARBURST' : keyName(this.keysets[this.activeSet][n === '2' ? 'p2_starburst' : 'starburst']);
        const who = Object.keys(match.players).length > 1 ? `${r.squad.toUpperCase()} (Player ${n}): ` : '';
        ready.push(`<div class="${r.squad}">${who}STARBURST is ready! Press <kbd>${key}</kbd> to unlock it</div>`);
      }
    }
    const html = ready.join('');
    if (this.lastReady !== html) { this.lastReady = html; $('sbready').innerHTML = html; }
    for (const id of ['starmap-red', 'starmap-blue']) {   // the same order is drawn next to the timer for each Squad, in its own colour
      const pips = $(id);
      if (!pips.childElementCount) for (const k of match.starMap) { const i = document.createElement('i'); i.className = k; i.title = k === 'gold' ? 'Golden CORE' : 'your Squad CORE'; pips.appendChild(i); }
    }
    const sp = $('speeds');
    const players = Object.entries(match.players);
    if (sp.childElementCount !== players.length) {
      sp.innerHTML = players.map(([n]) => `<div class="speedline glass" id="sp${n}">P${n} SPEED <b>50%</b><span class="seg"><i></i><i></i><i></i><i></i></span></div>`).join('');
    }
    for (const [n, r] of players) {
      const el = $(`sp${n}`); if (!el) continue;
      el.querySelector('b').textContent = `${r.speedPercent}%`;
      [...el.querySelectorAll('.seg i')].forEach((x, i) => x.classList.toggle('on', PHYSICS.drive.speedSteps[i] <= r.speedPercent));
    }
  }

  updateFeed(match) {
    const feed = $('feed');
    const recent = match.messages.filter((m) => match.time - m.time < 6).slice(-4);
    const key = recent.map((m) => m.time + m.text).join('|');
    if (key === this.feedKey) return;
    this.feedKey = key;
    feed.innerHTML = recent.map((m) => `<div class="${m.squad || ''}"></div>`).join('');
    [...feed.children].forEach((el, i) => { el.textContent = recent[i].text; });
  }
}
