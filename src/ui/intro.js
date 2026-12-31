// src/ui/intro.js
// The opening animation.
//   Every visit starts on "Touch to play". Sounds are in introSound.js.
//   Long intro:   the robot's parts fly in and lock together (introBuild.js). It drives to the bottom left corner and skids
//                 round, drives to the centre top, skids to face you and keeps going: it turns into its green outline
//                 while it drives at the screen, until it is gone. The title rises out of the dark, then glitches away.
//   Short intro:  the same drive, faster, with no assembly at the start and no title.
//   On a phone there is no room to drive around. Long: slow assembly, straight at the screen, title.
//   Short: fast assembly, straight at the screen.
// The very first visit is always long. After that Settings (More) > Intro chooses; short is the default.
// A second tap or key skips. Settings are in config/intro.js.
// Testing: ?intro (show it again), ?intro=full, ?intro=short, ?nointro (skip).
import * as THREE from 'three';
import './intro.css';
import { INTRO } from '../../config/intro.js';
import { createIntroSound, loadIntroSounds } from './introSound.js';
import { makeBuild } from './introBuild.js';
import { makeCharge, makeDrive, makeSkids } from './introDrive.js';

const VISIT = 'hd.intro';          // sessionStorage: already shown in this visit (tab)
const SEEN = 'hd.introSeen';       // localStorage: this browser has already had the long intro once
const firstVisit = () => { try { return !localStorage.getItem(SEEN); } catch { return false; } };

const read = (key) => { try { return sessionStorage.getItem(key); } catch { return null; } };
const write = (key) => { try { sessionStorage.setItem(key, '1'); } catch { /* storage blocked */ } };
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { const c = clamp(x); return c * c * (3 - 2 * c); };

export function shouldPlayIntro() {
  if (location.search.includes('nointro')) return false;
  if (location.search.includes('intro')) return true;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return !read(VISIT);
}

// The robot, its green edge lines, the floor it drives on, and a camera of its own
const OUTER = /wheel|Chassis|Bumper|Top_Plate/;          // these parts make the main shape: bright green. Everything else: darker green
const LIFT = 0.46;                                        // how high the camera looks from

