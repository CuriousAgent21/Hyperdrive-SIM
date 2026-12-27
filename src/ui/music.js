// src/ui/music.js
// Home screen music and the small player card in the bottom-right corner.
// Browsers block sound until the person clicks, taps or presses a key, so we try again on the first one.

import { HOME_TRACKS, MATCH_TRACK, MUSIC } from '../../config/music.js';

const STORE = 'hyperdrive.music.v1';

export function startMusic() {
  const $ = (id) => document.getElementById(id);
  const card = $('music'), title = $('music-title'), artist = $('music-artist');
  const playBtn = $('music-play'), muteBtn = $('music-mute'), slider = $('music-volume');

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { /* storage blocked */ }
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ muted: audio.muted, volume: Number(slider.value) })); } catch { /* ignore */ } };

  const audio = new Audio();
  let index = 0;
  let wanted = true;       // false after the person presses pause
  let screen = 'home';     // 'home', 'mappingscreen', 'over', or null while a match is on

  // iPhones and iPads do not let a page change the volume, so the slider is hidden there.
  audio.volume = 0.5;
  slider.hidden = audio.volume !== 0.5;
  slider.value = saved.volume ?? MUSIC.homeVolume;
  audio.volume = Number(slider.value);
  audio.muted = !!saved.muted;

  const match = new Audio(MATCH_TRACK);
  match.loop = true;
  match.volume = MUSIC.matchVolume;
  match.muted = audio.muted;

  // A match is on when no menu screen is open (the tutorial is not a match). Everywhere else gets the menu music.
  const inMatch = () => screen === null && !document.body.classList.contains('tutorial');
  const start = (a) => { if (a.paused) a.play().catch(() => { /* blocked until the first click, or no file */ }); };
  const play = () => {
    if (inMatch()) start(match);
    else if (wanted) start(audio);
  };
  const draw = () => {
    playBtn.textContent = audio.paused ? '\u25B6' : '\u275A\u275A';
    muteBtn.textContent = audio.muted ? '\u{1F507}' : '\u{1F50A}';
    $('match-mute').textContent = muteBtn.textContent;   // the sound button in the match shows the same
  };
  const load = (i) => {
    index = (i + HOME_TRACKS.length) % HOME_TRACKS.length;
    const t = HOME_TRACKS[index];
    title.textContent = t.title;
    artist.textContent = t.artist;
    audio.src = t.file;
    audio.loop = HOME_TRACKS.length === 1;
    play();
  };

  playBtn.onclick = () => { wanted = audio.paused; if (wanted) play(); else audio.pause(); };
  muteBtn.onclick = () => { audio.muted = !audio.muted; match.muted = audio.muted; save(); draw(); };
  $('match-mute').onclick = (e) => { e.currentTarget.blur(); muteBtn.onclick(); };   // blur: so Space does not press it again
  slider.oninput = () => { audio.volume = Number(slider.value); save(); };
  for (const [id, step] of [['music-prev', -1], ['music-next', 1]]) {
    $(id).hidden = HOME_TRACKS.length < 2;     // skip buttons appear once there are two or more songs
    $(id).onclick = () => { wanted = true; load(index + step); };
  }
  audio.onplay = audio.onpause = draw;
  audio.onended = () => load(index + 1);
  for (const type of ['click', 'keydown', 'touchend', 'introdone']) window.addEventListener(type, play, true);

  // No menu music while the intro sounds play: stop it when the intro starts, and if anything tries to start it again
  window.addEventListener('introstart', () => audio.pause());
  audio.addEventListener('play', () => { if (document.body.classList.contains('intro-on')) audio.pause(); });

  load(0);
  draw();

  // Called by the menus every time the screen changes.
  return (which) => {
    screen = which;
    card.hidden = which !== 'home';
    if (inMatch()) audio.pause();
    else match.pause();
    if (which === 'over') match.currentTime = 0;   // the next match starts the song from the beginning
    play();
  };
}
