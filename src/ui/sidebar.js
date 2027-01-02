// src/ui/sidebar.js
// The More button (top right of the Home screen) opens a sidebar over the whole page with every setting in it.
// It does not rebuild the settings: it MOVES the existing elements into the sidebar, so their buttons keep working.
import './sidebar.css';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

export function startSidebar() {
  const home = $('home'), btn = $('more-btn'), menu = $('more-menu');
  const shade = el('div', { id: 'sidebar-shade' });
  const side = el('aside', { id: 'sidebar' });
  side.innerHTML = '<div class="side-head"><h3>SETTINGS</h3><button class="btn small" id="side-close">&#10005; Close</button></div>'
    + '<div id="sidebar-body"><div class="side-section" id="side-game"></div><div class="side-section" id="side-values"><div class="optlabel">Game values</div></div></div>';
  document.body.append(shade, side);

  btn.className = 'btn small corner';
  document.body.appendChild(btn);
  menu.hidden = false;
  $('side-game').appendChild(menu);

  // The speed / arm / bot sliders live in the in-match Settings panel (used by Test mode). Borrow them while the sidebar is open.
  const values = $('settings-body'), valuesHome = values.parentNode, valuesNext = values.nextSibling;
  const reset = el('button', { className: 'btn small', textContent: 'Reset values' });
  reset.onclick = () => $('settings-reset').click();
  $('side-values').append(reset);

  const open = (v) => {
    document.body.classList.toggle('side-open', v);
    if (v) $('side-values').insertBefore(values, reset);
    else valuesHome.insertBefore(values, valuesNext);
  };
  btn.onclick = () => { btn.blur(); open(!document.body.classList.contains('side-open')); };
  shade.onclick = () => open(false);
  $('side-close').onclick = () => open(false);
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && document.body.classList.contains('side-open')) open(false); });
  menu.addEventListener('click', (e) => { if (e.target.closest('#mapping, #tut2, #training-btn')) open(false); });

  // Only on the Home screen: never during a match.
  const sync = () => {
    const onHome = !home.hidden;
    btn.hidden = !onHome;
    document.body.classList.toggle('on-home', onHome);
    if (!onHome) open(false);
  };
  new MutationObserver(sync).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  sync();
}
