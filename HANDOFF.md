# HANDOFF: HYPERDRIVE Simulator -> Claude Code

Read this file first, then `README.md`. This is the single place that says who the user is, how to work with them, what is done, what is broken and what to do next.

## 1. The person and the project

- **User:** Reyansh Arora, a school student. Works on a Mac, and often on a phone or iPad.
- **Project:** a browser simulator of the NRL 2026 "HYPERDRIVE" robotics game (2v2, Red vs Blue Squad, 2:30 matches). It is for a "Mad About Tech" school project, shown at a fair next to his real robot. Each visitor gets about 3 minutes.
- **Stack:** three.js 0.187 (drawing), Rapier 0.21 compat (physics, runs as WebAssembly), Vite 8, plain JavaScript (ES modules), Node 22. No framework.
- **Deploy:** GitHub repo -> Netlify (build `npm run build`, publish `dist`; see `netlify.toml`).

## 2. How to work with him (strict rules)

1. **Never regenerate whole files.** For every change give: (1) the file to open, (2) the exact OLD lines to find, (3) the exact NEW lines, (4) why it works, in simple words. A full file only if it is new or he asks. Because Claude Code edits the repo directly, still show the change in this format in your reply so he can learn from it.
2. **Explain step by step** so he could build a website without AI.
3. **Talk first, then change** for visual or design changes. He wants to confirm before big looks changes.
4. **Say how to test** after every change (what to click, what he should see).
5. **Never fake realism.** Do not guess point values, positions or sizes.
6. **Do not copy other simulators' code.**
7. **Where numbers live (do not hard-code them elsewhere):**
   - Physics values: `config/physics.js`. When you change one, disclose: old value, new value, why. Placeholders are marked PLACEHOLDER until measured on the real robot.
   - Rules, points, fouls: `config/rules.js`
   - Keys: `config/controls.js`
   - Models: `config/models.js`
   - Field sizes and positions: `config/field.js`
   - Bots and difficulty: `config/bots.js`
   - Camera: `config/camera.js`
8. **Time zone:** India (IST). He often messages in the morning and evening.

## 3. Run, test, build

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # outputs dist/
npm run preview      # serves dist/ at http://127.0.0.1:4173
npm run check        # 7 test suites, 107 checks, no browser, about 1 minute
```

- `npm run check` was last run before the most recent arena repaint, the pole colours, the vertical Star Map, the model change to `.json` and the `vite.config.js` base change. **Run it first** and fix anything that broke.
- Browser smoke tests use Playwright headless (Chromium with `--use-gl=swiftshader`). Always call `waitForFunction(fn, null, {timeout})`.
- `?tune` on the URL opens a lil-gui panel (`src/ui/tuner.js`) with a slider for every number in `config/physics.js` and `config/bots.js`, plus "Copy values" and "Reset all". Some values only apply to newly created objects, so copy them into the config and refresh.

## 4. Deploying (GitHub -> Netlify)

- `netlify.toml` sets the build command, the publish folder and cache headers.
- `vite.config.js` uses `base: './'` and `config/models.js` uses relative paths (`models/arena.json`), so the site works from any URL.
- **Models are `.json`, not `.glb`.** This was done because the earlier artifact host refused `.glb`. Netlify serves `.glb` fine. If he wants smaller downloads, switch `config/models.js` back to `models/arena.glb` and `models/robot.glb` (about 8 MB and 9 MB, against 11 MB and 12 MB for the `.json`). The `.json` files are glTF with the binary base64-embedded; `scripts/glbToJson.mjs` makes them.
- **After changing a `.glb`** (for example after `scripts/paintArena.mjs`), re-run `node scripts/glbToJson.mjs` before committing.
- Never commit `dist/` or `node_modules/` (see `.gitignore`).
- The largest files are about 12 MB, under GitHub's 100 MB limit, so no Git LFS is needed.

## 5. Architecture (short map)

- `src/main.js`: boot, loading screen, scene, lights, starfield, creates `Match`, main loop, `?tune` hook.
- `src/game/match.js`: one match: players, bots, Human Players, timer, scoring, STARBURST, fouls.
- `src/game/robot.js`: robot in two physics modes: Arcade (goes where the wheels say) and Realistic (4 ray-cast wheel springs). Solid arm and claw, Cargo Bay tray.
- `src/game/elements.js`: poles, rings (CORE), Vaults, Payloads, Space Stations (`SpaceStation`, `glowFrame`, `setStarburstGlow`).
- `src/game/claw.js`: grabbing. `#ringInReach()`: Vault column takes the BOTTOM Golden CORE (dispenser); everywhere else only the TOP ring.
- `src/game/bot.js`, `planner.js`: rule-based bots; `BOT_LEVELS` easy/medium/hard in `config/bots.js` (`payloadFirst`, `doubleBalance` flags).
- `src/game/fieldBuild.js`: zones, tape lines, corner shapes. `starfield.js`: space background.
- `src/game/fouls.js`, `scoring.js`: automatic fouls and points.
- `src/ui/menus.js`, `hud.js`, `tuner.js`; `index.html` holds the CSS and DOM for the HUD and loading screen.
- `FixedClock` gives fixed-timestep physics.
- `public/models/arena.*` is ONE merged mesh (about 211k vertices, vertex colours in COLOR_0). `scripts/paintArena.mjs` patches those colour bytes in the `.glb` in place.
- `tests/*.check.mjs`: the 7 suites.

