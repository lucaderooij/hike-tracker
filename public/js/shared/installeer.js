// PWA: knop "Installeer als app" (Chrome, Edge en Android via beforeinstallprompt) en uitleg voor iPhone/iPad,
// waar Safari geen installeerprompt kent. Niets tonen als de app al geïnstalleerd draait.
const losseApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initInstalleer({ blok, knop, ios }) {
  if (!blok || losseApp()) return;
  let prompt = null;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    blok.hidden = false; knop.hidden = false;
  });
  addEventListener('appinstalled', () => { prompt = null; blok.hidden = true; });
  knop.addEventListener('click', async () => {
    if (!prompt) return;
    const p = prompt; prompt = null;
    knop.disabled = true;
    try { await p.prompt(); await p.userChoice; } catch { /* geannuleerd */ }
    knop.disabled = false; knop.hidden = true;
    blok.hidden = ios.hidden;
  });
  if (isIos()) { blok.hidden = false; ios.hidden = false; }
}
