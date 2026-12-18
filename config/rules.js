// config/rules.js
// Game rules, points and fouls, taken from the Game Manual (section numbers in comments).
// House rules (yours, not in the manual) are kept separate at the bottom.

export const MATCH = {
  durationSeconds: 150,        // 4.4: 2:30
  levelUpSeconds: 30,          // 4.4: final 30 s is LEVEL UP
};

// Table 4.5.1
export const POINTS = {
  highPole: 3,
  starPole: 5,
  apexPole: 9,
  dropZone: 1,
  goldenStarPole: 7,
  goldenDropZone: 3,
  engage: 3,                   // scored per robot (your decision)
  dock: 8,
  balance: 15,                 // one robot alone can Balance (your decision)
  starBonus: 10,               // only when the pole matches the Star Map order
  payloadBonus: 10,            // only when BOTH robots in the Squad score their own Payload
};

export const CAPACITY = {
  highPole: 4,
  starPole: 3,
  apexPole: 6,
  sourceZoneCore: 6,           // G4.3
  controlLimit: 2,             // G4.2
};

export const CORE_COUNTS = {
  fromHumanPlayer: 20,
  onSpikeMarks: 3,
  golden: 6,                   // locked in the Squad's Vault
};

export const STARBURST = {
  threshold: 10,               // Regional value; NRL Championship value is TBD in Table 4.5.2
  payloadReduction: 6,         // 4.5.1: with a Payload scored the threshold becomes 4
  countsDropZoneCore: true,    // your decision
};

export const STAR_MAP = {
  length: 3,                   // two Golden CORE + one Squad-colour CORE
  perMatch: true,              // one pattern per match (your decision)
};

// Table 4.6.1
export const FOUL_SIZE = { minor: 3, major: 15 };

export const TIMING = {
  pinSeconds: 3,               // G4.9
  controlFoulEverySeconds: 3,  // G4.2
  sourceFoulEverySeconds: 5,   // G4.3
};

// Every foul is ON (your decision). "detect" says how the game handles it:
//   'auto'      = checked automatically (the exact rule the game uses is in src/game/fouls.js, FOUL_RULES)
//   'prevented' = cannot happen in the game (e.g. controls are locked before the start and after the end)
//   'referee'   = needs a human judgement (intent, safety) - NOT checked
//   'damage'    = needs the Stage 9 damage system - NOT checked yet
export const FOULS = [
  { id: 'G4.1',  name: 'Scoring element misuse',         penalty: 'Minor per occurrence', detect: 'referee' },
  { id: 'G4.2',  name: 'Control limit (max 2)',          penalty: 'Minor per extra element every 3 s; Major per occurrence after 3 instances (not in Drop Zone)', detect: 'auto' },
  { id: 'G4.3',  name: 'Source Zone capacity (max 6)',   penalty: 'Minor per extra CORE every 5 s', detect: 'auto' },
  { id: 'G4.4',  name: 'Intentional entanglement',       penalty: 'Major, then Yellow Card on second', detect: 'referee' },
  { id: 'G4.5',  name: 'De-scoring opponent elements',   penalty: 'Major per CORE; Yellow Card if repeated; Payload: Major + Payload Bonus to victim', detect: 'auto' },
  { id: 'G4.6',  name: 'Opponent element interference',  penalty: 'Minor per CORE', detect: 'auto', off: true }, // TURNED OFF (your choice): a light bump made rings slide 30 cm
  { id: 'G4.7',  name: 'Field damage',                   penalty: 'Major, then Yellow, then Red if severe', detect: 'damage' },
  { id: 'G4.8',  name: 'Not combat robotics',            penalty: 'Major, Yellow if repeated; Red if opponent Status LED turns off', detect: 'auto' },
  { id: 'G4.9',  name: 'Pinning over 3 s',               penalty: 'Minor, plus Minor every further 3 s', detect: 'auto' },
  { id: 'G4.10', name: 'Human Player boundary',          penalty: 'Minor per occurrence', detect: 'auto' },
  { id: 'G4.11', name: 'Scoring element containment',    penalty: 'Major per element; Yellow if repeated', detect: 'prevented', why: 'the Human Player in the game never throws elements' },
  { id: 'G4.12', name: 'Opponent Space Station',         penalty: 'Major (Dock/Balance on opponent station, or blocking a Squad in LEVEL UP); Yellow if repeated', detect: 'auto' },
  { id: 'G4.13', name: 'Robots must be safe',            penalty: 'Major; robot disabled if unsafe', detect: 'referee' },
  { id: 'G4.14', name: 'Arena interaction',              penalty: 'Verbal Warning, then Major if repeated or over 3 s', detect: 'damage' },
  { id: 'G4.15', name: 'Launching scoring elements',     penalty: 'Minor per element', detect: 'auto' },
  { id: 'G4.16', name: 'Human Player handles Golden CORE', penalty: 'Major per Golden CORE', detect: 'prevented', why: 'the Human Player keys only handle Squad CORE and Payload' },
  { id: 'G4.17', name: 'Opponent Source Zone',           penalty: 'Minor per occurrence', detect: 'auto' },
  { id: 'G4.18', name: 'Vault Zone protection',          penalty: 'Minor (robot that starts the contact)', detect: 'auto' },
  { id: 'G4.19', name: 'Opponent Payload',               penalty: 'Minor; Major + Payload Bonus to victim if scored in violator Drop Zone', detect: 'auto' },
  { id: 'R1.7',  name: 'Horizontal expansion over 18 x 18 in', penalty: 'Major, Yellow if repeated', detect: 'prevented', why: 'your robot is 412 x 356 mm, always inside 18 x 18 in' },
  { id: 'R1.9',  name: 'Extending beyond field perimeter (Apex excepted)', penalty: 'Minor, then Major if repeated', detect: 'auto' },
  { id: 'G3.6',  name: 'Moving before the match starts', penalty: 'Minor, then Major if repeated', detect: 'prevented', why: 'controls are locked until Play' },
  { id: 'G2.6',  name: 'Leaving robot parts on the field', penalty: 'Major; Yellow if intentional', detect: 'damage' },
  { id: 'G5.3',  name: 'Powered movement after match end', penalty: 'Major, Yellow if repeated', detect: 'prevented', why: 'robots are switched off at 0:00' },
];

// HOUSE RULES (yours, not in the manual)
export const HOUSE_RULES = [
  { id: 'H1', name: 'STARBURST button pressed too early', penalty: 'Major', detect: 'auto' },
  { id: 'H2', name: 'Any robot part breaks off, even by accident', penalty: 'Major', detect: 'damage' },
  { id: 'H3', name: 'Breaking field elements', penalty: 'Major', detect: 'damage' },
];

// Fouls with off: true above are never called. Delete "off: true" to switch one back on.
export const FOULS_OFF = new Set(FOULS.filter((f) => f.off).map((f) => f.id));
