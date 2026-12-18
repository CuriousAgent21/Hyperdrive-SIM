// config/physics.js
// ALL physics numbers live in this one file.
// Units: metres, kilograms, seconds, radians.
// PLACEHOLDER = not measured on the real robot yet.

export const PHYSICS = {
  world: {
    stepRateHz: 120,        // Arcade mode rate (Realistic mode uses realistic.stepRateHz)
    maxStepsPerFrame: 8,    // safety so a lagging tab cannot freeze the game
    gravity: 9.81,          // real value
  },

  robot: {
    // Size, track width and wheel radius come from your robot CAD (NRL-2026 Robot.STEP, bounding box
    // including the claw and bumper frame). Mass is still a PLACEHOLDER.
    length: 0.300,          // m, chassis only (the claw is NOT part of the collision box, so rings can reach it)
    width: 0.412,           // m, from CAD (was 0.45 placeholder)
    height: 0.128,          // m, chassis height (arm and claw are not collision shapes yet)
    mass: 6.0,              // PLACEHOLDER kg (manual maximum is 8 kg)
    trackWidth: 0.306,      // m, left to right tyre centres, from CAD (was 0.38 placeholder)
    wheelRadius: 0.055,     // m, 110 mm tyres, from CAD (was 0.05 placeholder)
    // The middle of the wheels is NOT the middle of the body: the claw sticks out the front.
    // The robot turns about the wheel centre; this is how far the body's middle sits in FRONT of it.
    bodyCenterOffsetZ: 0,   // m, the chassis is centred on the wheels, so no offset (was 0.028 when the claw was included)
    wheelbase: 0.145,       // m, front to rear wheel centres, from CAD
    // The chassis collision shape (base plate, centre tower, wheel sides) is measured from your CAD: see src/game/robot.js.
  },

  // Arm: a 4-bar (parallelogram) linkage from your CAD, so the claw stays level as the arm moves.
  // Angle = how far the link from the shoulder to the claw end points above horizontal.
  arm: {
    linkEndUp: 0.115,       // m, from CAD: shoulder pivot to claw-end pivot, upwards (in the CAD pose)
    linkEndForward: 0.0895, // m, from CAD: the same, forwards
    startDeg: 52,           // degrees, the pose in your CAD (robot fits the 10 in start limit)
    minDeg: -15,            // PLACEHOLDER lowest angle (claw near the floor)
    maxDeg: 75,             // PLACEHOLDER highest angle
    speedDegPerSec: 180,    // PLACEHOLDER (was 90, before that 60): faster so the arm keeps up with driving
  },

  // Claw: two fingers on meshing gears, so they open and close together (mirror image).
  claw: {
    // E toggles between two fixed positions: OPEN (easy to grab) and CLOSED (push position, stops on a ring).
    // From your CAD, the gear teeth only touch for about -75 to -25 degrees, so OPEN sits inside that range.
    openDeg: -45,           // was 0 (the CAD pose): wider so a ring drops in easily, gears still meshed
    closeDeg: 32,           // PLACEHOLDER: fingertips nearly touch (real limit depends on the CORE they hold)
    startDeg: -45,          // was 0: starts at the open position
    speedDegPerSec: 300,    // PLACEHOLDER (was 135): open/close in about 0.25 s
    // Grabbing a ring (simplified: no finger friction). Your CAD shows the finger tips are 95 mm apart at 0 degrees,
    // exactly one CORE wide, so the fingers touch a ring at about 0 degrees.
    grabDeg: -1,            // closing past this grabs a ring that is between the fingers (was 14: fingers went through the ring)
    holdDeg: 1,             // the fingers stop here on a ring (was 18)
    releaseDeg: -4,         // opening below this lets the ring go (was 10)
    grabRadius: 0.055,      // m (was 0.04): how close the ring centre must be to the point between the fingers; more forgiving now
    grabHeightTol: 0.04,    // m (was 0.03): how close in height the ring must be
    // The point between the fingers where a gripped ring sits, in your CAD frame (m). Moves with the arm.
    grabPointCad: [0.2055, 0.1733, -0.325],
  },

  // CORE rings: real rings with a 55 mm hole (12 small blocks in a circle), so they thread onto poles by physics.
  core: {
    friction: 0.6,          // PLACEHOLDER PLA on foam / PLA on PLA (was 0.5, before that 0.6): a bumped ring should
                            // stop in a few cm, not skate across the tile. Not pushed much higher than this:
                            // too much ring-on-ring friction makes a stack of rings jam instead of settling flush.
    linearDamping: 4.0,     // PLACEHOLDER how fast a pushed ring slows down (was 3.0, before that 1.5)
    angularDamping: 4.0,    // PLACEHOLDER (was 3.0, before that 2.0)
    segments: 12,           // blocks that make up the ring's collision shape
    placeAssist: 0.012,     // m, PLACEHOLDER arcade help: when you let go within this distance of a pole's
                            // centre line the ring is nudged onto the line (0 = no help). Was snapRadius 0.04 (a snap).
    baseHeight: 0.006,      // m, thin foot of a pole; the first ring sits on it
    poleFriction: 0.1,      // PLACEHOLDER ring sliding on a smooth pole (rings must slide down, not jam)
    launchSpeed: 1.5,       // m/s, a ring moving faster than this counts as LAUNCHED (G4.15) - my rule
  },

  drive: {
    maxWheelSpeed: 1.2,     // PLACEHOLDER m/s for each side at 100 % speed
    speedSteps: [25, 50, 75, 100],  // % you can pick with the Left / Right arrow keys
    startSpeedPercent: 50,  // the match starts at this speed
    // Arcade mode: wheels speed up and slow down smoothly instead of instantly (new, was instant).
    accel: 3.0,             // PLACEHOLDER m/s per second speeding up
    brake: 8.0,             // PLACEHOLDER m/s per second slowing down / reversing (was 5.0: stops sooner, less sliding)
  },

  // Stage 2 "Realistic" mode: the robot is a free body on 4 wheels (ray-cast suspension), with motor force,
  // tyre grip and sideways scrub, so it can be pushed, slide, tip on the Space Station and climb ramps.
  realistic: {
    stepRateHz: 240,        // more steps per second for the wheel model
    wheelFriction: 1.4,     // PLACEHOLDER tyre grip on foam, forward (was 1.0: you asked for more grip)
    sideFriction: 1.3,      // PLACEHOLDER sideways grip (was 0.9; lower = turns more easily, slides more)
    motorForce: 30,         // PLACEHOLDER N per side at stall (both motors on that side)
    suspensionStiffness: 6000, // N/m per wheel, PLACEHOLDER (real robot has no springs: this is just stiff)
    suspensionDamping: 250,    // N s/m per wheel
    restLength: 0.012,      // m of travel
    chassisClearance: 0.028,// m from the floor to the bottom of the chassis COLLISION box (CAD: 10 mm). Raised so
                            // the robot can cross the Space Station top edge; still lower than a CORE (30 mm).
  },

  // Cargo Bay (my design, it is not in your robot CAD): a tray on top at the back that tips backwards.
  cargo: {
    trayLength: 0.095,      // m (a Payload is 3 in = 76 mm)
    trayWidth: 0.095,       // m
    wallHeight: 0.03,       // m
    speedDegPerSec: 160,    // PLACEHOLDER how fast the tray tips
    releaseDeg: 40,         // the Payload slides out at this angle
    maxDeg: 75,             // tray tips this far, then comes back
    slideSpeed: 0.5,        // m/s the Payload leaves the tray with
  },

  // Solid arm and claw: boxes that follow your model's arm links, gripper block and finger prongs, so they hit
  // poles, walls and rings (sizes measured from robot.glb, listed in src/game/robot.js).
  armCollider: {
    enabled: true,
  },

  contact: {
    robotFriction: 0.0,     // Stage 1: ideal driving, no slipping, slides along walls
    restitution: 0.0,       // no bouncing
  },
};
