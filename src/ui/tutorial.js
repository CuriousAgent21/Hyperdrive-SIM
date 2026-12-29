// src/ui/tutorial.js
// The tutorial: one card per player (Player 1 on the left half of the screen, Player 2 on the right half).
// Each card shows ONE control at a time, with its key. The card moves on only after that player has really
// pressed the key. At the end, a "How to win a match" page explains the plan.
//
// The tutorial does not change the game rules. main.js starts a normal match with a frozen clock, and this file
// only watches your keys (through Input.onAny) and shows the cards.

import { actionFor, KEY_LABELS } from '../../config/controls.js';
import { POINTS, STARBURST } from '../../config/rules.js';
import { keyName } from '../game/keymap.js';
import { showStrategy } from './strategy.js';
import { inDropZone } from '../game/geometry.js';

// One step = one thing to learn. keys: what the player must press.
//   hold: seconds the key must be held (driving, turning, arm)   taps: how many times it must be pressed
// info: true = just read it, then press Next.   check: a function that returns true when the challenge is done.
const STEPS = [
  { title: 'Drive', text: 'Hold a key and the robot drives. It speeds up and brakes smoothly, like the real robot.',
    keys: [{ a: 'forward', hold: 0.5 }, { a: 'back', hold: 0.5 }] },
  { title: 'Turn', text: 'The robot turns on the spot, like a tank. Try both ways.',
    keys: [{ a: 'turnLeft', hold: 0.4 }, { a: 'turnRight', hold: 0.4 }] },
  { title: 'Arm', text: 'The arm carries the claw. Keep it low to pick a CORE off the floor. Raise it to about 45-50 degrees to put a CORE on a pole.',
    keys: [{ a: 'armDown', hold: 0.5 }, { a: 'armUp', hold: 0.5 }] },
  { title: 'Claw', text: 'One key opens and closes the claw. Tap it twice: it closes, then opens again.',
    keys: [{ a: 'clawToggle', taps: 2 }] },
  { title: 'Speed', text: 'Slow is more exact, fast crosses the field. Watch the speed bars at the top of the screen.',
    keys: [{ a: 'speedDown', taps: 1 }, { a: 'speedUp', taps: 1 }] },
  { title: 'Human Player', info: true, text: 'Your Human Player is a teammate off the field, and works by itself. New CORE appear in your Source Zone (the coloured corner square). Drive fully into it and stop, and the Payload loads into your Cargo Bay.' },
  { title: 'Cargo Bay', text: 'Inside your Drop Zone, tap this to tip the Payload out of the Cargo Bay. Reverse into the corner first: it lands behind the robot.',
    keys: [{ a: 'cargo', taps: 1 }] },
  { title: 'STARBURST button', info: true, keyOnly: 'starburst',
    text: `Your Human Player presses this once your Squad has scored ${STARBURST.threshold} CORE (or ${STARBURST.threshold - STARBURST.payloadReduction} after a Payload is scored). It opens your Vault with the Golden CORE. Pressing it too early is a Major foul, so it does nothing here.` },
  { title: 'Challenge: pick up a CORE', challenge: true, text: 'Lower the arm, drive so a CORE ring sits between the open fingers, tap the claw key to close it, then lift the arm. Fresh CORE appear in your Source Zone by themselves.',
    check: (c) => !!c.robot.claw.held },
  { title: 'Challenge: score a CORE', challenge: true, text: 'Carry it to a pole in your colour, raise the arm to about 45-50 degrees, line the hole up over the pole, open the claw, then back away. It scores when it slides down the pole.',
    check: (c) => c.match.score[c.robot.squad].coresScored > c.base },
  { title: 'Challenge: take a Golden CORE', challenge: true, text: 'STARBURST opens your Vault (it is open for this lesson). Put down any CORE you hold. Lower the arm, drive straight at the opening of the glass tube, close the claw on the bottom Golden CORE and back out. Golden CORE go on a Star Pole, in the STAR MAP order.',
    check: (c) => c.robot.claw.held?.kind === 'gold' },
  { title: 'Challenge: score the Payload', challenge: true, text: 'Drive fully into your Source Zone and stop, so the Payload goes into your Cargo Bay. Then reverse into your Drop Zone (the triangle corner) and press the cargo control to tip it out.',
    check: (c) => { const q = c.robot.payload, t = q.body.translation(); return q.state === 'floor' && inDropZone(c.robot.squad, t.x, t.z); } },
  { title: 'Challenge: climb the Space Station', challenge: true, text: 'In the last 30 seconds of a match, drive up a ramp of your Space Station and stop near the middle so it stays level.',
    check: (c) => c.match.elements.stations[c.robot.squad].supported(c.robot) },
];

