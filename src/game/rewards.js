// src/game/rewards.js - turns a finished match into Shards and ranking points (numbers: config/rewards.js).
import { REWARDS, MULTIPLIERS, FOUL_CUT, WIN_FLOOR } from '../../config/rewards.js';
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
  const myFouls = match.fouls.list.filter((f) => f.robot === me.name);      // only your own, not your teammate's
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
    noFouls: !myFouls.length,
    majors: myFouls.filter((f) => f.size === 'major').length,
    minors: myFouls.filter((f) => f.size === 'minor').length,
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
  const sum = (k) => items.reduce((n, i) => n + i[k], 0);
  const cut = (f.majors || 0) * FOUL_CUT.major + (f.minors || 0) * FOUL_CUT.minor;
  if (cut) items.push({ label: 'Your fouls', shards: -Math.min(cut, sum('shards')), rank: -Math.min(cut, sum('rank')) });
  const total = (k) => {
    const n = Math.round(sum(k) * multiplier);
    return !n && cut && f.result === 'win' && !f.practice ? WIN_FLOOR : n;
  };
  return { items, multiplier, shards: total('shards'), rank: f.practice ? 0 : total('rank') };
}
