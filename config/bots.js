// config/bots.js
// Settings for the computer drivers (Stage 3). These are game settings, not physics.

// Easy / Medium / Hard, picked on the Home page.
// - speedPercent: how fast the bot drives (same 25/50/75/100 steps a human can pick).
// - payloadFirst: whether one bot fetches its Payload right away (the real-match strategy).
// - doubleBalance: whether a bot, once docked, actively shuffles to balance the Space Station
//   (the end-game move your team pulled off twice in a real match).
export const BOT_LEVELS = {
  easy:   { label: 'Easy',   speedPercent: 45, payloadFirst: false, doubleBalance: false },
  medium: { label: 'Medium', speedPercent: 65, payloadFirst: true,  doubleBalance: false },
  hard:   { label: 'Hard',   speedPercent: 85, payloadFirst: true,  doubleBalance: true },
};

export const BOT = {
  level: 'medium',
  speedPercent: BOT_LEVELS.medium.speedPercent,
  payloadFirst: BOT_LEVELS.medium.payloadFirst,
  doubleBalance: BOT_LEVELS.medium.doubleBalance,
  clearance: 0.02,             // m, how far above the pole top the ring's bottom is held when placing
  dockStartsAfterLevelUp: 2,   // s after LEVEL UP starts, bots go to their Space Station
  humanPlayerEvery: 2.5,       // s, a bot Squad's Human Player adds a CORE this often...
  humanPlayerKeep: 2,          // ...while fewer than this many of its CORE lie in the Source Zone
  payloadDropAt: 0.43,         // m from each wall of the Drop Zone corner where the robot stops to tip out the Payload
};

// Call once before a match starts (main.js does this from the Home page's choice).
export function setBotLevel(level) {
  const L = BOT_LEVELS[level] || BOT_LEVELS.medium;
  BOT.level = level in BOT_LEVELS ? level : 'medium';
  BOT.speedPercent = L.speedPercent;
  BOT.payloadFirst = L.payloadFirst;
  BOT.doubleBalance = L.doubleBalance;
}
