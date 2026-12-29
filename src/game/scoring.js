// src/game/scoring.js
// Works out what is scored right now. Points come from config/rules.js (Table 4.5.1).
// The manual counts points at the END of the match (except fouls); the game shows the same sum live.

import { FIELD } from '../../config/field.js';
import { POINTS, STARBURST } from '../../config/rules.js';
import { inDropZone, circleInside, stationRects, inRect, boxCorners, inDropZoneLoose } from './geometry.js';

const C = FIELD.core;
const THREAD = C.innerDiameter / 2 - FIELD.highPole.shaftDiameter / 2 + 0.002;   // how far off-centre a threaded ring can be

// Which pole a ring is threaded on (the pole goes through its hole), or null.
export function poleOfRing(ring, poles) {
  if (ring.state !== 'floor') return null;
  const p = ring.body.translation();
  for (const pole of poles) {
    if (Math.hypot(p.x - pole.x, p.z - pole.z) <= THREAD && p.y >= pole.baseY && p.y <= pole.topY + 0.005) return pole;
  }
  return null;
}

// A ring lying in a Drop Zone: completely inside and touching the floor (3.6.1).
export function ringInDropZone(ring, squad) {
  if (ring.state !== 'floor') return false;
  const p = ring.body.translation();
  if (p.y > C.thickness / 2 + 0.006) return false;
  return circleInside((x, z) => inDropZone(squad, x, z), p.x, p.z, C.outerDiameter / 2);
}

// Payload scored: tipped out by the Cargo Bay, completely inside its own Drop Zone, on the floor (3.7).
export function payloadScored(p) {
  if (p.state !== 'floor' || !p.fromCargo || p.dirty) return false;
  const t = p.body.translation();
  const h = FIELD.payload.size / 2;
  if (t.y > h + 0.01) return false;
  return boxCorners(t, p.body.rotation(), h).every((c) => inDropZoneLoose(p.squad, c.x, c.z));
}

// Space Station status of one robot: 'none' | 'engage' | 'dock' | 'balance' (3.3.3).
export function stationStatus(robot, station) {
  if (station.supported(robot)) return station.level ? 'balance' : 'dock';
  const r = stationRects(station.squad).whole;
  return robot.footprint().some((q) => inRect(r, q.x, q.z, 0.01)) ? 'engage' : 'none';
}

// The STAR MAP: 3 elements from the bottom of the pole up, two Golden and one Squad CORE (3.4.2).
export function randomStarMap(rand = Math.random) {
  const i = Math.floor(rand() * 3);
  return [0, 1, 2].map((k) => (k === i ? 'squad' : 'gold'));
}

export function computeScore({ elements, robots, starMap, foulPoints = { red: 0, blue: 0 }, levelUp = true, only = null }) {
  const out = {};
  for (const squad of ['red', 'blue']) {
    out[squad] = { highPole: 0, starPole: 0, goldenStarPole: 0, starBonus: 0, apexPole: 0, dropZone: 0, goldenDropZone: 0,
      station: 0, payloadBonus: 0, fouls: foulPoints[squad] || 0, coresScored: 0, payloadScored: false, stations: [] };
  }
  const onPole = new Map();     // pole -> rings (bottom first)
  for (const ring of elements.rings) {
    const pole = poleOfRing(ring, elements.poles);
    if (pole) {
      if (!onPole.has(pole)) onPole.set(pole, []);
      onPole.get(pole).push(ring);
      continue;
    }
    for (const squad of ['red', 'blue']) {
      if (ring.squad !== squad || !ringInDropZone(ring, squad)) continue;
      if (only && ring.by !== only) continue;
      if (ring.kind === 'gold') out[squad].goldenDropZone += POINTS.goldenDropZone;
      else { out[squad].dropZone += POINTS.dropZone; if (STARBURST.countsDropZoneCore) out[squad].coresScored++; }
    }
  }
  for (const [pole, rings] of onPole) {
    const s = out[pole.squad];
    rings.sort((a, b) => a.body.translation().y - b.body.translation().y);
    const legal = rings.slice(0, pole.capacity).filter((r) => r.squad === pole.squad);   // only your own CORE count on your poles
    for (const r of legal) {
      if (only && r.by !== only) continue;
      if (pole.kind === 'highPole' && r.kind !== 'gold') { s.highPole += POINTS.highPole; s.coresScored++; }
      if (pole.kind === 'apexPole' && r.kind !== 'gold') { s.apexPole += POINTS.apexPole; s.coresScored++; }
      if (pole.kind === 'starPole') {
        if (r.kind === 'gold') s.goldenStarPole += POINTS.goldenStarPole;
        else { s.starPole += POINTS.starPole; s.coresScored++; }
      }
    }
    if (pole.kind === 'starPole' && starMap && rings.length === 3 && legal.length === 3 && (!only || legal.some((r) => r.by === only))) {
      const pattern = rings.map((r) => (r.kind === 'gold' ? 'gold' : 'squad'));
      if (pattern.every((k, i) => k === starMap[i])) s.starBonus += POINTS.starBonus;
    }
  }
  for (const robot of robots) {
    if (only && robot !== only) continue;
    const st = elements.stations[robot.squad];
    const status = levelUp ? stationStatus(robot, st) : 'none';   // the Space Station only counts in the last 30 s
    out[robot.squad].stations.push({ robot: robot.name, status });
    out[robot.squad].station += status === 'balance' ? POINTS.balance : status === 'dock' ? POINTS.dock : status === 'engage' ? POINTS.engage : 0;
  }
  for (const squad of ['red', 'blue']) {
    const mine = elements.payloads.filter((p) => p.squad === squad);
    const scored = mine.filter(payloadScored).length;
    out[squad].payloadScored = scored > 0;
    if (mine.length >= 2 && scored === mine.length) out[squad].payloadBonus = POINTS.payloadBonus;
    const s = out[squad];
    s.total = s.highPole + s.starPole + s.goldenStarPole + s.starBonus + s.apexPole + s.dropZone + s.goldenDropZone
      + s.station + s.payloadBonus + (only ? 0 : s.fouls);
  }
  return out;
}

// STARBURST threshold for a Squad right now (4.5.1).
export function starburstThreshold(payloadScoredNow) {
  return STARBURST.threshold - (payloadScoredNow ? STARBURST.payloadReduction : 0);
}
