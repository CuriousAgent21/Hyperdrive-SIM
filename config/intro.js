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
  softClick: 0.35,                                     // how loud the click is for each part (the last one is always 1)
  riserPeak: 2.1,                                      // where sfx/riser.mp3 is loudest (seconds)
  // The second at which each part STARTS
  //   drive: sets off (the assembly before it lasts 2.6 s, see introBuild.js)   gone: past the camera
  //   page: the title appears   leave: the title glitches away
  full: { drive: 2.75, gone: 7.35, page: 7.45, leave: 9.45, end: 10.5 },
  // Short intro: the same drive but faster, no assembly and no title
  short: { drive: 0.1, gone: 3.4, end: 3.45 },
};
