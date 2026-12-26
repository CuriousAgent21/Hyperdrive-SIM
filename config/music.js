// config/music.js - all the music settings.
// To add a home song: put the MP3 in public/music/ and add a line to HOME_TRACKS.
export const HOME_TRACKS = [
  { title: 'Lofi Gaming', artist: 'Zephira Music', file: 'music/home-lofi.mp3' },
];
// The one song played during a match. public/music/local/ is NOT uploaded to GitHub (see .gitignore).
// If the file is not there, the match is simply silent.
export const MATCH_TRACK = 'music/local/match.mp3';
export const MUSIC = {
  homeVolume: 0.6,   // 0 = silent, 1 = the file's full volume (the file is already made quieter)
  matchVolume: 0.2,  // lower than home, so the match music stays in the background
};
