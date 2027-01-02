// src/game/cameras.js
// Cameras, switched with C.
//   One player:  first person -> driver station -> chase (behind your robot) -> whole field -> free orbit
//   Two players: SPLIT SCREEN (left = Player 1, right = Player 2, each in first person)
//                -> whole field -> free orbit

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA } from '../../config/camera.js';
import { FIELD } from '../../config/field.js';

export class Cameras {
  // players: the robots driven by people (1 or 2)
  constructor(renderer, players = [], squad = CAMERA.playerSquad, chaseCfg = CAMERA.chase, firstPerson = true) {
    this.chaseCfg = chaseCfg;
    const aspect = window.innerWidth / window.innerHeight;
    const d = CAMERA.driver;
    const side = FIELD.squads[players[0]?.squad || squad].zSide;
    this.players = players;

    this.driver = new THREE.PerspectiveCamera(d.fov, aspect, 0.05, 60);
    this.driver.position.set(0, d.eyeHeight, side * (FIELD.size / 2 + d.distanceBehindWall));
    this.driver.lookAt(...d.lookAt);

    this.field = new THREE.PerspectiveCamera(CAMERA.field.fov, aspect, 0.05, 60);
    this.field.position.set(CAMERA.field.position[0], CAMERA.field.position[1], side * Math.abs(CAMERA.field.position[2]));
    this.field.lookAt(0, 0, side * 0.15);

    const o = CAMERA.orbit;
    this.orbit = new THREE.PerspectiveCamera(o.fov, aspect, 0.05, 60);
    this.orbit.position.set(o.position[0], o.position[1], side * Math.abs(o.position[2]));
    this.controls = new OrbitControls(this.orbit, renderer.domElement);
    this.controls.target.set(...o.target);
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.update();

    // one chase camera per player
    this.chase = players.map(() => new THREE.PerspectiveCamera(chaseCfg.fov, aspect, 0.03, 60));
    this.chaseReady = false;

    // one first-person camera per player (not used in the tutorial, which needs to see the whole claw)
    this.useFirst = firstPerson;
    this.first = players.map(() => new THREE.PerspectiveCamera(CAMERA.firstPerson.fov, aspect, 0.02, 60));

    this.modes = players.length >= 2 ? ['split', 'field', 'orbit'] : players.length === 1 ? ['driver', 'chase', 'field', 'orbit'] : ['field', 'driver', 'orbit'];
    if (firstPerson && players.length === 1) this.modes.unshift('first');
    this.mode = this.modes[0];
    this.controls.enabled = false;
    this.resize(window.innerWidth, window.innerHeight);
  }

  get split() { return this.mode === 'split'; }
  get active() {
    if (this.mode === 'first') return this.first[0];
    return this.mode === 'chase' ? this.chase[0] : this[this.mode];
  }

  toggle() {
    this.mode = this.modes[(this.modes.indexOf(this.mode) + 1) % this.modes.length];
    this.controls.enabled = this.mode === 'orbit';
    this.resize(window.innerWidth, window.innerHeight);
  }

  // Chase cameras sit behind and above each robot and follow it smoothly.
  update(dt) {
    const c = this.chaseCfg;
    const k = this.chaseReady ? 1 - Math.exp(-dt * c.smoothing) : 1;
    this.players.forEach((r, i) => {
      const p = r.body.translation(), yaw = r.yaw();
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const want = new THREE.Vector3(p.x - fx * c.behind, p.y + c.height, p.z - fz * c.behind);
      const cam = this.chase[i];
      cam.position.lerp(want, k);
      cam.lookAt(p.x + fx * c.lookAhead, p.y + 0.05, p.z + fz * c.lookAhead);
      // first person sits on the robot, so it moves with it and needs no smoothing
      const v = CAMERA.firstPerson, eye = this.first[i];
      eye.position.set(p.x - fx * v.back, p.y + v.height, p.z - fz * v.back);
      eye.lookAt(p.x + fx * v.lookAhead, p.y + v.lookHeight, p.z + fz * v.lookAhead);
    });
    this.chaseReady = true;
  }

  resize(width, height) {
    const split = this.split;
    // A phone held upright is narrow, so widen the view until your whole robot fits on the screen.
    const wide = (fov) => (width < height ? Math.min(85, fov * 1.3) : fov);
    this.driver.fov = wide(CAMERA.driver.fov);
    for (const cam of [this.driver, this.field, this.orbit]) { cam.aspect = width / height; cam.updateProjectionMatrix(); }
    for (const cam of this.chase) { cam.fov = wide(this.chaseCfg.fov); cam.aspect = split ? width / 2 / height : width / height; cam.updateProjectionMatrix(); }
    for (const cam of this.first) { cam.fov = wide(CAMERA.firstPerson.fov); cam.aspect = split ? width / 2 / height : width / height; cam.updateProjectionMatrix(); }
  }

  render(renderer, scene) {
    if (!this.split) { renderer.setScissorTest(false); renderer.setViewport(0, 0, window.innerWidth, window.innerHeight); renderer.render(scene, this.active); return; }
    const w = window.innerWidth, h = window.innerHeight, half = Math.floor(w / 2);
    renderer.setScissorTest(true);
    (this.useFirst ? this.first : this.chase).forEach((cam, i) => {
      const x = i * half, width = i === 0 ? half : w - half;
      renderer.setViewport(x, 0, width, h);
      renderer.setScissor(x, 0, width, h);
      renderer.render(scene, cam);
    });
    renderer.setScissorTest(false);
  }
}
