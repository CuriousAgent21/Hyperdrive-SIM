// src/ui/popups.js
// Small "+5 CORE  +5 SHARDS" pop-ups under the timer when you score (1 player, or Practice alone).
import './popups.css';
import { matchFacts, computeRewards } from '../game/rewards.js';
import { MULTIPLIERS } from '../../config/rewards.js';

export function startPopups({ setup, difficulty, assist }) {
  const box = document.body.appendChild(document.createElement('div'));
  box.id = 'popups';
  // The most reached so far. A CORE knocked off and put back does not pop up twice.
  let points = 0, cores = 0, shards = 0;

  const show = (parts) => {
    const el = box.appendChild(document.createElement('div'));
    el.innerHTML = parts.map(([cls, text]) => `<b class="${cls}">${text}</b>`).join('');
    setTimeout(() => el.remove(), 1600);
  };

  // Shards for what you have done so far, counting bot level and Assist Mode.
  // The win / draw / loss multiplier is added on the end screen, because nobody knows the result yet.
  const bonus = (setup === 'solo' ? MULTIPLIERS.practice : MULTIPLIERS.difficulty[difficulty]) * (assist ? MULTIPLIERS.assist : 1);
  // "Finished" and "No fouls" are left out: they are only known at the end.
  const shardsNow = (match) => {
    const facts = matchFacts(match, { setup, difficulty, assist });
    if (!facts) return 0;
    const all = computeRewards({ ...facts, noFouls: false, majors: 0, minors: 0 }).items;
    return Math.round(all.slice(1).reduce((sum, item) => sum + item.shards, 0) * bonus);   // the first item is "Finished the match"
  };

  return {
    update(match) {
      if (match.tutorial || match.ended || match.timer.state !== 'running' || Object.keys(match.players).length !== 1) return;
      const me = match.players[1];
      const mine = match.scoreOf(me)[me.squad];      // no pop-up for your teammate's scoring
      const parts = [];
      if (mine.total > points) parts.push(['pts', `+${mine.total - points} ${mine.coresScored > cores ? 'CORE' : 'POINTS'}`]);
      const s = shardsNow(match);
      if (s > shards) parts.push(['shd', `+${s - shards} SHARDS`]);
      points = Math.max(points, mine.total); cores = Math.max(cores, mine.coresScored); shards = Math.max(shards, s);
      if (parts.length) show(parts);
    },
  };
}
