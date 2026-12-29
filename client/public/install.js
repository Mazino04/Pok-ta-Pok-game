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
    button.onclick = async () => {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); // full screen hides the browser's own menu
      // A press can come just before the offer does, so give it a moment.
      if (!offer && 'onbeforeinstallprompt' in window) {
        button.disabled = true;
        await new Promise((done) => { arrived = done; setTimeout(done, 1500); });
        button.disabled = false;
      }
      const now = offer;
      offer = null; // an offer works once
      if (now) {
        try { await now.prompt(); return; } catch { /* already used by the browser's own banner: show the steps */ }
      }
      if (help.open) return;
      document.getElementById('installSteps').replaceChildren(...steps().map((step) => Object.assign(document.createElement('li'), { textContent: step })));
      help.showModal();
    };
  });
})();
