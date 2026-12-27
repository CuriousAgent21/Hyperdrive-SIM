// src/ui/homeview.js
// The Home screen's look: tidies the small options into one row and points a camera at your robot.

import * as THREE from 'three';
import './home.css';

export function startHomeView({ renderer, scene, match }) {
  const $ = (id) => document.getElementById(id);

  // Laptop / Mobile and Assist Mode share one small row
  const row = Object.assign(document.createElement('div'), { id: 'home-mini' });
  $('opt-easy').before(row);
  row.append($('opt-device'), $('opt-easy'));

  // the robot shown: yours, or the first robot when you only watch
  const robot = match.players[1] ?? match.robots[0];
  const tag = Object.assign(document.createElement('div'), { id: 'home-tag' });
  tag.innerHTML = `<small>${match.players[1] ? 'YOUR ROBOT' : 'ON THE FIELD'}</small>${robot.squad.toUpperCase()} 1`;
  document.body.appendChild(tag);

  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.02, 60);

  // draws one frame of the Home screen
  return function render() {
    const w = window.innerWidth, h = window.innerHeight;
    const t = robot.body.translation(), yaw = robot.yaw();
    const fx = Math.sin(yaw), fz = Math.cos(yaw);          // the way the robot faces
    camera.aspect = w / h;
    camera.position.set(t.x + fx * 0.95 + fz * 0.78, t.y + 0.5, t.z + fz * 0.95 - fx * 0.78);   // in front and to one side
    camera.lookAt(t.x, t.y + 0.02, t.z);
    // on a wide screen, slide the picture right so the robot is not hidden behind the menu
    if (w > 800) camera.setViewOffset(w, h, -w * 0.23, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    renderer.render(scene, camera);
  };
}
