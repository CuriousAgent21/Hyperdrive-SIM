// src/ui/offline.js
// The "Save for offline" button on the Home screen. NOTHING is saved unless the person presses it.
// Press it (once, with internet): the service worker (public/sw.js) downloads every game file into the browser,
// and afterwards the game opens with no internet. Press it again to remove the saved copy.
// It only works in the built game on https or localhost (not npm run dev).

export function startOffline() {
  const btn = document.getElementById('offline-btn');
  const msg = document.getElementById('offline-msg');
  const supported = import.meta.env.PROD && 'serviceWorker' in navigator && 'caches' in window;
  if (!supported) { btn.hidden = true; return; }

  const say = (text, label) => { msg.textContent = text; if (label) btn.textContent = label; };
  const SAVE = 'Save for offline (no internet)', REMOVE = 'Offline copy saved - tap to remove';

  const refresh = async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const saved = !!(reg && reg.active);
    btn.dataset.saved = saved ? '1' : '';
    say(saved ? 'The game is saved in this browser and opens without internet.' : '', saved ? REMOVE : SAVE);
  };

  btn.onclick = async () => {
    btn.disabled = true;
    try {
      if (btn.dataset.saved) {                       // remove
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.unregister();
        for (const k of await caches.keys()) if (k.startsWith('hyperdrive-')) await caches.delete(k);
        btn.dataset.saved = '';
        say('Offline copy removed.', SAVE);
      } else {                                       // save
        if (!navigator.onLine) throw new Error('offline');
        say('Saving the game files... keep this page open (about 20 MB).', 'Saving...');
        await navigator.serviceWorker.register('./sw.js');
        await navigator.serviceWorker.ready;         // resolves when the worker has downloaded and activated
        await refresh();
        say('Saved! Now it opens without internet. Use this same browser.', REMOVE);
      }
    } catch (e) {
      say(e.message === 'offline' ? 'You need internet for this one step: connect, then press the button again.' : 'Could not save the game for offline use.', SAVE);
    }
    btn.disabled = false;
  };
  refresh();
}
