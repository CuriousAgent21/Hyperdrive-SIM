// config/camera.js
// Camera settings (a small extra settings file for cameras).

export const CAMERA = {
  playerSquad: 'red',          // which Squad you drive for
  driver: {
    eyeHeight: 1.6,            // metres, from your plan
    distanceBehindWall: 0.45,  // my choice for now: how far behind the wall you stand
    fov: 60,
    lookAt: [0, 0, 0],         // field centre
  },
  firstPerson: {              // the normal view: from your own robot, looking where it drives
    back: 0.10,               // m behind the middle of the robot
    height: 0.34,             // m above the middle of the robot
    lookAhead: 0.55,          // m in front of the robot it looks at
    lookHeight: -0.05,        // m above (+) or below (-) the middle of the robot it looks at
    fov: 72,
  },
  field: {                    // high view of the whole field (good for 2 players)
    position: [0, 3.9, -3.1],
    fov: 52,
  },
  chase: {                    // camera behind your robot (split screen uses one per player)
    behind: 0.95,              // m behind the robot
    height: 0.8,               // m above it
    lookAhead: 0.45,           // m in front of the robot it looks at
    fov: 62,
    smoothing: 6,              // how quickly it catches up (bigger = stiffer)
  },
  tutorial: {                 // closer chase camera used by the tutorial, so you can see the robot's arm and claw
    behind: 0.7, height: 0.62, lookAhead: 0.2, fov: 58, smoothing: 6,
  },
  orbit: {
    position: [0, 4.2, -4.6],
    target: [0, 0, 0],
    fov: 50,
  },
};
