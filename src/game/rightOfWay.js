// src/game/rightOfWay.js
// Right of way: when two robots are about to meet, ONE goes first and the other moves out of the way.
// The robot with the more important job goes first: Payload, then holding a CORE, then empty.
// Teammates and opponents are treated the same. All distances are in config/bots.js (BOT.rightOfWay).

import { BOT } from '../../config/bots.js';
import { INNER, inSourceZone, inVaultZone } from './geometry.js';

// How important is this robot's job? A bigger number goes first.
export function jobRank(robot) {
  const state = robot.bot?.state;
  if (robot.cargo || ['getPayload', 'deliverPayload', 'dumpWait'].includes(state)) return 3;   // Payload
  if (robot.claw?.held) return 2;                                                                // holding a CORE
  return 1;                                                                                      // empty
}

// Is any corner of this robot inside its own Vault Zone? Opponents may not touch it there (rule G4.18).
export function inOwnVault(robot) {
  return robot.footprint().some((p) => inVaultZone(robot.squad, p.x, p.z));
}

// Does robot a go before robot b? An opponent protected in its Vault Zone first, then the more important job.
// Ties: a person first, then robot 1, then Red.
export function goesFirst(a, b) {
  if (a.squad !== b.squad && inOwnVault(a) !== inOwnVault(b)) return inOwnVault(a);
  const diff = jobRank(a) - jobRank(b);
  if (diff !== 0) return diff > 0;
  if (!a.bot !== !b.bot) return !a.bot;
  if (a.slot !== b.slot) return a.slot < b.slot;
  return a.squad === 'red';
}

// The next `length` metres a robot means to drive, as a list of points (its planned route).
function pathAhead(robot, length) {
  const p = robot.body.translation();
  const points = [{ x: p.x, z: p.z }];
  const route = robot.bot?.path;
  const v = robot.body.linvel();
  // a person (or a bot with no route): guess from how it is moving
  const rest = route?.length ? route : [{ x: p.x + v.x, z: p.z + v.z }];
  let left = length;
  for (const q of rest) {
    const last = points[points.length - 1];
    const d = Math.hypot(q.x - last.x, q.z - last.z);
    if (d >= left) { points.push({ x: last.x + ((q.x - last.x) * left) / d, z: last.z + ((q.z - last.z) * left) / d }); break; }
    points.push({ x: q.x, z: q.z });
    left -= d;
  }
  return points;
}

// Closest distance from point (x, z) to that list of points joined by straight lines, and the closest spot on it.
function closestOn(points, x, z) {
  let best = { d: Infinity, x: points[0].x, z: points[0].z };
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[i + 1] || a;
    const dx = b.x - a.x, dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2)) : 0;
    const cx = a.x + dx * t, cz = a.z + dz * t;
    const d = Math.hypot(x - cx, z - cz);
    if (d < best.d) best = { d, x: cx, z: cz };
  }
  return best;
}

// Would stepping to (x, z) be a foul? Checks a circle about the robot's size round that spot.
function foulSpot(bot, x, z) {
  const opp = bot.robot.squad === 'red' ? 'blue' : 'red';
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const px = x + Math.sin(a) * 0.27, pz = z + Math.cos(a) * 0.27;
    if (inSourceZone(opp, px, pz) || inVaultZone(opp, px, pz)) return true;          // the other Squad's zones
  }
  const near = (o) => o.squad === opp && o.state === 'floor' && Math.hypot(o.body.translation().x - x, o.body.translation().z - z) < 0.3;
  return bot.match.elements.rings.some(near) || bot.match.elements.payloads.some(near);   // their CORE and Payload
}

// Where should the robot that lets the other pass go? A spot away from the other robot and its route.
function clearSpot(bot, me, other, route) {
  const { step } = BOT.rightOfWay;
  let best = null, bestScore = -Infinity;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const x = me.x + Math.sin(a) * step, z = me.z + Math.cos(a) * step;
    if (Math.max(Math.abs(x), Math.abs(z)) > INNER - 0.32) continue;                                // into a wall (the claw would stick out)
    if (foulSpot(bot, x, z) || foulSpot(bot, (me.x + x) / 2, (me.z + z) / 2)) continue;             // there, or on the way there
    const mx = (me.x + x) / 2, mz = (me.z + z) / 2;                                                  // the way there must not lead into a robot
    if (bot.match.robots.some((r) => { if (r === bot.robot) return false; const q = r.body.translation(); return Math.hypot(q.x - mx, q.z - mz) < Math.min(0.4, Math.hypot(q.x - me.x, q.z - me.z)); })) continue;
    if (bot.match.elements.poles.some((q) => Math.hypot(q.x - x, q.z - z) < 0.3)) continue;          // into a pole
    if (bot.keepingAway() && bot.nearStation(x, z, 0.22)) continue;                                  // onto a Space Station
    if (bot.match.robots.some((r) => r !== bot.robot && Math.hypot(r.body.translation().x - x, r.body.translation().z - z) < 0.4)) continue;
    const t = other.body.translation();
    const score = closestOn(route, x, z).d + 0.5 * Math.hypot(x - t.x, z - t.z);
    if (score > bestScore) { bestScore = score; best = { x, z }; }
  }
  return best;
}

// Should this bot do something else than its job right now, to let another robot pass?
// Returns null (carry on), { wait: true } (stand still) or { moveTo: {x, z} } (get out of the way).
// `other` in the answer is the robot being let past.
export function rightOfWay(bot) {
  const cfg = BOT.rightOfWay;
  if (!cfg.on) return null;
  const move = findMove(bot, cfg);
  const now = bot.match.time;
  // how long has this bot been giving way without a break? (a gap under 2 s, such as a back-off, does not count)
  if (now - (bot.rowLast ?? -5) > 2) bot.rowSince = now;
  if (!move) return null;
  bot.rowLast = now;
  // far too long: the two are boxed in (say, in a corner). The one going first picks a different CORE.
  if (now - bot.rowSince > cfg.deadlockAfter) {
    const first = move.other.bot;
    if (first?.state === 'approach' && first.target) { first.blacklist.set(first.target, now + 8); first.set('seek', null); first.path = null; }
    bot.rowSince = now;
  }
  return move;
}

function findMove(bot, cfg) {
  // careful moves are not interrupted: placing, gripping, reversing with the Payload, driving up the ramp
  if (['grip', 'place', 'release', 'docked'].includes(bot.state)) return null;
  if ((bot.state === 'dock' && bot.lined) || (bot.state === 'deliverPayload' && bot.reversing) || (bot.state === 'approach' && bot.final)) return null;

  const robot = bot.robot, me = robot.body.translation();
  for (const other of bot.match.robots) {
    if (other === robot || !goesFirst(other, robot)) continue;
    const t = other.body.translation();
    const gap = Math.hypot(me.x - t.x, me.z - t.z);
    if (gap > cfg.range) continue;
    const theirs = pathAhead(other, cfg.look);
    // am I in their way? then move aside
    if (closestOn(theirs, me.x, me.z).d < cfg.room) {
      const spot = clearSpot(bot, me, other, theirs);
      return spot ? { moveTo: spot, other } : { wait: true, other };
    }
    // would my next bit of route cross theirs? then wait for them to pass
    const mine = pathAhead(robot, cfg.look / 2);
    if (gap < cfg.waitRange && mine.some((q) => closestOn(theirs, q.x, q.z).d < cfg.room)) return { wait: true, other };
  }
  return null;
}
