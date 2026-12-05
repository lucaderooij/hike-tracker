#!/usr/bin/env node
// Prestatiemeting /live (ronde 2 Taak 16, ontwikkeltool). Logt in als leiding, vraagt elke --elke-ms de /live van de actieve
// hike op en rapporteert de responstijd (p50/p95/max) per --rapport-s en aan het eind.
//
// Gebruik: node scripts/live-meting.js --url http://localhost:3020 --leiding-code X [--elke-ms 3000] [--duur-s 900] [--rapport-s 60]
const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const url = arg('--url')?.replace(/\/$/, '');
const code = arg('--leiding-code');
const elkeMs = Number(arg('--elke-ms', 3000));
const duurS = Number(arg('--duur-s', 900));
const rapportS = Number(arg('--rapport-s', 60));
if (!url || !code) { console.error('--url en --leiding-code zijn verplicht'); process.exit(1); }

const pct = (v, p) => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const regel = (v) => `n=${v.length} p50=${pct(v, 50).toFixed(0)} p95=${pct(v, 95).toFixed(0)} max=${Math.max(...v).toFixed(0)} ms`;

async function main() {
  const login = await fetch(`${url}/api/auth/leiding`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, name: 'Meting', phone: '0600000000' }) }).then((r) => r.json());
  const headers = { authorization: `Bearer ${login.token}` };
  const hike = (await fetch(`${url}/api/hikes`, { headers }).then((r) => r.json())).find((h) => h.status === 'active');
  if (!hike) throw new Error('geen actieve hike');
  const alle = []; let blok = []; let fouten = 0; let teams = 0;
  const eind = Date.now() + duurS * 1000; let volgendRapport = Date.now() + rapportS * 1000;
  while (Date.now() < eind) {
    const t0 = performance.now();
    try {
      const r = await fetch(`${url}/api/hikes/${hike.id}/live`, { headers });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      teams = body.teams.length;
      const ms = performance.now() - t0; alle.push(ms); blok.push(ms);
    } catch (e) { fouten++; console.error(`[live] fout: ${e.message}`); }
    if (Date.now() >= volgendRapport) {
      console.log(`[live] laatste ${rapportS} s: ${regel(blok)} (${teams} teams)`);
      blok = []; volgendRapport += rapportS * 1000;
    }
    await new Promise((r) => setTimeout(r, Math.max(0, elkeMs - (performance.now() - t0))));
  }
  console.log(`[live] totaal: ${regel(alle)}, fouten ${fouten}, ${teams} teams`);
}
main().catch((e) => { console.error(`[fout] ${e.message}`); process.exit(1); });
