// config/looks.js - how the arena LOOKS. Nothing here changes physics, rules or scoring.
// 'neon' = dark floor with glowing lines. 'real' = pale floor like the real arena.

export const NEON = {
  background: 0x02060a,
  floor: [0.014, 0.022, 0.028],      // floor colour (red, green, blue: each 0 to 1)
  zoneDim: [0.55, 0.45, 0.6],        // makes the red / blue floor zones a bit darker
  grid: 0x39ff14, gridOpacity: 0.28, // glowing tile lines
  side: 0x39ff14,                    // the two side walls
  red: 0xff2a3d, blue: 0x2f7bff,     // each Squad's end wall
  underglow: { red: 0xff1f35, blue: 0x1f6dff, opacity: 0.6, size: 0.85 },   // size in metres
  ringGlow: { red: 0xff1f35, blue: 0x1f6dff, gold: 0xffb300, strength: 0.75 },
  lights: { hemisphere: 1.25, sun: 1.9, squad: 3.0 },
  starSize: 0.07,
};
