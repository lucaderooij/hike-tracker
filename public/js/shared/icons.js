// GEGENEREERD door docs/design-system/tools/export-app.mjs — niet met de hand bewerken.
export const ICONS = {
  persoon: "<circle cx=\"12\" cy=\"8\" r=\"3.6\"/><path d=\"M5 20c.7-3.8 3.4-6 7-6s6.3 2.2 7 6\"/>",
  kaart: "<path d=\"M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z\"/><path d=\"M9 4v14M15 6v14\"/>",
  teams: "<circle cx=\"9\" cy=\"8\" r=\"3.2\"/><path d=\"M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5\"/><circle cx=\"17\" cy=\"9\" r=\"2.4\"/><path d=\"M16.5 14.2c2.3.2 4 1.7 4.5 4.3\"/>",
  bel: "<path d=\"M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z\"/><path d=\"M10 20.5a2.2 2.2 0 0 0 4 0\"/>",
  geluid: "<path d=\"M4 9.5h3.5L12 5.5v13l-4.5-4H4z\"/><path d=\"M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11\"/>",
  geluiduit: "<path d=\"M4 9.5h3.5L12 5.5v13l-4.5-4H4z\"/><path d=\"m16 9.5 5 5m0-5-5 5\"/>",
  locatie: "<path d=\"M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21Z\"/><circle cx=\"12\" cy=\"9.8\" r=\"2.4\"/>",
  klok: "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 7.5V12l3 2\"/>",
  signaal: "<path d=\"M2.5 9.5a14 14 0 0 1 19 0M5.5 12.8a9.5 9.5 0 0 1 13 0M8.6 16a5 5 0 0 1 6.8 0\"/><circle cx=\"12\" cy=\"19\" r=\"1\" fill=\"currentColor\"/>",
  wachtrij: "<path d=\"M7 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7 18.5Z\"/><path d=\"M12 15.5v-5m-2.2 2.2L12 10.5l2.2 2.2\"/>",
  richt: "<circle cx=\"12\" cy=\"12\" r=\"7\"/><circle cx=\"12\" cy=\"12\" r=\"2.2\"/><path d=\"M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3\"/>",
  sluit: "<path d=\"m6.5 6.5 11 11m0-11-11 11\"/>",
  vink: "<path d=\"m5 12.5 4.5 4.5L19 7.5\"/>",
  pauze: "<path d=\"M9 6v12M15 6v12\"/>",
  play: "<path d=\"M8 5.5v13l10-6.5z\"/>",
  vlag: "<path d=\"M5.5 21V4M5.5 4.5h11l-2.5 4 2.5 4h-11\"/>",
  instellingen: "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2 1.2M17.8 15.3l2 1.2M4.2 16.5l2-1.2M17.8 8.7l2-1.2\"/><circle cx=\"12\" cy=\"12\" r=\"6.6\"/>",
  archief: "<rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"4.5\" rx=\"1.5\"/><path d=\"M5 9v9.5c0 .8.7 1.5 1.5 1.5h11c.8 0 1.5-.7 1.5-1.5V9M10 13h4\"/>",
  export: "<path d=\"M12 4v11m-4-4 4 4 4-4M5 19.5h14\"/>",
  den: "<path d=\"M12 3 7.5 9.5h2.5L6.5 14h3L5.5 19h13l-4-5h3L14 9.5h2.5L12 3Z\"/><path d=\"M12 19v2.5\"/>",
  waarschuwing: "<path d=\"M12 4 2.8 19.5h18.4L12 4Z\"/><path d=\"M12 10v4.5\"/><circle cx=\"12\" cy=\"17\" r=\".9\" fill=\"currentColor\"/>",
  scherm: "<rect x=\"6.5\" y=\"2.5\" width=\"11\" height=\"19\" rx=\"2.5\"/><path d=\"M10.5 18.5h3\"/>",
  terug: "<path d=\"M14.5 5.5 8 12l6.5 6.5\"/>",
  menu: "<path d=\"M4.5 7h15M4.5 12h15M4.5 17h15\"/>",
  info: "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 11v5.5\"/><circle cx=\"12\" cy=\"7.8\" r=\".9\" fill=\"currentColor\"/>",
  bericht: "<path d=\"M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.5 3.5v-3.5a2 2 0 0 1-2-2z\"/><path d=\"M8.5 9.5h7M8.5 12.5h4.5\"/>",
  post: "<path d=\"M3 20.5 10.5 8l7.5 12.5M2 20.5h17\"/><path d=\"M10.5 20.5 8 16.5\"/><path d=\"M10.5 8V3.5l5 1.8-5 1.8\"/>",
};

export function icon(name, cls = '') {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${ICONS[name] ?? ''}</svg>`;
}
