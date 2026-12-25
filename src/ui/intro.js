// src/ui/intro.js
// The opening animation. Plays once per browser session (add ?intro to the address to see it again).
//   0.0 s  a red and a blue ribbon rise from the bottom and twirl round each other
//   2.4 s  they split apart into two arcs, then fade out
//   3.9 s  "PRESENTING" (small) fades and jiggles in
//   5.0 s  "HYPERDRIVE" sweeps across the screen and stops
//   5.9 s  "NOW ONLINE" fades in at the bottom
//   7.3 s  a short burst of coloured static (half a second), then the Home screen
// A tap or key press jumps straight to the static. It is skipped for people who ask their device for reduced motion.

const RED = '#ff3b30', BLUE = '#3d7bff';
const T = { split: 2.4, splitEnd: 3.6, fadeEnd: 4.4, presenting: 3.9, title: 5.0, online: 5.9, staticAt: 7.3, end: 7.85 };

const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

export function shouldPlayIntro() {
  if (location.search.includes('nointro')) return false;
  if (location.search.includes('intro')) return true;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try { if (sessionStorage.getItem('hd.intro')) return false; } catch { /* storage blocked: play it */ }
  return true;
}

export function playIntro() {
  const root = document.getElementById('intro');
  const cv = document.getElementById('intro-canvas');
  const st = document.getElementById('intro-static');
  const ctx = cv.getContext('2d');
  const sctx = st.getContext('2d');
  const txt = { presenting: document.getElementById('intro-presenting'), title: document.getElementById('intro-title'), online: document.getElementById('intro-online') };
  try { sessionStorage.setItem('hd.intro', '1'); } catch { /* ignore */ }

  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    st.width = Math.max(32, Math.round(W / 8)); st.height = Math.max(18, Math.round(H / 8));
    st.style.width = '100%'; st.style.height = '100%';
  };
  resize();
  window.addEventListener('resize', resize);
  root.hidden = false;

  // Point on a ribbon: u = 0 at the bottom end, 1 at the head. s = 0 red, 1 blue.
  const arcPoint = (s, u) => {
    const R = Math.min(W * 0.34, H * 0.46);
    const gap = Math.min(W * 0.06, 70);
    const th = Math.PI + (u - 0.5) * 1.55;
    const x = W / 2 + gap + R * Math.cos(th);            // red: "(" on the left
    const y = H * 0.5 + R * Math.sin(th);
    return [s === 0 ? x : W - x, y];
  };
  const helixPoint = (s, u, t) => {
    const grow = ease(t / 2.2);
    const yb = H * 1.03, yh = H * (1.03 - 0.93 * grow);
    const y = lerp(yb, yh, u);
    const A = Math.min(W, H * 1.2) * (0.05 + 0.07 * grow);
    const ang = (yb - y) / H * Math.PI * 5 + t * 4.2 + s * Math.PI;
    return [W / 2 + A * Math.sin(ang), y, Math.cos(ang)];
  };

  const drawRibbons = (t) => {
    const m = ease((t - T.split) / (T.splitEnd - T.split));
    const alpha = 1 - ease((t - T.splitEnd) / (T.fadeEnd - T.splitEnd));
    if (alpha <= 0) return;
    const segs = [];
    const N = 90;
    for (let s = 0; s < 2; s++) {
      let prev = null;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const [hx, hy, depth] = helixPoint(s, u, Math.min(t, T.split + 0.6));
        const [ax, ay] = arcPoint(s, u);
        const p = [lerp(hx, ax, m), lerp(hy, ay, m), lerp(depth, 1, m)];
        if (prev) segs.push({ s, a: prev, b: p, d: (prev[2] + p[2]) / 2, u });
        prev = p;
      }
    }
    segs.sort((p, q) => p.d - q.d);        // the part of a ribbon at the back is drawn first
    ctx.lineCap = 'round';
    for (const g of segs) {
      const w = (7 + 8 * (g.d + 1) / 2) * Math.min(1, Math.min(W, H) / 600 + 0.4);
      const col = g.s === 0 ? RED : BLUE;
      ctx.globalAlpha = alpha * (0.55 + 0.45 * (g.d + 1) / 2);
      ctx.shadowColor = col; ctx.shadowBlur = 22;
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(g.a[0], g.a[1]); ctx.lineTo(g.b[0], g.b[1]); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  };

  const drawStatic = (k) => {                // k = 0..1: how far through the burst
    const w = st.width, h = st.height;
    const img = sctx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const r = Math.random();
      if (r < 0.5) { const v = 40 + Math.random() * 150; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; }          // grey snow
      else { img.data[i] = Math.random() * 255; img.data[i + 1] = Math.random() * 255; img.data[i + 2] = Math.random() * 255; } // random colour
      img.data[i + 3] = 255;
    }
    sctx.putImageData(img, 0, 0);
    st.style.opacity = String(0.55 + 0.35 * Math.sin(k * Math.PI));   // soft: never fully bright
  };

  return new Promise((resolve) => {
    let clock = 0, last = performance.now();   // our own clock: a slow frame can only move it 0.05 s, so a slow device still sees every step
    let shown = { presenting: false, title: false, online: false };
    let skipped = false, finished = false, lastNoise = 0;
    const show = (key, cls) => { txt[key].classList.add(cls); shown[key] = true; };

    const skip = () => { if (skipped) return; skipped = true; if (clock < T.staticAt) clock = T.staticAt; };
    const onKey = () => skip();
    root.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', onKey);

    const finish = () => {
      if (finished) return; finished = true;
      root.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', resize);
      root.style.transition = 'opacity .2s'; root.style.opacity = '0';
      setTimeout(() => { root.hidden = true; root.style.opacity = ''; root.style.transition = ''; resolve(); }, 220);
    };

    const frame = (now) => {
      if (finished) return;
      clock += Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
      const t = clock;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (t < T.fadeEnd) drawRibbons(t);
      if (!skipped) {
        if (t >= T.presenting && !shown.presenting) show('presenting', 'fadejig');
        if (t >= T.title && !shown.title) show('title', 'sweep');
        if (t >= T.online && !shown.online) show('online', 'fadejig');
      }
      if (t >= T.staticAt) {
        for (const k of Object.keys(txt)) { txt[k].classList.add('gone'); }
        if (now - lastNoise > 45) { drawStatic((t - T.staticAt) / (T.end - T.staticAt)); lastNoise = now; }
        if (t >= T.end) { finish(); return; }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
