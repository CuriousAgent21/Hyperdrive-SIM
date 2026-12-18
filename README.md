# HYPERDRIVE Simulator (NRL 2026)

A browser game of the NRL 2026 HYPERDRIVE match: 2v2, Red vs Blue Squad, 2:30 matches.
Built with three.js (drawing) + Rapier (physics) + Vite.

## Run it (Mac)

1. Open Terminal in this folder.
2. First time only: `npm install`
3. `npm run dev`, then open the address it prints (usually http://localhost:5173).

## Home page

**Who plays**
- *You + a bot vs 2 bots*: you drive Red robot 1; a bot drives your teammate; two bots play Blue. You are also the Red Human Player.
- *2 players: Red vs Blue*: Player 1 drives Red, Player 2 drives Blue. Each has a bot teammate.
- *2 players: same Squad*: both players drive Red robots against two Blue bots.
- *Practice alone*: just you.
- *Watch 4 bots*.

**Physics**
- *Arcade (Stage 1)*: the robot goes exactly where the wheels say. It never slips or tips.
- *Realistic (Stage 2)*: four wheels with springs, motor force and tyre grip. Robots push each other, slide, and tip with the Space Station.

**Bot difficulty** (`config/bots.js`, `BOT_LEVELS`)
- *Easy*: bots wander and grab a ring now and then, no Payload or Space Station play. Slowest driving.
- *Medium*: bots run CORE and Payload scoring like Hard, but don't chase the end-game Balance.
- *Hard*: the real-match plan your team used - one robot on the Payload while the other scores CORE, early STARBURST, Star Poles, then a double Balance in the last 30 s. Fastest driving.

## Keys (change them on the Button Mapping page)

| Action | Player 1 | Player 2 |
|---|---|---|
| Drive / turn | W A S D | I J K L |
| Arm up / down (hold) | Arrow Up / Down | U / O |
| Claw open / close (tap) | E | H |
| Speed 25 / 50 / 75 / 100 % | Arrow Left / Right | [ / ] |
| Cargo Bay: load / tip out the Payload | G | M |
| Human Player: a CORE into the Source Zone | R | Y |
| Human Player: the Payload | F | B |
| STARBURST button | Space | N |
| Switch camera | C | |

Tab hides the info panel. "Menu" pauses the match.

**Cameras (C):** one player: driver station, then behind your robot, then the whole field, then a free orbit (mouse). Two players: the game starts in **split screen**, with the left half following Player 1 and the right half following Player 2. Press C for the whole field or the orbit view.

**Bots** have a glowing outline in their Squad colour (red or blue). Robots driven by people have none.

**Playing two people on one keyboard:** many laptop keyboards can only read about 3-4 keys at once. If one robot stops answering while the other player is holding keys, move Player 2's keys further away on the Button Mapping page, or plug in a second USB keyboard.

## How to play

- **Pick up a ring.** Hold Arrow Down to lower the arm, drive so the ring is between the open fingers, then tap E.
- **Score on a pole.** Raise the arm to about 45-50 degrees, drive until the ring is over the pole, tap E, then back away. The ring slides down the pole by real physics because it has a real hole. If you let go a bit off-centre, it lands on top of the pole and does not count.
- **Payload.** Press F (Human Player). If your robot is in your Source Zone, the Payload goes straight into its Cargo Bay, the tray on the back of the robot. Otherwise it is put on the Source Zone floor; back into it and press G to load. Inside your Drop Zone, press G: the tray tips backwards and the Payload slides out by physics, landing about 30 cm behind the robot's middle, so reverse into the corner first. If it touches the floor anywhere else, it goes back to the Human Player.
- **Golden CORE.** After STARBURST, lower the arm to about pick height and take the Golden CORE off the *bottom* of the Vault stack - it's a dispenser, so the rest of the stack slides down to fill the gap, same as the real Vault. On any other stack (a pole), only the top ring can be taken. Before STARBURST the Vault is locked, and the game tells you so if you try.
- **STARBURST.** It turns on by itself at 10 scored CORE. With a Payload scored, you can press Space at 4 CORE. Pressing it too early is a Major foul (your house rule). STARBURST opens your Vault: its 6 Golden CORE stand as a stack you can take from.
- **Star Map.** Shown at the top, bottom to top. A Star Pole built in exactly that order = Star Bonus (7 + 5 + 7 + 10 = 29).
- **LEVEL UP (last 30 s).** Drive up a ramp onto your own Space Station: Engage 3, Dock 8, Balance 15, per robot. The platform tips toward the heavier end; stand near the middle (or put two robots at both ends) to Balance.

## Fouls (all automatic)

Each foul gives points to the other Squad: Minor 3, Major 15. The exact rule the game uses for each one is in `src/game/fouls.js` (FOUL_RULES), and `config/rules.js` lists every foul with how it is handled:
- **auto**: G4.2, G4.3, G4.5, G4.8 (ramming faster than 0.9 m/s), G4.9, G4.10, G4.12, G4.15, G4.17, G4.18, G4.19, R1.9, H1.
- **switched off (your choice)**: G4.6, pushing an opponent CORE. To turn it back on, delete `off: true` from its line in `config/rules.js`.
- **prevented** (cannot happen in the game): G3.6, G5.3, G4.11, G4.16, R1.7.
- **not checked**: G4.1, G4.4 and G4.13 need a referee's judgement of intent or safety. G4.7, G4.14, G2.6, H2 and H3 need the Stage 9 damage system.

## What is real and what is simplified (honest list)

- **Grabbing.** When the fingers close on a ring between them, the ring is held firmly; finger friction is not simulated. Letting go is real physics. A small "place assist" (1.2 cm, `PHYSICS.core.placeAssist`) nudges a ring onto a pole if you let go very close to its centre. Set it to 0 for none.
- **Pole caps.** The rounded cap on top of each pole is only a picture. The collision shape is the 1 in shaft.
- **Space Station tilting.** The tip angle is worked out from where the robots' weight is. It is not a full see-saw simulation, and the maximum tip (6 degrees) and how fast it tips are PLACEHOLDERs.
- **Ramps.** The ramps are about 33 degrees (measured from your arena STL). To let the robot get over the top edge, its collision shape has round skid bars front and back. In Realistic mode the chassis collision shape starts 28 mm above the floor (your CAD says about 21 mm); that is still lower than a CORE (30 mm).
- **Apex Poles.** These are modelled as straight poles at the wall end of the station. The real ones lean about 12 degrees.
- **Human Player.** The Human Player puts CORE on 6 spots in the Source Zone, kept away from the very corner.
- **Bots** (Stage 3) are rule-based, not clever. They plan routes around poles, Vaults, Space Stations and the other Squad's rings and poles. They fetch rings and put them on poles (Star Map order on Star Poles, otherwise a High Pole, otherwise the Drop Zone). In bot-only Squads they take their Payload to the Drop Zone, their Human Player presses STARBURST as soon as it is allowed, and they then build the Star Map with Golden CORE. In LEVEL UP they drive onto the Space Station and shuffle until it Balances. A bot on your team does not fetch its Payload by itself: you are its Human Player, so press F while it is in your Source Zone. In a test of three matches the bots scored 7-12 CORE per Squad (before this version: 4-8).
- **Cargo Bay.** It is my design, because it is not in your robot CAD: a 95 mm tray on top at the back.
- **Vault Zone.** Its size is not in the manual; I used a 14 in circle (PLACEHOLDER).
- **Payload.** 3 in cube, 200 g (PLACEHOLDER: your team builds it).
- **Robot numbers** (mass, motor force, grip, servo speeds) are PLACEHOLDERs until measured on your real robot.

## Physics values changed in this version (`config/physics.js`)

| Value | Old | New | Why |
|---|---|---|---|
| arm.speedDegPerSec | 60 | 180 | you asked for faster servos, to keep up with driving |
| claw.speedDegPerSec | 90 | 300 | same |
| claw.grabRadius / grabHeightTol | 0.04 / 0.03 m | 0.055 / 0.04 m | easier to grab |
| claw.grabDeg / holdDeg / releaseDeg | 14 / 18 / 10 | -1 / 1 / -4 | your CAD shows the fingers touch a 95 mm CORE at 0 degrees; the fingers are now solid |
| core.friction | 0.6 | 0.6 (via 0.5) | PLA on foam; pushed back up a bit after it was lowered too far once, which made stacked rings jam instead of settling flush |
| core.linearDamping | 1.5 | 4.0 (via 3.0) | pushed rings slid too far - still true after the first bump, so raised again |
| core.angularDamping | 2.0 | 4.0 (via 3.0) | same |
| core.snapRadius 0.04 | snap onto pole | placeAssist 0.012 | rings now thread on by physics |
| new: core.poleFriction | - | 0.1 | rings must slide down poles, not jam |
| new: drive.accel / brake | instant | 3.0 / 5.0 m/s per s | smooth speed-up, easier to control |
| new: realistic.* | - | see file | Stage 2 wheel model |
| realistic.wheelFriction | 1.0 | 1.4 | you asked for more tyre grip |
| realistic.sideFriction | 0.9 | 1.3 | same (turning at full power is a bit slower now, like a real skid-steer robot) |
| drive.brake (Arcade) | 5.0 | 8.0 m/s per s | stops sooner, less sliding |
| new: cargo.* | - | see file | Cargo Bay tray |
| bots.speedPercent (config/bots.js) | 60 | 75 (now set by difficulty: 45/65/85) | smarter bots, then difficulty levels |

## Testing

`npm run check` runs 7 sets of checks with no browser (driving, arm, controls, rings and claw, rules and fouls, Realistic physics, and full bot matches). It takes about a minute.

## Files

- `config/` - all numbers: `physics.js`, `rules.js`, `controls.js`, `field.js`, `models.js`, `camera.js`, `bots.js`
- `src/game/match.js` - one match: players, bots, Human Players, timer, scoring, STARBURST, fouls
- `src/game/robot.js` - the robot (both physics modes, solid arm and claw, Cargo Bay)
- `src/game/elements.js` - poles, rings, Vaults, Payloads, Space Stations
- `src/game/scoring.js`, `fouls.js`, `bot.js`, `planner.js`, `claw.js`, `geometry.js`
- `src/game/starfield.js` - the space-themed background and stars (looks only)
- `public/models/robot.glb` (from NRL-2026 Robot.STEP), `public/models/arena.glb` (from Field_Assembly_Final.stl, with the Space Stations cut out because the game draws and tilts them itself)
- `scripts/paintArena.mjs` - the one-off tool that painted `arena.glb`'s vertex colours (see "Looks" below); re-run it if you replace the arena model file

## Looks (new this version)

- **Keys button.** The info panel is gone. A small Keys button on the left (or Tab) shows and hides the controls list.
- **Space Station.** Fully see-through: only glowing edge lines are drawn (red on the red station, blue on the blue one, with rungs along the ramps and a gentle pulse). While a robot is on it and it is level, the lines turn green. Looks only: the ramps are still solid to drive on.
- **STARBURST glow.** When a Squad's STARBURST turns on, a glowing line in its colour runs along the top of the long wall on its side (my reading of "their edge"; change `setStarburstGlow` in `src/game/elements.js` if you meant other walls).
- **Brighter.** Lighter floor (re-run `scripts/paintArena.mjs` to repaint), stronger zone tints, brighter lights, a bluer-purple space background.


- **Loading screen.** A space-themed screen (stars, a glowing wireframe cube, a progress bar and a status line) shows while the arena model, robot model and physics world load, so the page doesn't sit blank. It's a generic animation, not a picture of your real robot.
- **Arena colours.** `Field_Assembly_Final.stl` has no colour in it, so `arena.glb` was flat grey. `scripts/paintArena.mjs` paints it by a simple rule: the floor is a dark tile colour (with a slight per-tile variation so it doesn't look like one slab, and a soft red/blue tint inside each Squad's Drop Zone and Source Zone), walls are a tan/wood colour, and poles and the tall corner posts are a brushed-metal colour (found by matching their measured x/z position from `config/field.js`, not by any colour that was really there). **This is a guess at a good-looking arena, not real colour data** - tell me if you want it different and I'll change the rules and re-run the script.
- **Background and lighting.** The sky is now a dark navy-to-black gradient with a field of small stars around the arena (`src/game/starfield.js`), instead of one flat grey colour. Two soft point lights in each Squad's colour sit over its side of the field, like stage lighting, on top of the existing sun and sky light.