## 6. Confirmed rules and decisions (do not undo)

- Drop Zone CORE count toward STARBURST (threshold 10). A scored Payload lowers it to 4.
- Space Station Balance is per robot, and one robot alone can Balance.
- Star Map: one pattern per match. Star Pole scoring: squad CORE 5, Golden 7 each, plus a 10 Star Bonus.
- Drop Zone is a right triangle in the corner (25 in legs).
- All manual fouls are on except G4.6 (pushing an opponent CORE), turned off with `off: true` in `config/rules.js`.
- House rules: an early STARBURST press is a Major foul; a robot part breaking off is Major; breaking field elements is Major. The last two need the Stage 9 damage system, which is not built.
- Golden CORE: the Vault is a dispenser; take the bottom ring and the rest slide down.
- Strategy used for the Hard bot: one teammate scores the Payload, the other scores CORE; quick STARBURST; Star Poles; double Payload; double Star Pole; double Balance in the last 30 s.

## 7. Current state

**Done:** Vault is a box (`#addVault`, `Elements.vaultRank`; only the bottom 2 Golden CORE are takeable, the rest drop), bots try a double Payload and dock from the nearer end, better stuck detection (`Bot.update`), STARBURST-ready pop-up (`#sbready`, `Menus.updateBar`), End game button + Cmd/Ctrl+Delete (`Match.endNow`, `src/main.js`), thin edge walls on both long edges of each Space Station (`edgeWallHeight` 0.07 m, `edgeWallThickness` 0.005 m PLACEHOLDER; stations moved from x 60.4 to 58.8 in so a ~1 cm gap is left next to the arena wall, where the Apex Pole is reached over the wall; ask him to measure the real ones), automatic Human Player and Payload for your own Squad, bots give way to you, extra clearance around ringed poles, truer G4.5 foul, easier Space Station balance (`balancedDeg` 3, `tiltPerKgM` 10, idle robots hold), touch controls, split-screen tutorial (Home page: "Tutorial: 1 player" / "2 players"; `src/ui/tutorial.js`), bots keep away from both Space Stations until LEVEL UP (`BOT.stationKeepOut` in `config/bots.js`, planner + steering), Arcade and Realistic physics, arm and claw, Cargo Bay, bots with 3 difficulty levels, automatic fouls and scoring, split screen for 2 players, Golden CORE dispenser, loading screen, light arena with solid zones, team-coloured poles, tape lines through the High Poles, glass Space Stations with glowing red/blue outlines (green when balanced), STARBURST wall glow, vertical Star Map in the scoreboard, Keys button, starry background, lil-gui tuner.

**Stages 5 and later are paused** (Blockly assembly, autonomous, shop and so on). Stage 9 is the damage system.