// pace: how slow the assembly is (0 = none).  phone: no driving around, straight at the screen
function makeRobotView(root, model, seconds, pace, phone) {
  const FAR = phone ? 1.3 : 1.65;                // how far away the camera is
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
  const rim = new THREE.DirectionalLight(0xcfe8ff, 2.5);     // from behind, so the black tyres stand out from the black floor
  rim.position.set(-0.6, 1.4, -2);
  scene.add(rim);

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
  const body = { green: [], inner: [] }, wheels = [], solids = [], masks = [];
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
    const list = wheel ? wheel.green : OUTER.test(o.name) ? body.green : body.inner;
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
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(segments.flat(), 3));
    const mat = new THREE.LineBasicMaterial({ color, transparent: true });
    const lines = new THREE.LineSegments(geo, mat);
    lines.renderOrder = 2;
    lines.frustumCulled = false;
    if (at) lines.position.copy(at);
    lean.add(lines);
    lineSets.push({ geo, mat, lines });
    return lines;
  };
  addLines(body.green, INTRO.green);
  addLines(body.inner, INTRO.inner);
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
    const exit = Math.cos(LIFT) * fit * FAR + radius * 1.4;                   // this far past the camera
    drive = phone ? makeCharge(seconds, radius, exit) : makeDrive(toFloor, seconds, radius, exit);
    skids = makeSkids(floor, drive, wheels.map((w) => w.at), radius);
  };
  resize();
  const build = pace ? makeBuild(scene, robot, drive.pose(0).yaw, radius, solids, pace, camera.aspect < 1) : null;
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
    get lined() { return drive.lined; },
    get built() { return build?.built; },
    get clicks() { return build ? build.clicks : []; },
    get skids() { return drive.skids; },
    // k: 0..1 along the path.  t: seconds since the intro started (for the assembly)
    draw({ k, t }) {
      if (k > lastK) roll(k);
      const p = drive.pose(k);
      const z = k > drive.lined ? Math.max(0, p.z) : 0;      // the camera stands still until the robot drives at the screen
      const close = clamp(z / (Math.cos(LIFT) * fit * FAR));                // 0 = front top view, 1 = at the camera
      // as it comes, the camera sinks to the robot's height and keeps looking at it
      place(FAR, LIFT + (0.1 - LIFT) * ease(close * 1.15), Math.min(z, fit * FAR * 0.55));
      // while it lines up and comes at you, the real robot turns into green lines
      const solid = 1 - ease((k - drive.lined) / (0.5 / seconds)), outline = 1 - solid;
      rig.position.set(p.x, 0, p.z);
      rig.rotation.y = p.yaw;
      lean.rotation.set(p.pitch, 0, p.roll);
      wheels.forEach((w, j) => { const turn = rolled[j]; w.node.rotation.x = turn; w.lines.rotation.x = turn; });
      for (const l of lineSets) {
        l.lines.visible = outline > 0;
        l.mat.opacity = outline;
      }
      for (const s of solids) {
        s.mesh.visible = solid > 0;
        s.mesh.material.transparent = s.clear || solid < 1;
        s.mesh.material.opacity = s.opacity * solid;
      }
      const { dip, glow } = build ? build.draw(t) : { dip: 0, glow: 0 };      // after the lines above: it hides parts that are not here yet
      lean.position.y = dip;
      const shine = Math.max(0.7 * outline, glow);                            // flying parts and green lines glow
      canvas.style.filter = shine > 0.01 ? `drop-shadow(0 0 4px rgba(57, 255, 20, ${shine.toFixed(2)}))` : 'none';
      for (const m of depth) m.visible = solid < 1 && close < 0.85;
      skids.draw(k, 1 - ease((k - drive.lined) / (0.6 / seconds)));      // marks and smoke fade as it comes at you
      renderer.render(scene, camera);
    },
    dispose() {
      for (const l of lineSets) { l.geo.dispose(); l.mat.dispose(); }
      hidden.dispose(); skids.dispose(); build?.dispose();
      for (const s of solids) s.mesh.material.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
}

// The title. Every line has two copies on top of it (a light and a dark green one).
// When it glitches, the copies show thin slices of the text, pushed sideways, like a broken video signal.
function makeTitle(root) {
  const page = root.appendChild(document.createElement('div'));
  page.id = 'intro-page';
  page.style.background = INTRO.background;
  page.style.opacity = '0';
  const lines = INTRO.lines.map((text, i) => {
    const line = page.appendChild(document.createElement('div'));
    line.className = i === 1 ? 'intro-line big' : 'intro-line';
    const layers = [INTRO.ink, ...INTRO.ghosts].map((colour, j) => {
      const layer = line.appendChild(document.createElement('span'));
      layer.textContent = text;
      layer.style.color = colour;
      if (j) { layer.className = 'intro-ghost'; layer.setAttribute('aria-hidden', 'true'); }
      return layer;
    });
    return { line, layers };
  });
  const rnd = (n) => (Math.random() - 0.5) * 2 * n;
  // power: 0 = clean text, 1 = very broken.  out: 0..1, how far it is through disappearing
  const glitch = (power, out = 0) => {
    page.style.opacity = '1';
    for (const { line, layers: [base, ...ghosts] } of lines) {
      line.style.visibility = Math.random() < out ** 2 * 0.9 ? 'hidden' : 'visible';      // blinks off more and more
      line.style.transform = power ? `translateX(${rnd(0.12 * power).toFixed(3)}em) skewX(${(Math.random() < 0.3 ? rnd(14 * power) : 0).toFixed(1)}deg)` : '';
      // on the way out the text itself is cut away from the top and the bottom
      base.style.clipPath = out ? `inset(${(Math.random() * 60 * out).toFixed(0)}% 0 ${(Math.random() * 60 * out).toFixed(0)}% 0)` : '';
      for (const g of ghosts) {
        const top = Math.random() * 80, tall = 8 + Math.random() * 22;
        g.style.opacity = power ? '1' : '0';
        g.style.clipPath = `inset(${top.toFixed(0)}% -1em ${Math.max(0, 100 - top - tall).toFixed(0)}% -1em)`;
        g.style.transform = `translateX(${rnd(0.45 * power).toFixed(3)}em)`;
      }
    }
  };
  // The title rises out of the dark: k 0 = black, 1 = there
  const rise = (k) => {
    page.style.opacity = '1';
    lines.forEach(({ line }, i) => {
      const e = ease(k * 1.5 - i * 0.25);
      line.style.opacity = e.toFixed(3);
      line.style.transform = `translateY(${((1 - e) * 0.6).toFixed(3)}em)`;
    });
  };
  return { glitch, rise };
}

