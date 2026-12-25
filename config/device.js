// config/device.js
// What "Laptop" and "Mobile" mean on the Home screen. Pick one before you press Play.
//   mode: which physics it uses (Realistic = four wheels with grip, Arcade = lighter and simpler)
//   fps:  the most frames drawn per second (a phone draws fewer, so it stays smooth and does not get hot)
export const DEVICES = {
  laptop: { label: 'Laptop', mode: 'realistic', fps: 60 },
  mobile: { label: 'Mobile', mode: 'arcade', fps: 30 },
};
