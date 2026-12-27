// config/intro.js - everything you may want to change about the opening animation.
export const INTRO = {
  lines: ['PRESENTING', 'HYPERDRIVE', 'NOW ONLINE'],   // small, big, small
  green: 0x39ff14,                                     // colour of the robot outline
  background: '#000000',                               // the screen the title appears on (always black)
  ink: '#39ff14',                                      // colour of the title before it glitches
  glitchColours: ['#39ff14', '#ff2bd6', '#00e5ff', '#ffe14d', '#ff5a3c', '#ffffff'],
  glyphs: '\u2588\u2593\u2592\u2591#/?*01',                 // what a broken letter turns into
  // Full intro (first visit): the second at which each part STARTS
  //   draw: lines appear   solid: robot fills in and revs   outline: back to lines   rush: zoom into its centre
  //   page: the title screen opens from that centre and the text expands in   leave: the text glitches out
  full: { draw: 0, solid: 1.8, outline: 3.6, rush: 4.0, page: 5.2, leave: 6.5, end: 7.7 },
  // Short intro (later visits): length in seconds
  short: { end: 1.6 },
  sfxVolume: 0.5,   // 0 = silent, 1 = loudest
};
