// config/controls.js
// Default keyboard keys. These are "event.code" names (KeyW = the W key, ArrowUp = the up arrow).
// You can change them in the game: Home page -> Button Mapping. Your choices are saved in the browser.
// Player 2 keys (names starting p2_) are only used in a 2-player match.

export const KEYS = {
  // Player 1
  forward:      'KeyW',
  back:         'KeyS',
  turnLeft:     'KeyA',
  turnRight:    'KeyD',
  armUp:        'ArrowUp',
  armDown:      'ArrowDown',
  clawToggle:   'KeyE',        // one key: open <-> close
  starburst:    'Space',       // your Human Player presses the STARBURST button
  speedDown:    'ArrowLeft',   // 100 -> 75 -> 50 -> 25 %
  speedUp:      'ArrowRight',  // 25 -> 50 -> 75 -> 100 %
  cargo:        'KeyG',        // Cargo Bay: load the Payload (in your Source Zone) / tip it out
  hpCore:       'KeyR',        // your Human Player puts a CORE into your Source Zone
  hpPayload:    'KeyF',        // your Human Player puts your Payload into the Source Zone (or onto the robot)
  switchCamera: 'KeyC',

  // Player 2
  p2_forward:   'KeyI',
  p2_back:      'KeyK',
  p2_turnLeft:  'KeyJ',
  p2_turnRight: 'KeyL',
  p2_armUp:     'KeyU',
  p2_armDown:   'KeyO',
  p2_clawToggle:'KeyH',
  p2_starburst: 'KeyN',
  p2_speedDown: 'BracketLeft',
  p2_speedUp:   'BracketRight',
  p2_cargo:     'KeyM',
  p2_hpCore:    'KeyY',
  p2_hpPayload: 'KeyB',
};

// Words shown on screen next to each key (also the order of the Button Mapping page).
export const KEY_LABELS = {
  forward: 'Drive forward',
  back: 'Drive back',
  turnLeft: 'Turn left',
  turnRight: 'Turn right',
  armUp: 'Arm up',
  armDown: 'Arm down',
  clawToggle: 'Claw open / close',
  starburst: 'STARBURST button',
  speedDown: 'Speed down (-25 %)',
  speedUp: 'Speed up (+25 %)',
  cargo: 'Cargo Bay load / tip out',
  hpCore: 'Human Player: CORE into Source Zone',
  hpPayload: 'Human Player: Payload',
  switchCamera: 'Switch camera',
};

// The actions each player has (Player 2 uses the same names with "p2_" in front).
export const PLAYER_ACTIONS = ['forward', 'back', 'turnLeft', 'turnRight', 'armUp', 'armDown', 'clawToggle',
  'starburst', 'speedDown', 'speedUp', 'cargo', 'hpCore', 'hpPayload'];

export const actionFor = (player, action) => (player === 1 ? action : `p2_${action}`);
