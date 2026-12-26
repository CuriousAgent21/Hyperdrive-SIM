// node tests/rewards.check.mjs - the examples Reyansh approved
import { computeRewards } from '../src/game/rewards.js';

const base = { practice: false, result: 'win', difficulty: 'medium', assist: false, station: 'dock', payload: false, starCores: 0, starMap: false, cores: 6, noFouls: true };
let failed = 0;
const check = (name, facts, shards, rank) => {
  const r = computeRewards({ ...base, ...facts });
  const ok = r.shards === shards && r.rank === rank;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${r.shards} Shards, ${r.rank} ranking points`);
};
check('win on Medium', {}, 105, 129);
check('same with Assist Mode', { assist: true }, 35, 43);
check('practice gives no ranking points', { practice: true }, 35, 0);
check('loss on Easy bots', { result: 'loss', difficulty: 'easy' }, 18, 22);
check('goals stop at 20 Shards', { cores: 30, station: 'none', noFouls: false, difficulty: 'easy', result: 'draw' }, 30, 45);
check('full Star Map', { cores: 0, station: 'none', noFouls: false, starCores: 3, starMap: true, difficulty: 'easy', result: 'draw' }, 45, 54);
process.exit(failed ? 1 : 0);
