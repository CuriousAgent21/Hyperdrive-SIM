// src/ui/intro.js
// The opening animation.
//   Every visit starts on "Touch to play" (browsers only allow sound after a tap, click or key).
//   Long intro:   the robot draws itself in green lines, turns solid, drifts in a circle leaving tyre marks,
//                 then grows until we fly into its black centre. The title screen opens from there, the text
//                 expands in, then glitches out (breaks up, melts, disappears) and the Home screen shows.
//   Short intro:  the drift and the zoom only (no building up of lines, no text).
// The very first visit is always long. After that Settings (More) > Intro chooses; short is the default.
// A second tap or key skips. Settings are in config/intro.js.
// Testing: ?intro (show it again), ?intro=full, ?intro=short, ?nointro (skip).
import * as THREE from 'three';
import './intro.css';
import { INTRO } from '../../config/intro.js';
import { createIntroSound, loadSoundFiles } from './introSound.js';

const VISIT = 'hd.intro';          // sessionStorage: already shown in this visit (tab)
const SEEN = 'hd.introSeen';       // localStorage: this browser has had the long intro once
const seenBefore = () => { try { return !!localStorage.getItem(SEEN); } catch { return false; } };
const markSeen = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* storage blocked */ } };

const read = (key) => { try { return sessionStorage.getItem(key); } catch { return null; } };
const write = (key) => { try { sessionStorage.setItem(key, '1'); } catch { /* storage blocked */ } };
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { const c = clamp(x); return c * c * (3 - 2 * c); };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function shouldPlayIntro() {
  if (location.search.includes('nointro')) return false;
  if (location.search.includes('intro')) return true;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return !read(VISIT);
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

  // Put the robot, its lines and its hidden copies on one "turntable", so they can drive together
  const car = new THREE.Group(), body = new THREE.Group();
  body.position.copy(centre).negate();
  body.add(robot, lines, ...depth);
  car.add(body);
  scene.add(car);
  car.position.copy(centre);

  // Where the robot is at moment u (0..1) of the drift: one circle that ends where it started
  const R = radius * INTRO.drift.radius;
  const pose = (u) => {
    const turn = Math.PI * 2 * ease(u);
    return { x: R * (1 - Math.cos(turn)), z: R * Math.sin(turn), yaw: turn + INTRO.drift.slip * Math.sin(Math.PI * u) };
  };

  // Tyre marks: a thin strip on the floor under each rear wheel, worked out from the same path
  const STEPS = 160;
  const rear = wheels.filter((w) => w.name.endsWith('rear')).map((w) => w.getWorldPosition(new THREE.Vector3()).sub(centre));
  const colour = new THREE.Color(INTRO.green);
  const markMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const marks = rear.map((w) => {
    const points = [], colours = [], index = [];
    for (let i = 0; i <= STEPS; i++) {
      const p = pose(i / STEPS), c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      for (const side of [-0.5, 0.5]) {
        const lx = w.x + side * INTRO.drift.markWidth;
        points.push(centre.x + p.x + lx * c + w.z * s, box.min.y, centre.z + p.z - lx * s + w.z * c);
        colours.push(colour.r, colour.g, colour.b, 0);
      }
      if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, markMat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  // Show the marks up to moment u; the older the piece, the fainter it is
  const drawMarks = (u, strength) => {
    for (const m of marks) {
      const col = m.geometry.attributes.color;
      for (let i = 0; i <= STEPS; i++) {
        const age = u - i / STEPS;
        const a = age < 0 ? 0 : strength * clamp(1 - age * 1.4) * clamp(Math.sin(Math.PI * i / STEPS) * 2.5);
        col.setW(2 * i, a); col.setW(2 * i + 1, a);
      }
      col.needsUpdate = true;
    }
  };
  const target = new THREE.Vector3();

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
    // drive: 0..1 through the drift, wide: 0..1 how far the camera steps back to fit the whole circle
    draw({ angle, lift, near, drawn, solid, outline, shake = 0, spin = 0, drive = 0, wide = 0, mark = 0 }) {
      const p = pose(drive);
      car.position.set(centre.x + p.x, centre.y, centre.z + p.z);
      car.rotation.y = p.yaw;
      drawMarks(drive, mark);
      const d = fit * near * (1 + 0.75 * wide);
      target.set(centre.x + R * wide, centre.y, centre.z);
      camera.position.set(target.x + Math.sin(angle) * Math.cos(lift) * d + shake, target.y + Math.sin(lift) * d,
        target.z + Math.cos(angle) * Math.cos(lift) * d);
      camera.lookAt(target);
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
      geo.dispose(); lineMat.dispose(); hidden.dispose(); markMat.dispose();
      for (const m of marks) m.geometry.dispose();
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

// length: 'short' or 'long', chosen in Settings (More)
export function playIntro(model, length) {
  const root = document.getElementById('intro');
  const forced = /intro=(full|short)/.exec(location.search)?.[1];
  const full = forced ? forced === 'full' : length === 'long' || !seenBefore();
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
  const soundFiles = loadSoundFiles();             // download now, so they are ready at the first tap

  return new Promise((resolve) => {
    let sound = null, clock = 0, last = 0, lastJerk = 0, lastColour = 0, finished = false;
    const done = {};                                // one-off events that already happened
    const once = (key, fn) => { if (!done[key]) { done[key] = true; fn(); } };

    const finish = () => {
      if (finished) return; finished = true;
      write(VISIT);
      if (full) markSeen();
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

    // The robot part, shared by the long and short intro. T holds the start times.
    const robotFrame = (t, T, build) => {
      const driving = clamp((t - T.drive) / (T.rush - T.drive));          // 0..1 through the drift
      const back = ease((t - T.outline) / (T.rush - T.outline));          // solid fades back to lines
      const rush = clamp((t - T.rush) / (T.page ? T.page - T.rush : T.end - T.rush)) ** 2;   // slow, then very fast
      const solid = (build ? ease((t - T.solid) / 0.5) : 1) * (1 - back);
      const wide = ease(driving / 0.2) * (1 - ease((driving - 0.75) / 0.25));
      view.canvas.style.opacity = '1';
      view.draw({ angle: (build ? 0.75 - 0.3 * ease(t / T.drive) : 0.45) * (1 - ease(driving)), lift: 0.42 + 0.25 * wide,
        near: 1.08 * (1 - 0.97 * rush), drawn: build ? ease((t - T.draw) / (T.solid - T.draw)) : 1,
        solid, outline: 1 - 0.8 * solid, spin: Math.max(0, t - T.drive) * 22, drive: driving, wide,
        mark: 0.85 * (1 - back) });
      return rush;
    };

    const fullFrame = (t) => {
      const T = INTRO.full;
      const rush = view && t < T.page ? robotFrame(t, T, true) : 1;
      once('ticks', () => sound.play('ticks'));
      if (t >= T.solid) once('click', () => sound.play('click'));            // the assembly is done
      if (t >= T.drive) once('skid', () => sound.play('skid'));
      if (t >= T.page - 2.1) once('riser', () => sound.play('riser'));       // 2.1 s long: peaks at the title
      if (t >= T.page) once('signature', () => sound.play('signature'));
      // the dark centre grows until it is the whole screen, then the title screen opens out of it
      hole.style.transform = `translate(-50%, -50%) scale(${(clamp((rush - 0.25) / 0.75) * 1.05).toFixed(3)})`;
      page.style.clipPath = `circle(${(ease((t - T.page) / 0.45) * 75).toFixed(1)}% at 50% 50%)`;
      // the text grows from the middle to full size, quickly at first and then gently
      const grow = 1 - (1 - clamp((t - T.page) / 0.7)) ** 3;
      for (const line of page.children) line.style.transform = `scale(${(0.05 + 0.95 * grow).toFixed(3)})`;
      if (t >= T.page && view) view.canvas.style.opacity = '0';
      if (t >= T.leave) {
        once('glitch', () => sound.play('glitch'));
        if (clock - lastJerk > 0.06) {
          const newColours = clock - lastColour > 0.13;
          glitchOut((t - T.leave) / (T.end - T.leave), newColours);
          lastJerk = clock; if (newColours) lastColour = clock;
        }
      }
      return t >= T.end;
    };

    const shortFrame = (t) => {
      const T = INTRO.short;
      if (!view) return true;
      once('skid', () => sound.play('skid'));
      if (t >= T.end - 2.1) once('riser', () => sound.play('riser'));
      robotFrame(t, T, false);
      view.canvas.style.opacity = String(ease(t / 0.2) * (1 - ease((t - T.end + 0.25) / 0.25)));
      return t >= T.end;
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
      sound = createIntroSound(soundFiles);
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
