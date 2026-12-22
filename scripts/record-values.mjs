/* Saves today's FantasyCalc prices for every league format the site supports, so its charts have a past to draw.
   Run daily by .github/workflows/record-values.yml, against a checkout of the `data` branch:

     node scripts/record-values.mjs <folder>

   One file per format, <folder>/values/<d|r>-q<QBs>-t<teams>-p<ppr>.json:
     { v: 1, dates: ['2026-01-05', …], p: { sleeperId: [value or null, one per date] } }
   Every price list is downloaded and checked before anything is written: if one is missing or looks wrong, nothing is
   saved that day and the run fails, so a bad download never reaches a chart. */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FORMATS = [];
for (const dynasty of [true, false]) for (const q of [1, 2]) for (const t of [8, 10, 12, 14, 16]) for (const p of [0, 0.5, 1])
  FORMATS.push({ dynasty, q, t, p, file: `${dynasty ? 'd' : 'r'}-q${q}-t${t}-p${p}.json` });
export const urlFor = (f) => `https://api.fantasycalc.com/values/current?isDynasty=${f.dynasty}&numQbs=${f.q}&numTeams=${f.t}&ppr=${f.p}&includeAdp=false`;

const MIN_PLAYERS = 150;       // a real list prices several hundred (redraft lists are the shorter ones)
const DAILY_FOR = 180;         // days kept one by one; older than this, one day a week is enough for a chart

/** { sleeperId: value } from one of FantasyCalc's lists. Picks have no Sleeper ID and are left out. */
export function pricesFrom(list) {
  const out = {};
  if (Array.isArray(list)) for (const r of list) {
    const id = r && r.player && r.player.sleeperId;
    if (id && /^\d+$/.test(String(id)) && Number.isFinite(r.value) && r.value > 0) out[id] = Math.round(r.value);
  }
  return out;
}
/** Why a day's prices should not be trusted, or null. `prev` is the format's file so far, or null. */
export function problemWith(prices, prev) {
  const ids = Object.keys(prices);
  if (ids.length < MIN_PLAYERS) return `only ${ids.length} priced players`;
  if (!prev || !prev.dates.length) return null;
  const last = prev.dates.length - 1, before = Object.keys(prev.p).filter(id => typeof prev.p[id][last] === 'number');
  // compare the players who matter: the tail of the list comes and goes
  const top = before.sort((a, b) => prev.p[b][last] - prev.p[a][last]).slice(0, 100), still = top.filter(id => prices[id]);
  if (still.length < top.length * 0.8) return `${top.length - still.length} of yesterday's top ${top.length} players are missing`;
  const ratios = still.map(id => prices[id] / prev.p[id][last]).sort((a, b) => a - b), mid = ratios[Math.floor(ratios.length / 2)];
  if (mid < 0.5 || mid > 2) return `the typical price moved by a factor of ${mid.toFixed(2)}`;
  return null;
}
/** The format's file with a day added. The same day twice replaces the first, so a second run is harmless. */
export function addDay(prev, day, prices) {
  const dates = prev ? prev.dates.slice() : [], p = {};
  if (prev) for (const id in prev.p) p[id] = prev.p[id].slice();
  let at = dates.indexOf(day);
  if (at < 0) { if (dates.length && day < dates[dates.length - 1]) throw new Error(`${day} is before the last day on file`); at = dates.length; dates.push(day); }
  for (const id in p) p[id][at] = null;
  for (const id in prices) { p[id] = p[id] || Array(dates.length).fill(null); p[id][at] = prices[id]; }
  return thin({ v: 1, dates, p }, day);
}
/** Beyond DAILY_FOR days, keep the first recorded day of each week. Players left with no price at all are dropped. */
export function thin(file, today) {
  const cut = Date.parse(today) - DAILY_FOR * 864e5, seen = new Set(), keep = [];
  file.dates.forEach((d, i) => {
    const t = Date.parse(d); if (t >= cut) return keep.push(i);
    const week = Math.floor(t / 864e5 / 7); if (!seen.has(week)) { seen.add(week); keep.push(i); }
  });
  const p = {};
  for (const id in file.p) { const row = keep.map(i => file.p[id][i] ?? null); if (row.some(v => v !== null)) p[id] = row; }
  return { v: 1, dates: keep.map(i => file.dates[i]), p };
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));
async function download(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { if (i >= tries) throw new Error(`${url}: ${e.message}`); await wait(4000 * i); }
  }
}
/** Download, check, then write. `get` and `pause` are there for the tests. */
export async function record(folder, day, { get = download, pause = 1000, log = console.log } = {}) {
  const dir = join(folder, 'values'), out = [], bad = [];
  for (const f of FORMATS) {
    const path = join(dir, f.file), prev = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
    const prices = pricesFrom(await get(urlFor(f))), why = problemWith(prices, prev);
    if (why) bad.push(`${f.file}: ${why}`); else out.push([path, addDay(prev, day, prices)]);
    if (pause) await wait(pause);
  }
  if (bad.length) throw new Error('Nothing saved. These price lists look wrong:\n  ' + bad.join('\n  '));
  mkdirSync(dir, { recursive: true });
  for (const [path, file] of out) writeFileSync(path, JSON.stringify(file) + '\n');
  log(`Saved ${day} for ${out.length} league formats; ${out[0][1].dates.length} day(s) on file.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2]; if (!folder) { console.error('Usage: node scripts/record-values.mjs <folder>'); process.exit(2); }
  record(folder, new Date().toISOString().slice(0, 10)).catch(e => { console.error(e.message); process.exit(1); });
}