// length: 'short' or 'long', chosen in Settings (More)
export function playIntro(model, length) {
  const root = document.getElementById('intro');
  const forced = /intro=(full|short)/.exec(location.search)?.[1];
  const full = forced ? forced === 'full' : length === 'long' || firstVisit();
  root.innerHTML = '';
  root.hidden = false;
  document.body.classList.add('intro-on');         // the game pauses its drawing and music meanwhile
  const phone = Math.min(window.innerWidth, window.innerHeight) < INTRO.phoneSize;
  const plan = phone ? INTRO.phone : INTRO.laptop, times = full ? plan.full : plan.short;
  const view = makeRobotView(root, model, times.gone - times.drive, times.pace, phone);
  if (view) view.canvas.style.opacity = '0';
  const { glitch, rise } = makeTitle(root);
  const files = loadIntroSounds();
  const gate = root.appendChild(document.createElement('button'));
  gate.id = 'tapstart';
  gate.textContent = 'Touch to play';

  return new Promise((resolve) => {
    let sound = null, clock = 0, last = 0, lastJerk = 0, finished = false;
    const done = {};                                // sounds that have already started
    const once = (key, fn) => { if (!done[key]) { done[key] = true; fn(); } };

    const finish = () => {
      if (finished) return; finished = true;
      write(VISIT);
      if (full) try { localStorage.setItem(SEEN, '1'); } catch { /* storage blocked */ }
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', view?.resize);
      document.body.classList.remove('intro-on');
      window.dispatchEvent(new Event('introdone'));  // the Home music starts now
      root.classList.add('out');
      sound?.stop();
      setTimeout(() => {
        root.hidden = true; root.classList.remove('out'); root.innerHTML = '';
        view?.dispose();
        resolve();
      }, 450);
    };

    // Both intros share this part: one drive without a stop, from the first metre until it is past the camera
    const robotFrame = (t, T) => {
      if (!view) return;
      view.canvas.style.opacity = t < T.gone ? '1' : '0';
      if (t >= T.gone) return;
      const length = T.gone - T.drive, k = clamp((t - T.drive) / length);
      view.draw({ k, t });
      view.clicks.forEach((at, i) => { if (t >= at) once(`lock${i}`, () => sound.play('click', { volume: INTRO.softClick })); });      // parts locking in
      if (view.built && t >= view.built) once('click', () => sound.play('click'));      // the claw snaps on: the robot is complete
      view.skids.forEach(([from, to], i) => { if (k >= from + 0.03) once(`skid${i}`, () => sound.play('skid', { length: (to - from) * length + 0.25, volume: i ? 0.7 : 1 })); });
      // the riser is loudest at INTRO.riserPeak, so start it that much earlier; it stops when the robot reaches the screen
      const charge = (1 - view.lined) * length;
      if (k >= view.lined) once('riser', () => sound.play('riser', { from: Math.max(0, INTRO.riserPeak - charge), length: charge }));
    };

    const fullFrame = (t) => {
      const T = times;
      robotFrame(t, T);
      if (t >= T.leave) {
        once('glitch', () => sound.play('glitch'));
        if (clock - lastJerk > 0.05) {
          lastJerk = clock;
          const out = clamp((t - T.leave) / (T.end - T.leave));
          glitch(0.35 + 0.65 * out, out);
        }
      } else if (t >= T.page) rise((t - T.page) / INTRO.rise);
      return t >= T.end;
    };

    const shortFrame = (t) => {
      if (!view) return true;
      robotFrame(t, times);
      return t >= times.end;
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
      window.dispatchEvent(new Event('introstart'));   // the menu music waits until the intro is over
      sound = createIntroSound(files);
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
