// src/ui/intro.js
// The opening animation.
//   Every visit starts on "Touch to play" (browsers only allow sound after a tap, click or key).
//   Long intro:   the robot draws itself in lines and turns solid. It drives to the bottom left corner, skids round,
//                 drives to the centre top, skids to face you and rolls to the front top view. Then it turns into
//                 its green and gold outline and drives at the screen until it is gone. The title appears on black,
//                 glitches out, and the Home screen shows.
//   Short intro:  the same drive, faster, with no drawing at the start and no title.
// Short is the default; Settings (More) > Intro changes it.
// A second tap or key skips. Settings are in config/intro.js.
// Testing: ?intro (show it again), ?intro=full, ?intro=short, ?nointro (skip).
import * as THREE from 'three';
import './intro.css';
import { INTRO } from '../../config/intro.js';
import { createIntroSound } from './introSound.js';
import { makeDrive, makeSkids, SKIDS } from './introDrive.js';

const VISIT = 'hd.intro';          // sessionStorage: already shown in this visit (tab)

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

// The robot, its green and gold edge lines, the floor it drives on, and a camera of its own
const OUTER = /wheel|Chassis|Bumper|Top_Plate/;          // these parts make the main shape: green. Everything else: gold
const FAR = 1.8, LIFT = 0.46;                             // while driving: how far away the camera is and how high it looks from

function makeRobotView(root, model, seconds) {
  if (!model) return null;                       // no 3D model: the title still plays
  const canvas = root.appendChild(document.createElement('canvas'));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.005, 40);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a2440, 2.2));
  const lamp = new THREE.DirectionalLight(0xffffff, 2);
  lamp.position.set(1, 2, 1.5);
  scene.add(lamp);

  const robot = model.clone(true);
  const box = new THREE.Box3().setFromObject(robot);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const middle = centre.y - box.min.y;           // height of its middle above the floor
  robot.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));      // its middle stands on the floor point 0, 0
  robot.updateMatrixWorld(true);

  // rig = everything that moves with the robot. The floor (marks, smoke) stays where it is.
  const rig = new THREE.Group(), lean = new THREE.Group(), floor = new THREE.Group();
  rig.rotation.order = 'YXZ';
  scene.add(rig, floor);
  rig.add(lean);
  lean.add(robot);

  // Edges of every part that is big enough to see (tiny screws would turn the outline into a tangle)
  const body = { green: [], gold: [] }, wheels = [], solids = [], masks = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  robot.traverse((o) => { if (/^wheel_(left|right)_(front|rear)$/.test(o.name)) wheels.push({ node: o, at: o.getWorldPosition(new THREE.Vector3()), green: [] }); });
  robot.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingSphere();
    const size = o.geometry.boundingSphere.radius * o.getWorldScale(a).x;
    const clear = o.material.transparent;
    o.material = o.material.clone();             // our own copy, so the game's robot is not changed
    solids.push({ mesh: o, opacity: o.material.opacity, clear });
    if (size < radius * 0.09) return;
    const wheel = wheels.find((w) => w.node === o.parent);
    const list = wheel ? wheel.green : OUTER.test(o.name) ? body.green : body.gold;
    const edges = new THREE.EdgesGeometry(o.geometry, 35);
    const p = edges.attributes.position;
    for (let i = 0; i < p.count; i += 2) {
      a.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      b.fromBufferAttribute(p, i + 1).applyMatrix4(o.matrixWorld);
      if (wheel) { a.sub(wheel.at); b.sub(wheel.at); }          // wheel lines turn round the wheel's middle
      list.push([a.x, a.y, a.z, b.x, b.y, b.z]);
    }
    edges.dispose();
    if (!clear) masks.push(o);
  });
  const lineSets = [];
  const addLines = (segments, color, at) => {
    segments.sort((s, t) => (s[1] + s[4]) - (t[1] + t[4]));   // drawn from the floor upwards
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(segments.flat(), 3));
    const mat = new THREE.LineBasicMaterial({ color, transparent: true });
    const lines = new THREE.LineSegments(geo, mat);
    lines.renderOrder = 2;
    lines.frustumCulled = false;
    if (at) lines.position.copy(at);
    lean.add(lines);
    lineSets.push({ geo, mat, lines, count: segments.length });
    return lines;
  };
  addLines(body.green, INTRO.green);
  addLines(body.gold, INTRO.gold);
  for (const w of wheels) w.lines = addLines(w.green, INTRO.green, w.at);
  // Invisible copies that only fill the depth buffer, so lines at the back stay hidden
  const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const depth = masks.map((o) => {
    const m = new THREE.Mesh(o.geometry, hidden);
    m.matrixAutoUpdate = false;
    m.matrix.copy(o.matrixWorld);
    lean.add(m);
    return m;
  });

  let fit = 1, drive = null, skids = null;
  const place = (near, lift, look = 0) => {
    const d = fit * near;
    camera.position.set(0, middle + Math.sin(lift) * d, Math.cos(lift) * d);
    camera.lookAt(0, middle, look);
    camera.updateMatrixWorld();
  };
  const ray = new THREE.Raycaster(), level = new THREE.Plane(new THREE.Vector3(0, 1, 0), -middle);
  const resize = () => {
    const W = window.innerWidth, H = window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    // distance at which the whole robot fits, on a wide or a tall screen
    fit = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2) * Math.min(1, camera.aspect));
    // the driving path, for this screen shape
    place(FAR, LIFT);
    const wide = Math.max(0.35, 1 - 0.5 * Math.min(1, 1 / camera.aspect));    // a tall screen has less room at the sides
    const home = new THREE.Vector3(0, middle, 0).project(camera).y;
    const toFloor = (x, y) => {
      if (!x && !y) return new THREE.Vector3();
      ray.setFromCamera(new THREE.Vector2(x * wide, home + y), camera);
      return ray.ray.intersectPlane(level, new THREE.Vector3()) || new THREE.Vector3();
    };
    skids?.dispose(); floor.clear();
    drive = makeDrive(toFloor, seconds, radius);
    skids = makeSkids(floor, drive, wheels.map((w) => w.at), radius);
  };
  resize();
  // how far every wheel has rolled, by adding up small steps (tank drive: left and right wheels turn differently)
  const rolled = wheels.map(() => 0);
  let lastK = 0;
  const roll = (k) => {
    const n = Math.max(1, Math.ceil((k - lastK) * 200)), dt = (k - lastK) / n * seconds;
    for (let i = 1; i <= n; i++) {
      const p = drive.pose(lastK + (k - lastK) * i / n);
      wheels.forEach((w, j) => { rolled[j] += (p.forward - p.turn * w.at.x) * dt / w.at.y; });
    }
    lastK = k;
  };

  return {
    canvas, resize,
    // k: 0..1 along the path.  far: 0 = close view, 1 = the wide driving view.  rush: 0..1, driving at the screen
    draw({ k, far, drawn, solid, outline, rush = 0 }) {
      if (k > lastK) roll(k);
      const p = drive.pose(k);
      const lift = LIFT + (0.1 - LIFT) * ease(Math.sqrt(rush) * 1.25);        // the camera comes down to the robot's height as it charges
      const near = 1.12 + (FAR - 1.12) * far;
      const z = rush * (fit * near + radius * 1.3);               // past the camera, so it is really gone
      place(near, lift, Math.min(z, fit * near * 0.6));             // keep looking at it as it comes
      rig.position.set(p.x, 0, p.z + z);
      rig.rotation.y = p.yaw;
      lean.rotation.set(p.pitch - (rush > 0 ? 0.05 * (1 - rush) : 0), 0, p.roll);
      wheels.forEach((w, j) => { const turn = rolled[j] + z / w.at.y; w.node.rotation.x = turn; w.lines.rotation.x = turn; });
      for (const l of lineSets) {
        l.lines.visible = outline > 0;
        l.geo.setDrawRange(0, Math.floor(l.count * clamp(drawn)) * 2);
        l.mat.opacity = outline;
      }
      for (const s of solids) {
        s.mesh.visible = solid > 0;
        s.mesh.material.transparent = s.clear || solid < 1;
        s.mesh.material.opacity = s.opacity * solid;
      }
      for (const m of depth) m.visible = solid < 1 && rush < 0.8;
      skids.draw(k, 1 - ease((k - 0.84) / 0.13));               // the marks fade as the camera comes close
      renderer.render(scene, camera);
    },
    dispose() {
      for (const l of lineSets) { l.geo.dispose(); l.mat.dispose(); }
      hidden.dispose(); skids.dispose();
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
      if (newColours) s.color = Math.random() < 0.3 ? pick(INTRO.glitchColours) : INTRO.ink;   // mostly white, small flashes of colour
    });
  };
  return { page, glitchOut };
}

