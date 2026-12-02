/** Houdt het scherm aan; herclaimt na terugkeer naar de pagina. */
export function keepAwake() {
  let sentinel = null;
  const listeners = [];
  const emit = () => listeners.forEach((cb) => { try { cb(!!sentinel); } catch { /* negeren */ } });

  async function acquire() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || sentinel) return;
    try {
      sentinel = await navigator.wakeLock.request('screen');
      sentinel.addEventListener('release', () => { sentinel = null; emit(); });
      emit();
    } catch { sentinel = null; emit(); }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') acquire(); });
  acquire();
  return { acquire, active: () => !!sentinel, supported: () => 'wakeLock' in navigator, onChange(cb) { listeners.push(cb); } };
}
