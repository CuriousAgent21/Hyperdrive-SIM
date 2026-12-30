// config/intro.js - everything you may want to change about the opening animation.
export const INTRO = {
  lines: ['PRESENTING', 'HYPERDRIVE', 'NOW ONLINE'],   // small, big, small
  green: 0x39ff14,                                     // outline of the robot's main shape (wheels, chassis, bumpers)
  gold: 0xffc21a,                                      // outline of everything inside it (arm, claw, electronics)
  background: '#000000',                               // the screen the title appears on (always black)
  ink: '#ffffff',                                      // colour of the title before it glitches
  glitchColours: ['#39ff14', '#ffc21a'],               // small flashes; most letters stay in the ink colour
  glyphs: '\u2588\u2593\u2592\u2591#/?*01',                 // what a broken letter turns into
  hold: 0.35,       // seconds the real robot stands still in the front top view
  // The second at which each part STARTS
  //   draw: lines appear   solid: becomes the real robot   drive: sets off   outline: turns into green and gold lines
  //   rush: drives at the screen   gone: out of view   page: the text appears   leave: the text glitches out
  full: { draw: 0, solid: 1.7, drive: 2.3, outline: 7.2, rush: 7.8, gone: 8.8, page: 8.85, leave: 10.4, end: 11.5 },
  // Short intro: the same drive but faster, no drawing and no text
  short: { drive: 0.15, outline: 3.6, rush: 4.05, gone: 4.8, end: 4.85 },
  sfxVolume: 0.6,   // 0 = silent, 1 = loudest
};
