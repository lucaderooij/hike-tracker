// Vult decoratieve placeholders met iconen, bos-illustraties en het logo. Idempotent.
import { icon } from './icons.js';
import { BOS, LOGO } from './bos.js';

export function decorate(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    if (el.dataset.decorated) continue;
    el.innerHTML = icon(el.dataset.icon);
    el.dataset.decorated = '1';
  }
  for (const el of root.querySelectorAll('[data-bos]')) {
    if (el.dataset.decorated || !BOS[el.dataset.bos]) continue;
    el.innerHTML = BOS[el.dataset.bos];
    el.dataset.decorated = '1';
  }
  for (const el of root.querySelectorAll('[data-logo]')) {
    if (el.dataset.decorated) continue;
    el.innerHTML = LOGO;
    el.dataset.decorated = '1';
  }
}
