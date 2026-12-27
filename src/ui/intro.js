// src/ui/intro.js
// The opening animation.
//   Every visit starts on "Touch to play" (browsers only allow sound after a tap, click or key).
//   First visit:  the robot draws itself in green lines, turns solid and revs, then grows until we fly
//                 into its black centre. The title screen opens from there, the text expands in,
//                 then glitches out (breaks up, melts, disappears) and the Home screen shows.
//   Later visits: the green outline of the robot grows past the screen with the signature notes.
// A second tap or key skips. Settings are in config/intro.js.
// Testing: ?intro (show it again), ?intro=full, ?intro=short, ?nointro (skip).
import * as THREE from 'three';
import './intro.css';
import { INTRO } from '../../config/intro.js';
import { createIntroSound } from './introSound.js';

const VISIT = 'hd.intro';          // sessionStorage: already shown in this visit (tab)
const SEEN = 'hd.intro.seen';      // localStorage: the full intro has been seen on this device

const read = (store, key) => { try { return window[store].getItem(key); } catch { return null; } };
const write = (store, key) => { try { window[store].setItem(key, '1'); } catch { /* storage blocked */ } };
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { const c = clamp(x); return c * c * (3 - 2 * c); };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function shouldPlayIntro() {
  if (location.search.includes('nointro')) return false;
  if (location.search.includes('intro')) return true;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return !read('sessionStorage', VISIT);
}

