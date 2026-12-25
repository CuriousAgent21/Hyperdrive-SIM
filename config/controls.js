// config/controls.js
// Default keyboard keys. These are "event.code" names (KeyW = the W key, ArrowUp = the up arrow).
// You can change them in the game: Home page -> Button Mapping. Your choices are saved in the browser.
// There are TWO key sets, and each can be changed on the Button Mapping page:
//   KEYS    - 1-player matches (the same as always). Player 2 keys (p2_) are not used here.
//   KEYS_2P - 2-player matches on one keyboard: Player 1 has the LEFT half of the keyboard (W A S D and the keys
//             around them) and Player 2 has the RIGHT half (I J K L and the keys around them), so neither player
//             reaches across the other. The arrow keys and Space are not used.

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

export const KEYS_2P = {
  // Player 1: left half of the keyboard
  forward:      'KeyW',
  back:         'KeyS',
  turnLeft:     'KeyA',
  turnRight:    'KeyD',
  armUp:        'KeyQ',
  armDown:      'KeyE',
  clawToggle:   'KeyF',
  starburst:    'KeyV',
  speedDown:    'KeyZ',
  speedUp:      'KeyX',
  cargo:        'KeyG',
  hpCore:       'KeyR',
  hpPayload:    'KeyT',
  switchCamera: 'KeyC',

  // Player 2: right half of the keyboard
  p2_forward:   'KeyI',
  p2_back:      'KeyK',
  p2_turnLeft:  'KeyJ',
  p2_turnRight: 'KeyL',
  p2_armUp:     'KeyU',
  p2_armDown:   'KeyO',
  p2_clawToggle:'KeyH',
  p2_starburst: 'KeyN',
  p2_speedDown: 'Comma',
  p2_speedUp:   'Period',
  p2_cargo:     'KeyM',
  p2_hpCore:    'KeyY',
  p2_hpPayload: 'KeyP',
};

export const KEYSETS = { one: KEYS, two: KEYS_2P };
export const KEYSET_NAMES = { one: '1 player', two: '2 players' };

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
