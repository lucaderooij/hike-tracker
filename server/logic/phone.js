/**
 * Normaliseert een telefoonnummer naar E.164 ('+31612345678') of null.
 * NL: 06…/0xx… (10 cijfers), +31…/0031… (9 cijfers na 31). Internationaal: + of 00, 8–15 cijfers.
 */
export function normalizePhone(str) {
  if (typeof str !== 'string') return null;
  const s = str.replace(/[\s\-.()/]/g, '');
  let digits;
  if (/^\+\d+$/.test(s)) digits = s.slice(1);
  else if (/^00\d+$/.test(s)) digits = s.slice(2);
  else if (/^0\d{9}$/.test(s)) digits = `31${s.slice(1)}`;
  else return null;
  if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) return null;
  if (digits.startsWith('31') && digits.length !== 11) return null;
  return `+${digits}`;
}