// The robot, its green edge lines, and a camera of its own
function makeRobotView(root, model) {
  if (!model) return null;                       // no 3D model: the title still plays
  const canvas = root.appendChild(document.createElement('canvas'));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.005, 20);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a2440, 2.2));
  const lamp = new THREE.DirectionalLight(0xffffff, 2);
  lamp.position.set(1, 2, 1.5);
  scene.add(lamp);

  const robot = model.clone(true);
  scene.add(robot);
  robot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(robot);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;

  // Edges of every part that is big enough to see (tiny screws would turn the outline into a tangle)
  const segments = [], solids = [], masks = [], wheels = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  robot.traverse((o) => {
    if (/^wheel_(left|right)_(front|rear)$/.test(o.name)) wheels.push(o);   // the wheel itself, not its parts
    if (!o.isMesh) return;
    o.geometry.computeBoundingSphere();
    const size = o.geometry.boundingSphere.radius * o.getWorldScale(a).x;
    const clear = o.material.transparent;
    o.material = o.material.clone();             // our own copy, so the game's robot is not changed
    solids.push({ mesh: o, opacity: o.material.opacity, clear });
    if (size < radius * 0.09) return;
    const edges = new THREE.EdgesGeometry(o.geometry, 35);
    const p = edges.attributes.position;
    for (let i = 0; i < p.count; i += 2) {
      a.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      b.fromBufferAttribute(p, i + 1).applyMatrix4(o.matrixWorld);
      segments.push([a.x, a.y, a.z, b.x, b.y, b.z]);
    }
    edges.dispose();
    if (!clear) masks.push(o);
  });
  segments.sort((s, t) => (s[1] + s[4]) - (t[1] + t[4]));   // drawn from the floor upwards
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(segments.flat(), 3));
  const lineMat = new THREE.LineBasicMaterial({ color: INTRO.green, transparent: true });
  const lines = new THREE.LineSegments(geo, lineMat);
  lines.renderOrder = 2;
  scene.add(lines);
  // Invisible copies that only fill the depth buffer, so lines at the back stay hidden
  const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const depth = masks.map((o) => {
    const m = new THREE.Mesh(o.geometry, hidden);
    m.matrixAutoUpdate = false;
    m.matrix.copy(o.matrixWorld);
    scene.add(m);
    return m;
  });

  let fit = 1;
  const resize = () => {
    const W = window.innerWidth, H = window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    // distance at which the whole robot fits, on a wide or a tall screen
    fit = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2) * Math.min(1, camera.aspect));
  };
  resize();

  return {
    canvas, resize,
    // angle: turn around the robot (0 = from the front), lift: how high we look from, near: 1 = whole robot on screen
    draw({ angle, lift, near, drawn, solid, outline, shake = 0, spin = 0 }) {
      const d = fit * near;
      camera.position.set(centre.x + Math.sin(angle) * Math.cos(lift) * d + shake, centre.y + Math.sin(lift) * d,
        centre.z + Math.cos(angle) * Math.cos(lift) * d);
      camera.lookAt(centre);
      geo.setDrawRange(0, Math.floor(segments.length * clamp(drawn)) * 2);
      lineMat.opacity = outline;
      for (const s of solids) {
        s.mesh.visible = solid > 0;
        s.mesh.material.transparent = s.clear || solid < 1;
        s.mesh.material.opacity = s.opacity * solid;
      }
      for (const m of depth) m.visible = solid < 1;
      for (const w of wheels) w.rotation.x = spin;
      renderer.render(scene, camera);
    },
    dispose() {
      geo.dispose(); lineMat.dispose(); hidden.dispose();
      for (const s of solids) s.mesh.material.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
}

// The title, with every letter in its own block. Spaces are just gaps.
function makeTitle(root) {
  const page = root.appendChild(document.createElement('div'));
  page.id = 'intro-page';
  page.style.background = INTRO.background;
  page.style.color = INTRO.ink;
  const letters = [];
  INTRO.lines.forEach((text, i) => {
    const line = page.appendChild(document.createElement('div'));
    line.className = i === 1 ? 'intro-line big' : 'intro-line';
    const inLine = [];
    for (const word of text.split(' ')) {
      const w = line.appendChild(document.createElement('span'));
      w.className = 'intro-word';
      for (const ch of word) {
        const el = w.appendChild(document.createElement('span'));
        el.className = 'intro-letter';
        el.textContent = ch;
        inLine.push({ el, ch });
      }
    }
    letters.push(...inLine);
  });
  // Each block keeps its normal width while it glitches, so the word does not wobble sideways
  let widths = null;
  // k: 0..1, how far the text is through glitching out. Letters break, melt, then disappear one by one.
  const glitchOut = (k, newColours) => {
    widths ??= letters.map((l) => l.el.offsetWidth);
    letters.forEach((l, i) => {
      const s = l.el.style;
      s.width = `${widths[i]}px`;
      const order = ((i * 7) % 11) / 11;                          // a mixed-up order
      if (k > 0.55 + 0.42 * order) { s.visibility = 'hidden'; return; }
      const sag = k * (0.4 + order);                              // some letters melt further than others
      s.transform = `translateY(${(sag * 1.1 + (Math.random() - 0.5) * 0.6 * k).toFixed(2)}em) scaleY(${(1 + sag * 0.7).toFixed(2)})`;
      l.el.textContent = Math.random() < 0.25 + 0.6 * k ? pick([...INTRO.glyphs]) : l.ch;
      if (newColours) s.color = pick(INTRO.glitchColours);
    });
  };
  return { page, glitchOut };
}

export function playIntro(model) {
  const root = document.getElementById('intro');
  const forced = /intro=(full|short)/.exec(location.search)?.[1];
  const full = forced ? forced === 'full' : !read('localStorage', SEEN);
  root.innerHTML = '';
  root.hidden = false;
  document.body.classList.add('intro-on');         // the game pauses its drawing and music meanwhile
  const view = makeRobotView(root, model);
  if (view) view.canvas.style.opacity = '0';
  const hole = root.appendChild(document.createElement('div'));    // the black centre of the robot
  hole.id = 'intro-hole';
  const { page, glitchOut } = makeTitle(root);
  const gate = root.appendChild(document.createElement('button'));
  gate.id = 'tapstart';
  gate.textContent = 'Touch to play';

  return new Promise((resolve) => {
    let sound = null, clock = 0, last = 0, lastJerk = 0, lastColour = 0, finished = false;
    const done = {};                                // one-off events that already happened
    const once = (key, fn) => { if (!done[key]) { done[key] = true; fn(); } };

    const finish = () => {
      if (finished) return; finished = true;
      write('sessionStorage', VISIT);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', view?.resize);
      document.body.classList.remove('intro-on');
      window.dispatchEvent(new Event('introdone'));  // the Home music starts now
      root.classList.add('out');
      setTimeout(() => {
        root.hidden = true; root.classList.remove('out'); root.innerHTML = '';
        view?.dispose(); sound?.stop();
        resolve();
      }, 450);
    };

    const fullFrame = (t) => {
      const T = INTRO.full;
      const back = ease((t - T.outline) / (T.rush - T.outline));          // solid fades back to lines
      const rush = clamp((t - T.rush) / (T.page - T.rush)) ** 2;          // slow at first, then very fast
      if (view && t < T.page) {
        const solid = ease((t - T.solid) / 0.5) * (1 - back);
        const revving = t > T.solid + 0.2 && t < T.outline;
        const turn = ease((t - T.outline) / (T.rush + 0.3 - T.outline));  // swings round to face us
        view.canvas.style.opacity = '1';
        view.draw({ angle: (0.75 - 0.3 * ease(t / T.outline)) * (1 - turn), lift: 0.42, near: 1.08 * (1 - 0.97 * rush),
          drawn: ease((t - T.draw) / (T.solid - T.draw)), solid, outline: 1 - 0.8 * solid,
          shake: revving ? (Math.random() - 0.5) * 0.008 : 0, spin: t > T.solid ? (t - T.solid) ** 2 * 14 : 0 });
      }
      once('ticks', () => sound.play('ticks'));
      if (t >= T.solid) once('clunk', () => sound.play('clunk'));
      if (t >= T.page - 1.3) once('rush', () => sound.play('rush'));        // ends just before the title
      if (t >= T.page) once('signature', () => sound.play('signature'));
      // the dark centre grows until it is the whole screen, then the title screen opens out of it
      hole.style.transform = `translate(-50%, -50%) scale(${(clamp((rush - 0.25) / 0.75) * 1.05).toFixed(3)})`;
      page.style.clipPath = `circle(${(ease((t - T.page) / 0.45) * 75).toFixed(1)}% at 50% 50%)`;
      // the text grows from the middle to full size, quickly at first and then gently
      const grow = 1 - (1 - clamp((t - T.page) / 0.7)) ** 3;
      for (const line of page.children) line.style.transform = `scale(${(0.05 + 0.95 * grow).toFixed(3)})`;
      if (t >= T.page && view) view.canvas.style.opacity = '0';
      if (t >= T.leave) {
        once('stutter', () => sound.play('stutter'));
        if (clock - lastJerk > 0.06) {
          const newColours = clock - lastColour > 0.13;
          glitchOut((t - T.leave) / (T.end - T.leave), newColours);
          lastJerk = clock; if (newColours) lastColour = clock;
        }
      }
      return t >= T.end;
    };

    const shortFrame = (t) => {
      const k = t / INTRO.short.end;
      once('signature', () => sound.play('signature'));
      if (!view) return true;
      const rush = clamp((k - 0.2) / 0.7) ** 2;      // waits a moment, then rushes at you
      view.canvas.style.opacity = String(ease(k / 0.12) * (1 - ease((k - 0.82) / 0.18)));
      view.draw({ angle: 0, lift: 0.4, near: 1.15 * (1 - 0.97 * rush), drawn: 1, solid: 0, outline: 1 });
      return k >= 1;
    };

    const frame = (now) => {
      if (finished) return;
      clock += Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;   // a slow device still sees every step
      if (full ? fullFrame(clock) : shortFrame(clock)) { finish(); return; }
      requestAnimationFrame(frame);
    };

    let started = false;
    const start = () => {
      if (started) return; started = true;
      window.dispatchEvent(new Event('introstart'));   // the menu music stops while the intro sounds play
      sound = createIntroSound();
      write('localStorage', SEEN);
      gate.remove();
      const skip = root.appendChild(document.createElement('button'));
      skip.id = 'intro-skip';
      skip.textContent = 'tap to skip';
      skip.onclick = (e) => { e.stopPropagation(); finish(); };
      last = performance.now();
      requestAnimationFrame(frame);
    };
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;        // leave browser shortcuts alone
      e.preventDefault(); e.stopImmediatePropagation();      // the menu underneath must not react
      if (e.repeat) return;
      if (started) finish(); else start();
    };
    gate.onclick = (e) => { e.stopPropagation(); start(); };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', view?.resize);
  });
}
