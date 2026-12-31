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
  phoneSize: 540,                                      // a screen whose shorter side is under this (in pixels) counts as a phone
  // The second at which each part STARTS
  //   pace: how slow the assembly is. It is finished after 1.46 x pace seconds (none = no assembly)
  //   drive: sets off   gone: past the camera   page: the title appears   leave: the title glitches away
  laptop: {
    full: { pace: 1.8, drive: 2.75, gone: 7.35, page: 7.45, leave: 9.45, end: 10.5 },
    short: { drive: 0.1, gone: 3.4, end: 3.45 },       // the same drive but faster, no assembly and no title
  },
  phone: {                                             // no driving around: straight at the screen
    full: { pace: 2.3, drive: 3.45, gone: 5.25, page: 5.35, leave: 7.35, end: 8.4 },
    short: { pace: 1.1, drive: 1.65, gone: 2.95, end: 3.0 },
  },
};
