// config/intro.js - everything you may want to change about the opening animation.
export const INTRO = {
  lines: ['PRESENTING', 'HYPERDRIVE', 'NOW ONLINE'],   // small, big, small
  green: 0x39ff14,                                     // colour of the robot outline
  glitchColours: ['#39ff14', '#ff2bd6', '#00e5ff', '#ffe14d', '#ff5a3c', '#ffffff'],
  // Full intro (first visit): the second at which each part STARTS
  full: { draw: 0, solid: 1.8, morph: 2.9, glitch: 3.5, settle: 4.9, black: 5.3, end: 5.7 },
  // Short intro (later visits): length in seconds
  short: { end: 1.6 },
  sfxVolume: 0.5,   // 0 = silent, 1 = loudest
};
