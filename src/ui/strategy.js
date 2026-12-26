// src/ui/strategy.js
// The end of the tutorial: an example match plan, seen from above. Your robot (red, white outline) and your teammate
// (red, gold outline) drive the plan at 150% speed, with arrows showing where each one goes next.
// It is a drawing that follows fixed routes, not a real match, so it always shows the same plan.
import './strategy.css';
import { FIELD } from '../../config/field.js';
import { MATCH, STARBURST } from '../../config/rules.js';

export const PLAYBACK = 3;                    // how many match seconds pass in one real second
const IN = 0.0254;
const HALF = FIELD.size / 2;
const R = 'red';
const at = (x, z) => [x * IN, z * IN];       // inches from the middle of the field, like the arena drawing

const corner = (c, inset) => [c[0] * (HALF - inset), c[1] * (HALF - inset)];
const SOURCE = corner(FIELD.squads[R].sourceCorner, 0.33);
const DROP = corner(FIELD.squads[R].dropCorner, 0.36);
const HIGH = FIELD.positions.highPoles[R];
const STAR = FIELD.positions.starPoles[R];
const [VX, VZ] = FIELD.positions.vault[R];
const VAULT = [VX, VZ - 0.3];
const ST = FIELD.positions.spaceStation[R];
const STATION = [ST.x * IN, ST.z * IN];

// A robot's route: [match second, place, what happens when it gets there]
const beside = (p, dz) => [p[0], p[1] + dz];
const YOU = [
  [0, at(-12, -48)],
  [8, SOURCE, 'load'], [20, DROP, 'payload'],
  [32, at(-18, 14)], [44, beside(HIGH[0], 0.25), 'high0'],
  [54, at(2, 8)], [66, beside(HIGH[1], 0.25), 'high1'],
  [76, VAULT], [90, beside(STAR[0], 0.25), 'star0'],
  [100, VAULT], [114, beside(STAR[0], 0.25), 'star0'],
  [120, at(-40, -36)], [126, [STATION[0], STATION[1] - 0.75]], [136, [STATION[0], STATION[1] - 0.21], 'dock'],
  [150, [STATION[0], STATION[1] - 0.21]],
];
const MATE = [
  [0, at(12, -48)],
  [12, at(24, 14)], [24, beside(HIGH[2], 0.25), 'high2'],
  [36, at(34, 30)], [52, SOURCE, 'load'], [68, DROP, 'payload'],
  [78, at(30, -30)], [90, beside(HIGH[2], 0.25), 'high2'],
  [94, at(2, 6)], [112, VAULT], [124, beside(STAR[1], 0.25), 'star1'],      // waits, so only one robot is at the Vault
  [132, [STATION[0], STATION[1] + 0.75]], [142, [STATION[0], STATION[1] + 0.21], 'dock'],
  [150, [STATION[0], STATION[1] + 0.21]],
];
const NOW = [
  [0, 'You fetch the Payload. Teammate scores CORE.'],
  [20, 'Your Payload is in. You score CORE.'],
  [36, 'Teammate fetches the second Payload.'],
  [68, `Two Payloads in. ${STARBURST.threshold - STARBURST.payloadReduction} CORE scored: press STARBURST.`],
  [76, 'Golden CORE from the Vault onto the Star Poles (follow the STAR MAP).'],
  [MATCH.durationSeconds - MATCH.levelUpSeconds, 'Last 30 s: both drive to the Space Station.'],
  [142, 'Both on the Space Station: balance it.'],
];

function where(route, t) {
  let i = route.findIndex((k) => k[0] > t);
  if (i < 0) i = route.length - 1;
  const [t0, a] = route[Math.max(0, i - 1)], [t1, b] = route[i];
  const f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1;
  const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
  return { x, z, next: route.slice(i, i + 2).map((k) => k[1]), angle: Math.atan2(-(b[1] - a[1]), -(b[0] - a[0])), carrying: route[i][2] };
}

