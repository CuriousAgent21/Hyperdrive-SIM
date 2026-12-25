// config/field.js
// Field sizes come from the Game Manual (inches are converted to metres).
// Element POSITIONS are NOT in the manual: they stay empty until we have the
// NRL Field Measurement Document or your arena CAD. Nothing is guessed.

export const IN = 0.0254; // one inch in metres

export const FIELD = {
  size: 144 * IN,                                   // 3.1 outer edge to outer edge
  tile: { size: 24 * IN, thickness: 0.020, perSide: 6 }, // 3.1: 36 tiles
  wall: { height: 9 * IN, thickness: 0.018 },       // 3.2.1

  // Zone sizes (3.2.2)
  startZone:  { width: 48 * IN, depth: 24 * IN, tape: 1 * IN },
  sourceZone: { size: 26 * IN, tape: 1 * IN },       // 26 in square in a corner, with a diagonal tape line
  dropZone:   { leg: 25 * IN, tape: 1 * IN },       // square cut in half = right triangle

  // Element sizes (3.3, 3.4)
  // baseHeight, capDiameter and capHeight are for looks only (from the drawing / my choice).
  highPole: { shaftDiameter: 1 * IN, height: 0.130, baseDiameter: 0.105, baseHeight: 0.006, capDiameter: 2 * IN, capHeight: 0.5 * IN },
  starPole: { shaftDiameter: 1 * IN, height: 0.100, baseDiameter: 0.105, baseHeight: 0.006, capDiameter: 2 * IN, capHeight: 0.5 * IN },
  apexPole: { shaftDiameter: 1 * IN, height: 0.170, heightAboveFloor: 0.365 }, // top of the pole 365 mm above the tiles
  // Space Station, MEASURED from the arena STL (metres): platform 24 x 27.6 in, top 234 mm above the tiles,
  // ramps run from the platform ends down to the floor over 13.9 in (about 29 degrees).
  spaceStation: {
    platformX: 24.0 * IN, platformZ: 27.6 * IN, platformTop: 0.234, platformThickness: 0.020,
    rampLength: 13.9 * IN, rampEndHeight: 0.001,   // ramp foot lies flat on the tiles
    edgeWallHeight: 0.07,      // PLACEHOLDER m, the small walls along the two long edges so a robot cannot slide off sideways (measure yours). 0.04 was too low: the 55 mm wheel rolled over it
    edgeWallThickness: 0.005,  // PLACEHOLDER m (5 mm, thin like the real one; was 0.012 and 0.025 earlier)
    maxTiltDeg: 6,        // PLACEHOLDER how far the platform can tip (not measured)
    balancedDeg: 3,       // PLACEHOLDER within this angle the station counts as level (BALANCE). Was 2: a robot had to sit within about 1.3 cm of the middle
    tiltPerKgM: 10,       // PLACEHOLDER degrees of tip per (kg x m) of unbalanced weight. Was 25: 1 cm off-centre already tipped it 1.5 degrees
  },
  vaultZone: { radius: 14 * IN },   // PLACEHOLDER the manual names a Vault Zone but gives no size
  payload: { size: 3 * IN, mass: 0.2 }, // PLACEHOLDER your team builds this: 2-4 in cube, max 400 g
  vault:    { diameter: 0.108, height: 0.205,
              wallThickness: 0.0035,    // PLACEHOLDER m, the tube wall (the inside is 3 mm wider than the 95 mm CORE all round, so the stack can drop)
              windowDeg: 70,            // PLACEHOLDER half-width of the opening in the tube, in degrees (70 = a bit more than a CORE wide)
              windowRings: 2 },         // the opening is as tall as this many CORE: only these (the bottom ones) can be taken
  core:     { outerDiameter: 0.095, innerDiameter: 0.055, thickness: 0.030, mass: 0.040 },

  // Which side each Squad starts on, and which corners hold its Drop and Source Zones.
  // Corner numbers are [x, z] signs: -1 = the red Space Station / red Start Zone side.
  squads: {
    red:  { color: 0xd7332b, zSide: -1, dropCorner: [-1, -1], sourceCorner: [-1, +1] },
    blue: { color: 0x2f5fd8, zSide: +1, dropCorner: [+1, +1], sourceCorner: [+1, -1] },
  },
  goldColor: 0xe8b923,

  // Positions in metres from the field centre: [x, z].
  // Source: NRL 2026 Official Arena Dimensions drawing, read against the 24 in tile grid.
  // Heights and sizes come from the manual where the two differ (e.g. Star Pole 100 mm, not 109 mm).
  positions: {
    highPoles: {
      red:  [[-24, -24], [0, -24], [24, -24]].map(([x, z]) => [x * IN, z * IN]),
      blue: [[-24, 24],  [0, 24],  [24, 24]].map(([x, z]) => [x * IN, z * IN]),
    },
    starPoles: {
      red:  [[-24, -60], [24, -60]].map(([x, z]) => [x * IN, z * IN]),
      blue: [[-24, 60],  [24, 60]].map(([x, z]) => [x * IN, z * IN]),
    },
    // The 3 pre-placed CORE per Squad (least certain, about +/- 1 in)
    startCores: {
      red:  [[-24, 16],  [24, 16],  [0, 4]].map(([x, z]) => [x * IN, z * IN]),
      blue: [[-24, -16], [24, -16], [0, -4]].map(([x, z]) => [x * IN, z * IN]),
    },
    // Vault centres, MEASURED from your arena STL (Field_Assembly_Final.stl): about +/- 0.5 in.
    // (was red [-46, +69.2] in, blue [+46, -69.2] in - an estimate from the drawing)
    vault: {
      red:  [-48.0 * IN, +69.4 * IN],
      blue: [+48.0 * IN, -69.4 * IN],
    },
    // Space Stations, MEASURED from your arena STL. One per Squad on the side walls. Red = the -x side
    // (that side also has the red Source Zone, Drop Zone and Vault - my reading, the manual does not say).
    // Each is a tilting platform with a ramp at both ends (ends point along z). Inches, z as in the game.
    spaceStation: {
      // x was 60.4 (STL), which put the platform's outer edge 1.1 in INSIDE the arena wall. 58.8 leaves a gap of about 1 cm
      // between the station and the arena wall, where the Apex Pole comes out of the wall (you described it: the robot reaches over).
      red:  { x: -58.8, z: 0 },
      blue: { x: +58.8, z: 0 },
    },
    // Apex Poles (2 per Squad) stand at the wall end of the Space Station, MEASURED from the STL: x +/- 71.4 in, z +/- 6.1 in.
    apexPoles: {
      red:  [[-71.4, -6.1], [-71.4, 6.1]].map(([x, z]) => [x * IN, z * IN]),
      blue: [[+71.4, -6.1], [+71.4, 6.1]].map(([x, z]) => [x * IN, z * IN]),
    },
    // Two tall posts OUTSIDE the field in opposite corners, 978 mm above the tile top (what they are: not confirmed).
    tallPostMeasured: [ { x: -85.2, z: -85.2 }, { x: +86.1, z: +86.0 } ],
  },
};
