// Installing the game. Kept apart from the game's own code and loaded first, so it works while the game is
// still loading, and on phones where the 3D view fails.
(() => {
  const agent = navigator.userAgent, apple = 'standalone' in navigator; // only iPhones and iPads have this
  const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || !!navigator.standalone;
  let offer = null, arrived = () => {};

  if (location.port !== '5173') navigator.serviceWorker?.register('/sw.js').catch(() => {}); // only exists on secure addresses, and would get in the way of the live-reloading client

  // Chrome's offer often comes before the page is complete. It is not cancelled, so Chrome may show its own banner too.
  addEventListener('beforeinstallprompt', (e) => { offer = e; arrived(); });

  function steps() {
    const last = 'Open Pok ta Pok from its new icon.', toHome = 'Choose "Add to Home Screen", then "Add".';
    if (!isSecureContext) return ['Open the game at its https address. Phones only install apps from there.'];
    if (/; wv\)|FBAN|FBAV|Instagram|WhatsApp/.test(agent)) return [`Open ${location.host} in ${apple ? 'Safari' : 'Chrome'}. This app's own browser cannot install games.`, 'Press Install there.'];
    if (apple) return ['Tap the Share button, a square with an arrow pointing up.', toHome, last];
    if (/SamsungBrowser/.test(agent)) return ['Tap the menu, the three lines at the bottom.', 'Choose "Add page to", then "App screen" or "Home screen".', last];
    if (/Android/.test(agent)) return [`Tap the menu, the three dots ${/Firefox/.test(agent) ? 'beside the address' : 'at the top right'}.`, 'Choose "Install app" or "Add to Home screen", then "Install".', `${last} If the menu says "Open Pok ta Pok", it is installed already.`];
    if (/Mac/.test(agent) && !/Chrome/.test(agent)) return ['In Safari, open the File menu.', 'Choose "Add to Dock".'];
    return ['Open the game in Chrome or Edge.', 'Click the install icon at the right end of the address bar.'];
  }

  addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('install'), help = document.getElementById('installHelp');
    button.hidden = installed;
    addEventListener('appinstalled', () => { button.hidden = true; });
    const list = document.getElementById('installSteps'), close = help.querySelector('form');
    const say = (lines) => list.replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));

    // Chrome only makes its offer once someone has tapped the page and looked at it for about 30 seconds in all.
    // The window waits for that, and then shows a button that installs.
    const note = Object.assign(document.createElement('p'), { textContent: 'Or keep this open. An "Install now" button can appear here after about 30 seconds.' });
    const go = Object.assign(document.createElement('button'), { type: 'button', className: 'primary', textContent: 'Install now' });
    note.setAttribute('role', 'status');
    note.style.margin = '.8rem 0';
    go.style.margin = '.8rem 0';
    close.before(note, go);
    const refresh = () => { go.hidden = !offer; note.hidden = !!offer || !('onbeforeinstallprompt' in window); };
    arrived = refresh;

    async function install() {
      const now = offer;
      offer = null; // an offer works once
      refresh();
      try { await now.prompt(); if (help.open) help.close(); return true; } catch { return false; } // already used by the browser's own banner
    }
    go.onclick = install;
    button.onclick = async () => {
      if (offer && await install()) return;
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); // full screen hides the browser's own menu
      const have = await navigator.getInstalledRelatedApps?.().catch(() => []) ?? [];
      say(have.length ? ['Pok ta Pok is already on this phone. Look for its icon in your list of apps.', 'To install it again, remove that one first, then reload this page.'] : steps());
      refresh();
      if (have.length) note.hidden = true;
      if (!help.open) help.showModal();
    };
  });
})();