const PLAN = [
  ['Score CORE', `Pick up CORE in your Squad colour and put them on poles. High Pole ${POINTS.highPole} points each, Star Pole ${POINTS.starPole}.`],
  ['Get the Payload', `The Human Player gives it to you, you tip it out in the Drop Zone. If both robots in a Squad score their own Payload, that is +${POINTS.payloadBonus}.`],
  ['STARBURST', `At ${STARBURST.threshold} CORE scored (${STARBURST.threshold - STARBURST.payloadReduction} with a Payload) press STARBURST. Your Vault opens with 6 Golden CORE.`],
  ['Star Pole', `Look at the STAR MAP at the top, bottom ring first. Build a Star Pole in exactly that order for +${POINTS.starBonus}. Golden CORE are worth ${POINTS.goldenStarPole} each there.`],
  ['LEVEL UP (last 30 s)', `Drive up your Space Station. Engage ${POINTS.engage}, Dock ${POINTS.dock}, Balance ${POINTS.balance}, for each robot. Keep the platform level to Balance.`],
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Tutorial {
  // players: [1] or [1, 2]
  constructor({ input, keys, match, players, onExit }) {
    this.input = input; this.keys = keys; this.match = match; this.onExit = onExit;
    this.root = document.getElementById('tutorial');
    this.root.innerHTML = '';
    this.root.hidden = false;
    this.planShown = false;
    this.ps = players.map((n) => ({ n, robot: match.players[n], step: 0, prog: [], flash: 0, done: false, el: null }));
    for (const p of this.ps) {
      p.el = document.createElement('div');
      p.el.className = `tcard glass p${p.n}`;
      this.root.appendChild(p.el);
      this.#enter(p, 0);
    }
    this.root.addEventListener('click', (e) => this.#click(e));
    input.onAny = (action) => this.onAction(action);
  }

  // ----- helpers -----
  // {action} in a step's text turns into that player's key, e.g. {hpCore} -> R (or whatever they set)
  #words(text, p) { return esc(text).replace(/\{(\w+)\}/g, (_, a) => window.hdPadGlyph?.(a, p.n) ?? esc(keyName(this.#code(p, a)))); }
  #code(p, a) { return this.keys[actionFor(p.n, a)]; }
  #enter(p, i) {
    p.step = i; p.flash = 0; p.base = null;
    const s = STEPS[i];
    p.prog = s && s.keys ? s.keys.map(() => ({ t: 0, taps: 0, ok: false })) : [];
    this.#render(p);
  }
  #stepDone(p) {
    const s = STEPS[p.step];
    if (!s) return true;
    if (s.keys) return p.prog.every((k) => k.ok);
    return false;
  }
  #next(p) {
    if (p.step + 1 >= STEPS.length) { p.done = true; this.#render(p); this.#maybePlan(); return; }
    this.#enter(p, p.step + 1);
  }
  // when everyone has finished: first the top-view match plan (it can be skipped), then the written plan
  #maybePlan() {
    if (this.planShown || !this.ps.every((q) => q.done)) return;
    this.planShown = true;
    this.strategy = showStrategy(this.root, () => this.#showPlan());
  }

  // ----- events -----
  onAction(action) {
    for (const p of this.ps) {
      if (p.done || p.demo) continue;           // demo = the golden mentor is showing this step
      const s = STEPS[p.step];
      if (!s || !s.keys) continue;
      s.keys.forEach((k, i) => {
        if (actionFor(p.n, k.a) !== action || p.prog[i].ok || !k.taps) return;
        p.prog[i].taps++;
        if (p.prog[i].taps >= k.taps) p.prog[i].ok = true;
        this.#render(p);
      });
    }
  }

  #click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    document.activeElement?.blur?.();
    const n = Number(b.dataset.p), act = b.dataset.act;
    const p = this.ps.find((q) => q.n === n);
    if (act === 'skip' && p) this.#next(p);
    if (act === 'next' && p) this.#next(p);
    if (act === 'skipall' && p) { p.done = true; this.#render(p); this.#maybePlan(); }
    if (act === 'play') this.onExit();
    if (act === 'practice') { this.root.hidden = true; this.input.onAny = null; }
  }

  // called every frame from main.js
  update(dt) {
    for (const p of this.ps) {
      if (p.done || p.demo) continue;
      const s = STEPS[p.step];
      if (!s) continue;
      if (s.keys) {
        let changed = false;
        s.keys.forEach((k, i) => {
          const st = p.prog[i];
          if (!k.hold || st.ok) return;
          if (this.input.down(actionFor(p.n, k.a))) {
            st.t += dt;
            if (st.t >= k.hold) { st.ok = true; changed = true; }
            else { const f = p.el.querySelector(`[data-fill="${i}"]`); if (f) f.style.width = `${Math.round((st.t / k.hold) * 100)}%`; }
          }
        });
        if (changed) this.#render(p);
        if (this.#stepDone(p)) {
          if (!p.flash) { p.flash = 0.001; this.#render(p); }   // show "Nice!" for a moment, then go on
          p.flash += dt;
          if (p.flash > 0.8) this.#next(p);
        }
      } else if (s.check && !p.flash) {
        p.base ??= this.match.score[p.robot.squad].coresScored;   // first frame after the mentor hands back
        if (s.check({ robot: p.robot, match: this.match, base: p.base })) { p.flash = 0.001; this.#render(p); }
      } else if (p.flash) {
        p.flash += dt;
        if (p.flash > 1.2) this.#next(p);
      }
    }
  }

  // ----- drawing -----
  #render(p) {
    const squad = p.robot.squad;
    const head = `<div class="thead ${squad}">PLAYER ${p.n} &middot; ${squad.toUpperCase()}</div>`;
    if (p.done) {
      p.el.innerHTML = `${head}<div class="ttitle">All done!</div><div class="ttext">${this.ps.every((q) => q.done) ? 'Nice driving.' : 'Waiting for the other player to finish...'}</div>`;
      return;
    }
    const s = STEPS[p.step];
    const count = `<span class="tcount">Step ${p.step + 1} of ${STEPS.length}</span>`;
    let body = '';
    if (s.keys) {
      body = '<div class="tkeys">' + s.keys.map((k, i) => {
        const st = p.prog[i];
        const need = k.hold ? 'hold' : (k.taps > 1 ? `tap x${k.taps}` : 'tap');
        const tap = k.taps > 1 && !st.ok ? ` ${st.taps}/${k.taps}` : '';
        return `<div class="tkey ${st.ok ? 'ok' : ''}"><kbd>${esc(keyName(this.#code(p, k.a)))}</kbd>`
          + `<span>${esc(KEY_LABELS[k.a])}<small>${st.ok ? 'done' : need + tap}</small>`
          + (k.hold ? `<i class="tbar"><b data-fill="${i}" style="width:${st.ok ? 100 : Math.round((st.t / k.hold) * 100)}%"></b></i>` : '')
          + '</span></div>';
      }).join('') + '</div>';
    } else if (s.keyOnly) {
      body = `<div class="tkeys"><div class="tkey"><kbd>${esc(keyName(this.#code(p, s.keyOnly)))}</kbd><span>${esc(KEY_LABELS[s.keyOnly])}</span></div></div>`;
    }
    const ok = p.flash > 0 ? '<div class="tgood">Nice! Next...</div>' : '';
    const buttons = s.info
      ? `<button class="btn small primary" data-p="${p.n}" data-act="next">Next</button>`
      : `<button class="btn small" data-p="${p.n}" data-act="skip">Skip step</button>`;
    p.el.innerHTML = `${head}<div class="ttitle">${esc(s.title)} ${count}</div><div class="ttext">${this.#words(s.text, p)}</div>${body}${ok}`
      + `<div class="tbtns">${buttons}<button class="btn small" data-p="${p.n}" data-act="skipall">Skip tutorial</button></div>`;
  }

  #showPlan() {
    this.planShown = true;
    const box = document.createElement('div');
    box.className = 'tplan glass';
    box.innerHTML = '<h3>How to win a match</h3><ol>'
      + PLAN.map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')
      + '</ol><p class="tnote">Tip: one robot scores the Payload while the other scores CORE. Then STARBURST, Star Poles, and both robots on the Space Station at the end.</p>'
      + '<div class="tbtns"><button class="btn primary" data-act="play">Back to the menu</button><button class="btn" data-act="practice">Keep practising</button></div>';
    this.root.appendChild(box);
  }
}
