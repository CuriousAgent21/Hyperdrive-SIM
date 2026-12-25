// config/easy.js
// EASY MODE (for beginners; on the first time you play). Every number here replaces the value in config/physics.js
// while Easy mode is on. All are PLACEHOLDER: try them in Test mode and tell me which to keep.
export const EASY = {
  physics: {
    'drive.maxWheelSpeed': 0.9,       // m/s at 100 % (normal 1.2): slower, easier to steer
    'drive.startSpeedPercent': 50,    // start at half speed
    'claw.grabRadius': 0.075,         // m (normal 0.055): the ring can be further from the fingers
    'claw.grabHeightTol': 0.06,       // m (normal 0.04)
    'core.placeAssist': 0.045,        // m (normal 0.012): let go within 4.5 cm of a pole and the ring is moved onto it
  },
  // Keys shown in the Keys panel at first (the others are one tap away: "Show all keys")
  essentialKeys: ['forward', 'back', 'turnLeft', 'turnRight', 'armUp', 'armDown', 'clawToggle'],
};
