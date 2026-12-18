// config/models.js
// Where your real 3D models (GLB) go (files in the public/ folder are served from the site root).
// The robot GLB was made from NRL-2026 Robot.STEP: front = +Z, origin = wheel centre on the floor,
// four nodes named wheel_<left|right>_<front|rear> that spin about X. file: null means "use the placeholder".
// Remember: CAD exports are often in millimetres (scale 0.001) and Z-up
// (rotate -90 degrees around X). rotation is in radians.

export const MODELS = {
  // arena.glb was made from Field_Assembly_Final.stl: metres, floor top at y = 0, field centre at the origin. Looks only.
  // The two Space Stations were cut out of it: the game draws and moves them itself (they tilt).
  arena:        { file: 'models/arena.json', scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0] },
  robot:        { file: 'models/robot.json', scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0],
                  // The white 3-4 mm laser-cut plates in your CAD are shown as clear acrylic.
                  // opacity: 1 = solid, 0 = invisible. color is the tint of the acrylic.
                  acrylic: { color: 0xcfe8ff, opacity: 0.3 } },
};
