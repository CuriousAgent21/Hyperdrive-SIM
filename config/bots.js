// config/bots.js
// Settings for the computer drivers (Stage 3). These are game settings, not physics.

// Easy / Medium / Hard / Ultra Hard, picked on the Home page.
// - speedPercent: how fast the bot drives (same 25/50/75/100 steps a human can pick).
// - payloadFirst: whether one bot fetches its Payload right away (the real-match strategy).
// - doubleBalance: whether a bot, once docked, actively shuffles to balance the Space Station
//   (the end-game move your team pulled off twice in a real match).
export const BOT_LEVELS = {
  easy:   { label: 'Easy',   speedPercent: 45, payloadFirst: false, doubleBalance: false },
  medium: { label: 'Medium', speedPercent: 65, payloadFirst: true,  doubleBalance: false },
  hard:   { label: 'Hard',   speedPercent: 85, payloadFirst: true,  doubleBalance: true },
  ultra:  { label: 'Ultra Hard', speedPercent: 100, closeSpeedPercent: 85, payloadFirst: true, doubleBalance: true },
};

// D1..D10: ten more levels that differ in how PRECISELY a bot places a CORE on a pole.
// - errorMm: how far off the bot aims, in millimetres (the spread in each direction). PLACEHOLDER, not measured.
// - route: 'drop' = Payload, then everything into the Drop Zone
//          'high' = CORE onto High Poles only (scored the most from D4 up in test matches)
const PRECISION = [
  [30, 'drop'], [22, 'drop'], [18, 'drop'],
  [15, 'high'], [13, 'high'], [11, 'high'], [9, 'high'], [7.5, 'high'], [6, 'high'], [4, 'high'],
];
PRECISION.forEach(([errorMm, route], i) => {
  BOT_LEVELS[`d${i + 1}`] = { label: `D${i + 1}`, speedPercent: 100, closeSpeedPercent: 85,
    payloadFirst: route === 'drop', doubleBalance: true, errorMm, route };
});

export const BOT = {
  level: 'medium',
  errorMm: 0,                  // set by the level: 0 = no added aiming error
  route: 'full',               // set by the level: 'full' is the normal plan of Easy to Ultra Hard
  speedPercent: BOT_LEVELS.medium.speedPercent,
  closeSpeedPercent: BOT_LEVELS.medium.speedPercent,
  payloadFirst: BOT_LEVELS.medium.payloadFirst,
  doubleBalance: BOT_LEVELS.medium.doubleBalance,
  clearance: 0.02,             // m, how far above the pole top the ring's bottom is held when placing
  autoHumanPlayer: true,       // the Human Player of a Squad with a person on it also works by itself (CORE when it runs low, Payload for the bot)
  autoPayloadForPlayers: true, // ...and loads the Payload on YOUR robot when it waits still, fully inside the Source Zone (F still works too)
  playerPayloadWait: 0.3,      // s your robot must stand still in the Source Zone before the Payload goes into the Cargo Bay
  playerCoreEvery: 1.0,        // s, how often your Human Player looks and adds a CORE if one is needed...
  playerCoreBusy: 3,           // ...with this many of your CORE already loose on the field it keeps 1 ready in the Source Zone, otherwise 2
  slowNearRobots: true,        // bots slow down when another robot is right ahead, so they never ram it
  payloadLastStart: 40,        // s left: a bot does not start a Payload run after this (a run takes about 30 s)
  payloadWaitSeconds: 45,      // s a bot spends driving to its Source Zone and waiting for the Payload before it gives up (was 14, then 25: the way round the Space Station and the other bots takes about 25 s)
  giveWayAfter: 2,             // s a bot may stand still right next to a person's robot before it backs off and goes round
  humanSpace: 0.75,            // m, bots push away from a robot a person drives inside this distance (a bit firmer than for bots)
  poleExtraClearance: 0.08,    // m of extra room bots keep round a pole that already has rings on it
  stationKeepOut: 0.02,        // m of extra gap (on top of the robot's half-width), bots keep this from a Space Station until LEVEL UP (so they don't climb it or get stuck under it)
  dockRetryAfter: 20,          // s: a bot that has not got onto its Space Station after this long tries from the other end
  redockAfter: 2.5,            // s: a docked bot that is not on the platform any more goes and docks again
  dockStartsAfterLevelUp: 2,   // s after LEVEL UP starts, bots go to their Space Station
  // Right of way (src/game/rightOfWay.js): the robot with the more important job goes first, the other gets out of its way.
  // These are game settings, not physics. All distances are in metres, measured between robot centres.
  rightOfWay: {
    on: true,          // false = the old behaviour
    range: 0.9,        // only think about a robot closer than this
    look: 0.9,         // how much of its route ahead counts as "its way"
    room: 0.45,        // closer to its way than this = I am in the way
    waitRange: 0.7,    // closer than this and our routes cross = I wait
    step: 0.45,        // how far aside I drive to let it pass
    winnerPush: 0.3,   // the robot going first is pushed away from the other one only this much (1 = as before)
    deadlockAfter: 10, // s one bot has been giving way without a break: the bot going first then picks another CORE
  },
  vaultGuard: 0.6,             // m between robot centres: this close to an opponent in its own Vault Zone, a bot never drives toward it (rule G4.18)
  humanPlayerEvery: 2.5,       // s, a bot Squad's Human Player adds a CORE this often...
  humanPlayerKeep: 2,          // ...while fewer than this many of its CORE lie in the Source Zone
  payloadSecondOffset: 0.10,   // m: robot 2 stages this far along the Drop Zone wall, so its Payload lands beside robot 1's (both must fit inside the triangle)
  payloadSecondDeeper: 0.04,   // m: ...and reverses this much less far into the corner (its Payload lands near the wall)
  payloadDeliverSeconds: 50,   // s a bot may take to get its Payload into the Drop Zone before it gives up (was 30: too short with the detour round the Space Station)
  payloadDropAt: 0.40,         // m from each wall of the Drop Zone corner where the robot stops to tip out the Payload
};

// Call once before a match starts (main.js does this from the Home page's choice).
export function setBotLevel(level) {
  const L = BOT_LEVELS[level] || BOT_LEVELS.medium;
  BOT.level = level in BOT_LEVELS ? level : 'medium';
  BOT.speedPercent = L.speedPercent;
  BOT.closeSpeedPercent = L.closeSpeedPercent ?? L.speedPercent;   // speed for careful moves (grab, place, dock)
  BOT.payloadFirst = L.payloadFirst;
  BOT.doubleBalance = L.doubleBalance;
  BOT.errorMm = L.errorMm ?? 0;
  BOT.route = L.route ?? 'full';
}
