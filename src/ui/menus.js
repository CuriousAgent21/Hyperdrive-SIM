// src/ui/menus.js
// The Home page (who plays, physics), Button Mapping, the scoreboard, the message feed and the "Time!" screen.

import { KEY_LABELS, PLAYER_ACTIONS } from '../../config/controls.js';
import { PHYSICS } from '../../config/physics.js';
import { STARBURST } from '../../config/rules.js';
import { rebind, keyName, saveKeys } from '../game/keymap.js';
import { starburstThreshold } from '../game/scoring.js';

const $ = (id) => document.getElementById(id);
const STORE = 'hyperdrive.options.v1';

const HINTS = {
  onePlayer: 'You drive Red robot 1. A bot drives your teammate; two bots play Blue. You are also the Red Human Player.',
  versus: 'Player 1 drives Red, Player 2 drives Blue (Player 2 keys on the Button Mapping page). Each has a bot teammate.',
  coop: 'Player 1 and Player 2 both drive Red robots against two Blue bots.',
  solo: 'Just you on the field, no other robots: good for practising.',
  bots: 'Four bots play a full match while you watch (press C to change camera).',
  arcade: 'Arcade: the robot never slips or tips, it goes exactly where the wheels say.',
  realistic: 'Realistic: four wheels with grip and motor force. Robots can push each other, slide and tip on the Space Station.',
  easy: 'Bots wander and grab a ring now and then. Good for a first try.',
  medium: 'Bots run CORE and Payload scoring but don\'t chase the end-game Balance.',
  hard: 'Bots play the real-match plan: one on Payload, one on CORE, early STARBURST, Star Poles, double Balance at the end.',
};

export function loadOptions() {
  const o = { setup: 'onePlayer', mode: 'arcade', difficulty: 'medium' };
  try { Object.assign(o, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* defaults */ }
  return o;
}
function saveOptions(o) { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch { /* ignore */ } }

const OPT_GROUPS = [['opt-setup', 'setup'], ['opt-mode', 'mode'], ['opt-difficulty', 'difficulty']];

export class Menus {
  constructor({ keys, input, defaults, onPlay, onAgain, onKeysChanged, onHome }) {
    this.keys = keys; this.input = input; this.defaults = defaults;
    this.onKeysChanged = onKeysChanged;
    this.options = loadOptions();
    for (const [group, key] of OPT_GROUPS) {
      for (const b of $(group).querySelectorAll('button')) {
        b.onclick = () => { this.options[key] = b.dataset.v; saveOptions(this.options); this.#showOptions(b.dataset.v); };
      }
    }
    this.#showOptions();
    $('play').onclick = () => onPlay(this.options);
    $('again').onclick = onAgain;
    $('tomenu').onclick = () => { this.showHome(); onHome?.(); };
    $('menu-btn').onclick = () => { this.showHome(); onHome?.(); };
    $('mapping').onclick = () => this.showMapping();
    $('map-back').onclick = () => { this.stopCapture(); this.showHome(); };
    $('map-reset').onclick = () => { this.setKeys({ ...this.defaults }); $('map-msg').textContent = 'Keys reset to the defaults.'; };
  }

  #showOptions(last) {
    for (const [group, key] of OPT_GROUPS) {
      for (const b of $(group).querySelectorAll('button')) b.classList.toggle('sel', b.dataset.v === this.options[key]);
    }
    $('opt-hint').textContent = HINTS[last ?? this.options.setup] || '';
  }

  show(which) {
    for (const id of ['home', 'mappingscreen', 'over']) $(id).hidden = id !== which;
    this.input.enabled = which === null;
  }
  showHome() { this.stopCapture(); this.show('home'); $('menu-btn').hidden = true; }
  showPlaying() { document.activeElement?.blur?.(); this.show(null); $('menu-btn').hidden = false; $('scorebar').hidden = false; $('speeds').hidden = false; }

  showOver(match) {
    this.show('over');
    const { red, blue } = match.score;
    $('over-title').textContent = red.total === blue.total ? "Time! It's a tie" : `Time! ${red.total > blue.total ? 'RED' : 'BLUE'} wins`;
    $('over-sub').textContent = `Red ${red.total}  -  Blue ${blue.total}`;
    const rows = [
      ['High Pole CORE', 'highPole'], ['Star Pole CORE', 'starPole'], ['Star Pole Golden CORE', 'goldenStarPole'],
      ['Star Bonus (Star Map)', 'starBonus'], ['Apex Pole CORE', 'apexPole'], ['Drop Zone CORE', 'dropZone'],
      ['Drop Zone Golden CORE', 'goldenDropZone'], ['Space Station', 'station'], ['Payload Bonus', 'payloadBonus'],
      ['Points from the other Squad\'s fouls', 'fouls'],
    ];
    const st = (s) => s.stations.map((x) => x.status).join(' / ') || '-';
    $('results').innerHTML = `<tr><th></th><th style="color:var(--red)">RED</th><th style="color:#6f97ff">BLUE</th></tr>`
      + rows.map(([label, k]) => `<tr><td>${label}</td><td>${red[k]}</td><td>${blue[k]}</td></tr>`).join('')
      + `<tr><td>Space Station status</td><td>${st(red)}</td><td>${st(blue)}</td></tr>`
      + `<tr class="total"><td>Total</td><td>${red.total}</td><td>${blue.total}</td></tr>`;
  }

  // ---------- Button Mapping ----------
  setKeys(next) {
    Object.assign(this.keys, next);
    saveKeys(this.keys);
    this.onKeysChanged(this.keys);
    this.renderMapping();
  }
  showMapping() { this.show('mappingscreen'); $('map-msg').textContent = ''; this.renderMapping(); }
  label(action) { return action.startsWith('p2_') ? KEY_LABELS[action.slice(3)] : KEY_LABELS[action]; }

  renderMapping() {
    const list = $('mapping-list'); list.innerHTML = '';
    const cols = [['Player 1', [...PLAYER_ACTIONS, 'switchCamera']], ['Player 2', PLAYER_ACTIONS.map((a) => `p2_${a}`)]];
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
      const { keys, swappedWith } = rebind(this.keys, action, code);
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
      if (match.starburst[sq].active) { sb.textContent = 'STARBURST ACTIVE'; sb.classList.add('on'); }
      else {
        sb.classList.remove('on');
        sb.textContent = s.payloadScored
          ? `CORE ${s.coresScored}/${STARBURST.threshold} - button at ${starburstThreshold(true)}`
          : `STARBURST ${s.coresScored}/${STARBURST.threshold}`;
      }
    }
    const pips = $('starmap-pips');
    if (!pips.childElementCount) for (const k of match.starMap) { const i = document.createElement('i'); i.className = k; i.title = k === 'gold' ? 'Golden CORE' : 'your Squad CORE'; pips.appendChild(i); }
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