export function showStrategy(root, onDone) {
  const box = document.createElement('div');
  box.className = 'strategy';
  box.innerHTML = '<div class="strategy-top"><div class="strategy-time"></div><div class="strategy-now"></div></div><canvas width="900" height="900"></canvas>'
    + `<div class="strategy-key"><span><i></i>You</span><span><i class="mate"></i>Teammate</span><span>Example plan at ${PLAYBACK}x speed</span></div>`
    + '<div class="tbtns"><button class="btn" data-s="again">Watch again</button><button class="btn primary" data-s="done">Skip</button></div>';
  root.appendChild(box);
  const canvas = box.querySelector('canvas'), g = canvas.getContext('2d');
  const S = canvas.width / FIELD.size;
  const px = (x) => canvas.width / 2 - x * S;              // seen from the red end: +x is on the left
  const py = (z) => canvas.height / 2 - z * S;             // red end at the bottom
  let start = null, frame = 0;

  const dot = (p, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(px(p[0]), py(p[1]), r * S, 0, Math.PI * 2); g.fill(); };
  const poly = (pts, color) => { g.fillStyle = color; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(px(p[0]), py(p[1])) : g.moveTo(px(p[0]), py(p[1])))); g.fill(); };
  const label = (text, p, color = '#9fc99a') => { g.fillStyle = color; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.fillText(text, px(p[0]), py(p[1])); };

  function arena(t) {
    g.fillStyle = '#16201a'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = '#26382c'; g.lineWidth = 2;
    for (let i = 1; i < 6; i++) { const v = (i * canvas.width) / 6; g.beginPath(); g.moveTo(v, 0); g.lineTo(v, canvas.height); g.moveTo(0, v); g.lineTo(canvas.width, v); g.stroke(); }
    for (const [sq, info] of Object.entries(FIELD.squads)) {
      const col = `#${info.color.toString(16).padStart(6, '0')}`;
      const [sx, sz] = info.sourceCorner, [dx, dz] = info.dropCorner, s = FIELD.sourceZone.size, l = FIELD.dropZone.leg;
      poly([[sx * HALF, sz * HALF], [sx * (HALF - s), sz * HALF], [sx * (HALF - s), sz * (HALF - s)], [sx * HALF, sz * (HALF - s)]], `${col}55`);
      poly([[dx * HALF, dz * HALF], [dx * (HALF - l), dz * HALF], [dx * HALF, dz * (HALF - l)]], `${col}88`);
      const c = FIELD.positions.spaceStation[sq], W = FIELD.spaceStation.platformX / 2, H = FIELD.spaceStation.platformZ / 2 + FIELD.spaceStation.rampLength;
      poly([[c.x * IN - W, c.z * IN - H], [c.x * IN + W, c.z * IN - H], [c.x * IN + W, c.z * IN + H], [c.x * IN - W, c.z * IN + H]], `${col}44`);
      for (const p of [...FIELD.positions.highPoles[sq], ...FIELD.positions.starPoles[sq]]) dot(p, 0.035, col);
      dot(FIELD.positions.vault[sq], 0.06, col);
    }
    label('SOURCE', [SOURCE[0], SOURCE[1] + 0.42]);
    label('DROP ZONE', [DROP[0] - 0.05, DROP[1] + 0.42]);
    label('STATION', [STATION[0], STATION[1]]);
    label('VAULT', [VX, VZ + 0.12]);
    label('STAR', [STAR[0][0], STAR[0][1] - 0.14]); label('STAR', [STAR[1][0], STAR[1][1] - 0.14]);
    // what has been scored so far
    const stacks = {};
    for (const [route, side] of [[YOU, -1], [MATE, 1]]) {
      for (const [time, , what] of route) {
        if (time > t || !what) continue;
        if (what === 'payload') { g.fillStyle = '#d7332b'; g.strokeStyle = '#fff'; g.lineWidth = 2; const x = px(DROP[0] + side * 0.08) - 13, y = py(DROP[1] - 0.12) - 13; g.fillRect(x, y, 26, 26); g.strokeRect(x, y, 26, 26); }
        const pole = what.startsWith('high') ? HIGH[+what.slice(4)] : what.startsWith('star') ? STAR[+what.slice(4)] : null;
        if (!pole) continue;
        const n = (stacks[what] = (stacks[what] || 0) + 1);
        g.strokeStyle = what.startsWith('star') ? '#ffc933' : '#ff6a5e'; g.lineWidth = 6;
        g.beginPath(); g.arc(px(pole[0]), py(pole[1]), (0.035 + 0.022 * n) * S, 0, Math.PI * 2); g.stroke();
      }
    }
  }

  function arrow(from, pts, color) {
    g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 6; g.setLineDash([16, 12]);
    g.beginPath(); g.moveTo(px(from.x), py(from.z));
    let prev = [from.x, from.z], last = null;
    for (const p of pts) { if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 0.02) continue; g.lineTo(px(p[0]), py(p[1])); last = [prev, p]; prev = p; }
    g.stroke(); g.setLineDash([]);
    if (!last) return;
    const [a, b] = last, ang = Math.atan2(py(b[1]) - py(a[1]), px(b[0]) - px(a[0]));
    g.beginPath(); g.moveTo(px(b[0]), py(b[1]));
    for (const d of [-0.45, 0.45]) g.lineTo(px(b[0]) - Math.cos(ang + d) * 30, py(b[1]) - Math.sin(ang + d) * 30);
    g.fill();
  }

  function robot(state, outline, tag) {
    const w = PHYS_W * S, l = PHYS_L * S;
    g.save(); g.translate(px(state.x), py(state.z));
    g.rotate(Math.atan2(py(state.next[0][1]) - py(state.z), px(state.next[0][0]) - px(state.x)) || 0);
    g.fillStyle = '#d7332b'; g.strokeStyle = outline; g.lineWidth = 7;
    g.fillRect(-l / 2, -w / 2, l, w); g.strokeRect(-l / 2, -w / 2, l, w);
    g.fillStyle = outline; g.fillRect(l / 2 - 8, -w / 4, 8, w / 2);            // the front, where the claw is
    g.restore();
    g.fillStyle = outline; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.fillText(tag, px(state.x), py(state.z) - 0.19 * S);
  }
  const PHYS_W = 0.3, PHYS_L = 0.3;

  function draw(now) {
    if (!box.isConnected) return;
    start ??= now;
    const t = Math.min(MATCH.durationSeconds, ((now - start) / 1000) * PLAYBACK);
    const you = where(YOU, t), mate = where(MATE, t);
    arena(t);
    arrow(mate, mate.next, '#ffc933'); arrow(you, you.next, '#ffffff');
    robot(mate, '#ffc933', 'MATE'); robot(you, '#ffffff', 'YOU');
    const left = Math.ceil(MATCH.durationSeconds - t);
    const clock = box.querySelector('.strategy-time');
    clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    clock.classList.toggle('last', left <= MATCH.levelUpSeconds);
    box.querySelector('.strategy-now').textContent = [...NOW].reverse().find((n) => n[0] <= t)[1];
    if (t >= MATCH.durationSeconds) box.querySelector('[data-s="done"]').textContent = 'Continue';
    frame = requestAnimationFrame(draw);
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation(); b.blur();
    if (b.dataset.s === 'again') { start = null; box.querySelector('[data-s="done"]').textContent = 'Skip'; return; }
    cancelAnimationFrame(frame); box.remove(); onDone();
  });
  frame = requestAnimationFrame(draw);
  return { box, seek: (t) => { start = performance.now() - (t / PLAYBACK) * 1000; } };
}
