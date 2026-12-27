// src/ui/phone.js - touch screens only: one Assist button, and one ☰ button for Menu and End game.
import './phone.css';

export function startPhoneLayout() {
  // Assist: one button that switches on and off (it clicks the two hidden buttons, so saving works as before)
  const group = document.getElementById('opt-easy');
  const on = group.querySelector('[data-v="on"]'), off = group.querySelector('[data-v="off"]');
  const toggle = Object.assign(document.createElement('button'), { id: 'assist-toggle', type: 'button' });
  group.appendChild(toggle);
  const sync = () => {
    const active = on.classList.contains('sel');
    toggle.textContent = active ? 'Assist on' : 'Assist off';
    toggle.classList.toggle('lit', active);
  };
  toggle.onclick = () => (on.classList.contains('sel') ? off : on).click();
  new MutationObserver(sync).observe(on, { attributes: true, attributeFilter: ['class'] });
  sync();

  // How to play sits next to Assist, on one row
  group.parentElement.appendChild(document.getElementById('tut1'));

  // Match: ☰ opens Menu and End game, so they no longer cover the scoreboard
  const burger = Object.assign(document.createElement('button'), { id: 'burger', className: 'btn small', type: 'button', textContent: '☰' });
  burger.setAttribute('aria-label', 'Menu and End game');
  document.body.appendChild(burger);
  const menuBtn = document.getElementById('menu-btn');
  const show = () => { burger.hidden = menuBtn.hidden; if (menuBtn.hidden) document.body.classList.remove('burger-open'); };
  new MutationObserver(show).observe(menuBtn, { attributes: true, attributeFilter: ['hidden'] });
  show();
  burger.onclick = () => { burger.blur(); document.body.classList.toggle('burger-open'); };
  for (const id of ['menu-btn', 'end-btn']) {
    document.getElementById(id).addEventListener('click', () => document.body.classList.remove('burger-open'));
  }
}