## 8. To do, in order

(The tutorial in item 4 and the bot keep-out are finished. Fair mode, a shorter match, is still not built.)

1. **Get the site live on Netlify and confirm it loads on his phone.** An earlier test inside the Claude artifact page failed (cause unknown; the same build runs fine locally, so the artifact host's security rules blocking Rapier's WebAssembly are the main suspect). Netlify should not have this problem. If anything fails on Netlify, check the browser console for WebAssembly errors first.
2. **Run `npm run check`** and fix any failures from the recent arena, pole, Star Map and model changes.
3. **Touchscreen controls: DONE** (`src/ui/touch.js`, `Input.press/release` in `src/game/input.js`). Stick + ARM/CLAW/CARGO/CORE/PAYLOAD/STARBURST/SPEED/CAM buttons, Player 1 only, shown on touch devices or with `?touch` in the address, hidden in the tutorial. Tested only with a headless browser, NOT on a real phone: ask him how it feels (button sizes and places are guesses).
4. **Tutorial: DONE, polish only.** Built to this spec (kept for reference; ask him for changes):
   - Left half explains Player 1, right half explains Player 2.
   - Zoomed-in view of the robot.
   - Shows what each button does, and makes each player press each button before it moves on.
   - Then shows what to do in a match.
   - Must work for 1 or 2 players. He may also want a shorter "fair mode" match.
5. **Looks fixes he has not seen yet:**
   - Stars in the background are faint; he asked for a clear starry night.
   - The floor reads grey; the real arena (his photo) is near-white. Adjust the values in `scripts/paintArena.mjs`, re-run it, then `glbToJson.mjs`.
6. **Ring physics:** rings may still skate too far when touched. Current `core` values in `config/physics.js` are friction 0.6, linearDamping 4.0, angularDamping 4.0, all PLACEHOLDER. Raising friction to 0.9 and damping to 6.0 made stacked rings jam (test failure), so change in small steps and re-run `tests/rings.check.mjs`.
7. **Real-robot numbers** (he will measure at school and send): weight, time to cross 1 m, arm full-sweep time (arm range 90 degrees, so speed = 90 / time), claw close time (claw swing 77 degrees, so speed = 77 / time). Put them in `config/physics.js` and disclose each change.
8. **Update `README.md`**: still missing the glass-station outline, light floor and black walls, tape lines, team-coloured poles, vertical Star Map, starry night, `tuner.js`, `glbToJson.mjs`, touch controls and Netlify deployment.
9. **After that: "extra realistic physics"** (his next focus).

## 9. Open questions for the user (ask, do not guess)

- **Tape lines:** are they right? I assumed the line runs through each Squad's 3 High Poles, from the photo.
- **Space Station look:** keep glowing glass, or clear acrylic with red posts like the real one? He did not answer.
- **Star Map:** keep it as a HUD widget, or make it a physical sign on the field?
- **Fair mode:** does he want a shorter match for fair visitors?

## 10. Gotchas

- Rapier is `@dimforge/rapier3d-compat`: its WebAssembly is embedded and started at runtime, so any host with a strict Content-Security-Policy may block it. Netlify by default does not.
- `arena.glb` is one merged mesh, so you cannot recolour parts by name. Colour by vertex position (see `paintArena.mjs`).
- The Space Stations were cut out of `arena.glb`; the code draws and tilts them. Their colliders are unchanged and the glass is looks only.
- Many laptop keyboards read only 3-4 keys at once, which matters for two people on one keyboard.
- Bot difficulty is saved in `localStorage` (`loadOptions` in `src/ui/menus.js`).
- `Edit` tools fail on mismatched text easily in `src/main.js`; edit in small chunks using the exact current text.

## Keys / Settings (latest)
- `config/controls.js` has KEYS (1P) and KEYS_2P; `src/game/keymap.js` load/save take a set ('one'/'two', separate localStorage keys). main.js picks the set from the number of human players. `src/ui/settings.js` = Settings panel (`settingsAccess(playing, testMode)` hides it during normal matches). Options now include `testMode` ('on'/'off').
