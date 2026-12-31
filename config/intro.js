// config/intro.js - everything you may want to change about the opening animation.
export const INTRO = {
  lines: ['PRESENTING', 'HYPERDRIVE', 'NOW ONLINE'],   // small, big, small
  green: 0x39ff14,                                     // outline of the robot's main shape (wheels, chassis, bumpers)
  inner: 0x1c9c0c,                                     // darker green for everything inside it (arm, claw, electronics)
  background: '#000000',                               // the screen the title appears on (always black)
  ink: '#39ff14',                                      // colour of the title
  ghosts: ['#b6ffa8', '#14720a'],                      // light and dark green slices when the title glitches
  rise: 1.0,                                           // seconds the title takes to rise out of the dark
  sfxVolume: 0.6,                                      // 0 = silent, 1 = loudest
  riserPeak: 2.1,                                      // where sfx/riser.mp3 is loudest (seconds)
  // The second at which each part STARTS
  //   draw: lines appear   solid: becomes the real robot   drive: sets off   gone: past the camera
  //   page: the title appears   leave: the title glitches away
  full: { draw: 0, solid: 1.5, drive: 1.9, gone: 6.5, page: 6.6, leave: 8.6, end: 9.65 },
  // Short intro: the same drive but faster, no drawing and no title
  short: { drive: 0.1, gone: 3.4, end: 3.45 },
};