// length: 'short' or 'long', chosen in Settings (More)
export function playIntro(model, length) {
  const root = document.getElementById('intro');
  const forced = /intro=(full|short)/.exec(location.search)?.[1];
  const full = forced ? forced === 'full' : length === 'long';
  root.innerHTML = '';
  root.hidden = false;
  document.body.classList.add('intro-on');         // the game pauses its drawing and music meanwhile
  const times = full ? INTRO.full : INTRO.short;
  const view = makeRobotView(root, model, times.outline - INTRO.hold - times.drive);
  if (view) view.canvas.style.opacity = '0';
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
      write(VISIT);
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

    // Both intros share this part: drive the path, turn into the outline, charge at the screen
    const robotFrame = (t, T) => {
      const length = T.outline - INTRO.hold - T.drive;            // seconds of driving
      const k = clamp((t - T.drive) / length);
      const back = ease((t - T.outline) / 0.4);                   // real robot -> green and gold lines
      const rush = clamp((t - T.rush) / (T.gone - T.rush)) ** 2;  // slow at first, then very fast
      const solid = T.solid === undefined ? 1 - back : ease((t - T.solid) / 0.5) * (1 - back);
      if (view) {
        view.canvas.style.opacity = t < T.gone ? '1' : '0';
        // the camera pulls back as it sets off and comes close again when it rolls to the front top view
        const far = T.solid === undefined ? 1 - ease((k - 0.86) / 0.14) : ease(k / 0.16) * (1 - ease((k - 0.86) / 0.14));
        if (t < T.gone) view.draw({ k, far, drawn: T.solid === undefined ? 1 : ease(t / T.solid), solid, outline: 1 - solid, rush });
      }
      if (t >= T.drive) once('rev', () => sound.play('rev', length));
      SKIDS.forEach(([from, to], i) => { if (t >= T.drive + from * length) once(`skid${i}`, () => sound.play('skid', (to - from) * length)); });
      if (t >= T.rush) once('signature', () => sound.play('signature'));
    };

    const fullFrame = (t) => {
      const T = INTRO.full;
      once('ticks', () => sound.play('ticks'));
      if (t >= T.solid) once('clunk', () => sound.play('clunk'));
      robotFrame(t, T);
      // the text comes out of the black
      const grow = 1 - (1 - clamp((t - T.page) / 0.5)) ** 3;
      page.style.opacity = t >= T.page ? '1' : '0';
      for (const line of page.children) line.style.transform = `scale(${(0.05 + 0.95 * grow).toFixed(3)})`;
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
      if (!view) return true;
      robotFrame(t, INTRO.short);
      return t >= INTRO.short.end;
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
