// config/intro.js - everything you may want to change about the opening animation.
export const INTRO = {
  lines: ['PRESENTING', 'HYPERDRIVE', 'NOW ONLINE'],   // small, big, small
  green: 0x39ff14,                                     // colour of the robot outline
  background: '#000000',                               // the screen the title appears on (always black)
  ink: '#39ff14',                                      // colour of the title before it glitches
  glitchColours: ['#39ff14', '#ff2bd6', '#00e5ff', '#ffe14d', '#ff5a3c', '#ffffff'],
  glyphs: '\u2588\u2593\u2592\u2591#/?*01',                 // what a broken letter turns into
  // Full intro (first visit): the second at which each part STARTS
  //   draw: lines appear   solid: robot fills in   drive: it drifts in a circle   outline: back to lines
  //   rush: zoom into its centre   page: the title screen opens and the text expands in   leave: the text glitches out
  full: { draw: 0, solid: 1.6, drive: 2.8, outline: 4.8, rush: 5.2, page: 6.4, leave: 8.0, end: 9.2 },
  // Short intro: no building up of lines and no text
  short: { drive: 0, outline: 1.9, rush: 2.3, end: 3.4 },
  // The drift. radius: size of the circle (1 = half the robot's length across), slip: how sideways it slides
  // (radians), markWidth: tyre mark width in metres. Looks only, not real physics.
  drift: { radius: 1.1, slip: 0.6, markWidth: 0.03 },
  sfxVolume: 0.6,   // 0 = silent, 1 = loudest
};
