// src/game/planner.js
// Route finding for the bots: a grid over the field (5 cm squares) where poles, Vaults, Space Stations and
// walls are blocked (made bigger by the robot's size), searched with A* ("shortest path around things").

import { FIELD } from '../../config/field.js';
import { BOT } from '../../config/bots.js';
import { INNER, stationRects } from './geometry.js';

const CELL = 0.05;
const N = Math.ceil((2 * INNER) / CELL);
const toCell = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + INNER) / CELL)));
const toWorld = (i) => -INNER + (i + 0.5) * CELL;

export class Planner {
  constructor(elements, robotRadius = 0.235) {   // half the robot width (206 mm) + a little room
    this.R = robotRadius;
    this.static = new Uint8Array(N * N);
    const block = (x, z, r) => {
      const i0 = toCell(x - r), i1 = toCell(x + r), j0 = toCell(z - r), j1 = toCell(z + r);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        if (Math.hypot(toWorld(i) - x, toWorld(j) - z) <= r) this.static[i * N + j] = 1;
      }
    };
    this.poleBlocks = [];
    for (const p of elements.poles) {
      if (p.kind === 'apexPole') continue;            // up on the Space Station, the station blocks it already
      this.poleBlocks.push({ x: p.x, z: p.z, pole: p });
      block(p.x, p.z, FIELD.highPole.baseDiameter / 2 + this.R);
    }
    for (const v of Object.values(elements.vaults)) block(v.x, v.z, FIELD.vault.diameter / 2 + this.R);
    for (const sq of ['red', 'blue']) {
      const r = stationRects(sq).whole;
      for (let i = toCell(r.x0 - this.R); i <= toCell(r.x1 + this.R); i++) for (let j = toCell(r.z0 - this.R + 0.15); j <= toCell(r.z1 + this.R - 0.15); j++) this.static[i * N + j] = 1;
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = toWorld(i), z = toWorld(j);
      if (Math.abs(x) > INNER - this.R + 0.06 || Math.abs(z) > INNER - this.R + 0.06) this.static[i * N + j] = 1;
    }
  }

  // Returns a list of {x, z} waypoints from (sx,sz) to (tx,tz), or null. `free` = obstacles to ignore (target pole).
  route(sx, sz, tx, tz, { robots = [], ignorePole = null, avoidRings = [], squad = null, stationKeepOut = 0, ringedPoles = null } = {}) {
    const grid = this.static.slice();
    if (ringedPoles && ringedPoles.size) {      // poles that already hold rings: leave extra room so a passing bot cannot knock a ring off
      for (const b of this.poleBlocks) {
        if (!ringedPoles.has(b.pole) || b.pole === ignorePole) continue;
        const r = FIELD.highPole.baseDiameter / 2 + this.R + BOT.poleExtraClearance;
        for (let i = toCell(b.x - r); i <= toCell(b.x + r); i++) for (let j = toCell(b.z - r); j <= toCell(b.z + r); j++) {
          if (Math.hypot(toWorld(i) - b.x, toWorld(j) - b.z) <= r && !grid[i * N + j]) grid[i * N + j] = 6;
        }
      }
    }
    if (stationKeepOut > 0) {                 // before LEVEL UP: stay a bit away from both Space Stations
      for (const sq of ['red', 'blue']) {
        const r = stationRects(sq).whole, m = this.R + stationKeepOut;
        if (tx > r.x0 - m && tx < r.x1 + m && tz > r.z0 - m && tz < r.z1 + m) continue;   // the goal itself is in there (e.g. the Drop Zone): don't block it
        for (let i = toCell(r.x0 - m); i <= toCell(r.x1 + m); i++) for (let j = toCell(r.z0 - m); j <= toCell(r.z1 + m); j++) {
          if (!grid[i * N + j]) grid[i * N + j] = 5;
        }
      }
    }
    if (squad) {                              // keep well clear of the other Squad's poles (knocking their rings off is a Major foul)
      for (const b of this.poleBlocks) {
        if (b.pole.squad === squad) continue;
        const r = FIELD.highPole.baseDiameter / 2 + this.R + 0.1;
        for (let i = toCell(b.x - r); i <= toCell(b.x + r); i++) for (let j = toCell(b.z - r); j <= toCell(b.z + r); j++) {
          if (Math.hypot(toWorld(i) - b.x, toWorld(j) - b.z) <= r && !grid[i * N + j]) grid[i * N + j] = 4;
        }
      }
    }
    if (ignorePole) {
      const r = FIELD.highPole.baseDiameter / 2 + this.R + CELL;
      for (let i = toCell(ignorePole.x - r); i <= toCell(ignorePole.x + r); i++) for (let j = toCell(ignorePole.z - r); j <= toCell(ignorePole.z + r); j++) {
        // keep cells that another pole blocks
        const x = toWorld(i), z = toWorld(j);
        if (!this.poleBlocks.some((b) => b.pole !== ignorePole && Math.hypot(b.x - x, b.z - z) <= FIELD.highPole.baseDiameter / 2 + this.R)) grid[i * N + j] = 0;
      }
    }
    for (const o of robots) {
      const r = 0.5;
      for (let i = toCell(o.x - r); i <= toCell(o.x + r); i++) for (let j = toCell(o.z - r); j <= toCell(o.z + r); j++) {
        if (Math.hypot(toWorld(i) - o.x, toWorld(j) - o.z) <= r) grid[i * N + j] = 2;
      }
    }
    for (const o of avoidRings) {            // the other Squad's loose rings: go round them (pushing them is a foul)
      const r = this.R + 0.05;
      for (let i = toCell(o.x - r); i <= toCell(o.x + r); i++) for (let j = toCell(o.z - r); j <= toCell(o.z + r); j++) {
        if (Math.hypot(toWorld(i) - o.x, toWorld(j) - o.z) <= r && !grid[i * N + j]) grid[i * N + j] = 3;
      }
    }
    let s = toCell(sx) * N + toCell(sz), t = toCell(tx) * N + toCell(tz);
    // start or goal inside something: use the nearest free cell
    const nearestFree = (c) => {
      if (!grid[c]) return c;
      const ci = Math.floor(c / N), cj = c % N;
      for (let rad = 1; rad < 14; rad++) {
        let best = -1, bd = Infinity;
        for (let i = ci - rad; i <= ci + rad; i++) for (let j = cj - rad; j <= cj + rad; j++) {
          if (i < 0 || j < 0 || i >= N || j >= N || grid[i * N + j]) continue;
          const d = (i - ci) ** 2 + (j - cj) ** 2;
          if (d < bd) { bd = d; best = i * N + j; }
        }
        if (best >= 0) return best;
      }
      return c;
    };
    s = nearestFree(s); t = nearestFree(t);
    const g = new Float32Array(N * N).fill(Infinity), came = new Int32Array(N * N).fill(-1);
    const open = [[0, s]]; g[s] = 0;
    const ti = Math.floor(t / N), tj = t % N;
    const h = (c) => Math.hypot(Math.floor(c / N) - ti, (c % N) - tj);
    const push = (f, c) => { open.push([f, c]); let k = open.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (open[p][0] <= open[k][0]) break; [open[p], open[k]] = [open[k], open[p]]; k = p; } };
    const pop = () => { const top = open[0], last = open.pop(); if (open.length) { open[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < open.length && open[l][0] < open[m][0]) m = l; if (r < open.length && open[r][0] < open[m][0]) m = r; if (m === k) break; [open[m], open[k]] = [open[k], open[m]]; k = m; } } return top; };
    let found = false, steps = 0;
    while (open.length && steps++ < 20000) {
      const [, c] = pop();
      if (c === t) { found = true; break; }
      const ci = Math.floor(c / N), cj = c % N;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const n = i * N + j;
        if (grid[n] && n !== t) continue;
        if (di && dj && (grid[ci * N + j] || grid[i * N + cj])) continue;   // no cutting corners
        const ng = g[c] + (di && dj ? 1.4142 : 1);
        if (ng < g[n]) { g[n] = ng; came[n] = c; push(ng + h(n), n); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let c = t; c !== -1; c = came[c]) cells.push(c);
    cells.reverse();
    // keep only the corners of the path
    const pts = cells.map((c) => ({ x: toWorld(Math.floor(c / N)), z: toWorld(c % N) }));
    const out = [];
    for (let k = 0; k < pts.length; k++) {
      if (k === 0 || k === pts.length - 1) { out.push(pts[k]); continue; }
      const a = pts[k - 1], b = pts[k], c = pts[k + 1];
      if (Math.sign(b.x - a.x) !== Math.sign(c.x - b.x) || Math.sign(b.z - a.z) !== Math.sign(c.z - b.z)) out.push(b);
    }
    out[out.length - 1] = { x: tx, z: tz };
    return this.#smooth(out, grid);
  }

  // drop waypoints when a straight line to a later one is clear
  #smooth(pts, grid) {
    if (pts.length <= 2) return pts;
    const clear = (a, b) => {
      const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / (CELL / 2));
      for (let k = 1; k < n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
        if (grid[toCell(x) * N + toCell(z)]) return false;
      }
      return true;
    };
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !clear(pts[i], pts[j])) j--;
      out.push(pts[j]); i = j;
    }
    return out;
  }
}
