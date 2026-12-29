// src/game/rewards.js - turns a finished match into Shards and ranking points (numbers: config/rewards.js).
import { REWARDS, MULTIPLIERS } from '../../config/rewards.js';
import { poleOfRing } from './scoring.js';

// What happened in the match, or null if this kind of match earns nothing
// (two players, Watch bots, ended early). setup is 'onePlayer' (a real match) or 'solo' (practice).
export function matchFacts(match, { setup, difficulty, assist }) {
  if (match.endedEarly || match.tutorial || (setup !== 'onePlayer' && setup !== 'solo')) return null;
  const me = match.players[1];
  const sq = me.squad, team = match.score[sq], theirs = match.score[sq === 'red' ? 'blue' : 'red'];
  const mine = match.scoreOf(me)[sq];      // only what YOU scored; win / draw / loss still uses the team score

  // Star Map: CORE on your Star Pole that sit in the right place, counted from the bottom
  let starCores = 0;
  for (const pole of match.elements.poles.filter((p) => p.squad === sq && p.kind === 'starPole')) {
    match.elements.rings.filter((r) => poleOfRing(r, match.elements.poles) === pole)
      .sort((a, b) => a.body.translation().y - b.body.translation().y)
      .slice(0, 3)
      .forEach((r, i) => { if (r.squad === sq && r.by === me && (r.kind === 'gold' ? 'gold' : 'squad') === match.starMap[i]) starCores++; });
  }
  return {
    practice: setup === 'solo',
    result: team.total > theirs.total ? 'win' : team.total < theirs.total ? 'loss' : 'draw',
    difficulty,
    assist: !!assist,
    station: mine.stations.find((s) => s.robot === me.name)?.status ?? 'none',
    payload: mine.payloadBonus > 0,
    starCores,
    starMap: mine.starBonus > 0,
    cores: mine.coresScored,
    noFouls: !match.fouls.list.some((f) => f.squad === sq),
  };
}

export function computeRewards(f) {
  const times = {
    finish: 1,
    balance: f.station === 'balance' ? 1 : 0,
    dock: f.station === 'dock' ? 1 : 0,
    payload: f.payload ? 1 : 0,
    starCore: f.starCores,
    starMap: f.starMap ? 1 : 0,
    goals: Math.min(REWARDS.goals.maxSteps, Math.floor(f.cores / REWARDS.goals.every)),
    noFouls: f.noFouls ? 1 : 0,
  };
  const items = Object.entries(times).filter(([, n]) => n > 0)
    .map(([key, n]) => ({ label: REWARDS[key].label, shards: REWARDS[key].shards * n, rank: REWARDS[key].rank * n }));
  const multiplier = (f.practice ? MULTIPLIERS.practice : MULTIPLIERS.result[f.result] * MULTIPLIERS.difficulty[f.difficulty])
    * (f.assist ? MULTIPLIERS.assist : 1);
  const total = (k) => Math.round(items.reduce((sum, i) => sum + i[k], 0) * multiplier);
  return { items, multiplier, shards: total('shards'), rank: f.practice ? 0 : total('rank') };
}
