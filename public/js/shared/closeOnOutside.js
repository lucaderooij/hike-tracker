/**
 * Sluit een open <details> bij een tik/klik erbuiten (ook op de Leaflet-kaart) en bij Escape.
 * Luistert in de capture-fase zodat kaarthandlers de tik niet kunnen opslokken; de tik wordt niet geblokkeerd.
 * @param {HTMLDetailsElement} detailsEl
 * @returns {() => void} opruimfunctie
 */
export function closeOnOutside(detailsEl) {
  const onPointer = (e) => {
    if (detailsEl.open && !detailsEl.contains(e.target)) detailsEl.open = false;
  };
  const onKey = (e) => {
    if (e.key !== 'Escape' || !detailsEl.open) return;
    const hadFocus = detailsEl.contains(document.activeElement);
    detailsEl.open = false;
    if (hadFocus) detailsEl.querySelector('summary')?.focus();
  };
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey);
  return () => {
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey);
  };
}
