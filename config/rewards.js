// config/rewards.js - how Shards and ranking points are earned. Change the numbers here.
// Shards buy attachments (shop comes later). Ranking points are for the leaderboard.
// All numbers are PLACEHOLDERS until play-tested. (The leaderboard database has its own copy: supabase/leaderboard.sql)

export const REWARDS = {
  //            Shards, ranking points
  finish:      { shards: 10, rank: 5,  label: 'Finished the match' },
  balance:     { shards: 10, rank: 15, label: 'Balance' },          // only one of Balance / Dock counts
  dock:        { shards: 5,  rank: 8,  label: 'Dock' },
  payload:     { shards: 5,  rank: 10, label: 'Payload Bonus' },
  starCore:    { shards: 5,  rank: 8,  label: 'Star Map CORE' },    // for each CORE in the right place
  starMap:     { shards: 20, rank: 25, label: 'Complete Star Map' },// on top of the three above
  goals:       { shards: 5,  rank: 10, label: 'CORE goals', every: 3, maxSteps: 4 },
  noFouls:     { shards: 10, rank: 10, label: 'No fouls' },
};

// Each of YOUR fouls takes this many Shards and ranking points away, before the multipliers (never below 0).
export const FOUL_CUT = { major: 2, minor: 1 };
// If fouls take you down to 0 but your Squad still won, you get this many of each.
export const WIN_FLOOR = 5;

// Everything is multiplied together
export const MULTIPLIERS = {
  result: { win: 2, draw: 1, loss: 0.5 },
  difficulty: { easy: 1, medium: 1.5, hard: 2, ultra: 3,    // the bots
    d1: 1, d2: 1, d3: 1, d4: 1, d5: 1, d6: 1, d7: 1, d8: 1, d9: 1, d10: 1 },   // precision levels (the server also gives 1x)
  practice: 1,                                     // "Practice alone": Shards only
  assist: 1 / 3,                                   // Assist Mode on
};
