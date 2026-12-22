"use strict";
/* ================= shared value history =================
   A daily job in this repository (.github/workflows/record-values.yml) saves FantasyCalc's prices for every common league
   format to the `data` branch. This reads the one file that matches the league, so a chart has a past on the first visit.
   Where the file cannot be had, the snapshots this browser keeps for itself carry on as before.
   File: { v: 1, dates: ['2026-01-05', …], p: { sleeperId: [value or null, one per date] } } */
const HISTORY_URL = 'https://raw.githubusercontent.com/coreyjohnsen/dynasty-helper/data/values/';
const SHIST = { key: null, state: 'none', d: null };
/** The file for a format, named the same way the job names it. */
function historyFile(dynasty, cfg) { return (dynasty ? 'd' : 'r') + '-q' + cfg.numQbs + '-t' + cfg.numTeams + '-p' + cfg.ppr + '.json'; }
/** The shared record for this league, or null. It holds FantasyCalc prices, so a blended league cannot use it. */
function sharedHistory() { return !usingBlend() && SHIST.key === historyFile(isDynasty(), S.cfg) && SHIST.state === 'ok' ? SHIST.d : null; }
/** Fetch the league's file once, then redraw whichever chart was waiting. */
function ensureSharedHistory() {
  const key = historyFile(isDynasty(), S.cfg);
  if (usingBlend() || (SHIST.key === key && SHIST.state !== 'fail')) return;
  if (SHIST.key === key && Date.now() - SHIST.at < 60000) return;             // it just failed; not again on every click
  SHIST.key = key; SHIST.state = 'busy'; SHIST.d = null; SHIST.at = Date.now();
  getJSON(HISTORY_URL + key, 1).then(j => {
    if (SHIST.key !== key) return;
    const ok = j && Array.isArray(j.dates) && j.dates.length && j.p;
    SHIST.d = ok ? j : null; SHIST.state = ok ? 'ok' : 'none';
  }, () => { if (SHIST.key === key) SHIST.state = 'fail'; }).then(() => {
    if (SHIST.key === key && SHIST.state === 'ok' && S.league && ['stock', 'player'].includes(S.view)) renderQuietly();
  });
}
/** One player's recorded prices: [{ d, v }], oldest first. */
function sharedPlayer(id) {
  const H = sharedHistory(), row = H && H.p[id]; if (!row) return [];
  const out = []; H.dates.forEach((d, i) => { if (typeof row[i] === 'number') out.push({ d, v: row[i], kind: 'shared' }); });
  return out;
}
/** Today's roster at each recorded day's prices, with today's pick values. Someone not priced yet that day counts at the first price he had. */
function sharedTeam(t) {
  const H = sharedHistory(); if (!H) return [];
  const rows = t.players.filter(p => (p.dv || 0) > 0).map(p => {
    const row = H.p[p.id] || []; let next = p.dv; const full = [];
    for (let i = H.dates.length - 1; i >= 0; i--) { if (typeof row[i] === 'number') next = row[i]; full[i] = next; }
    return full;
  });
  if (!rows.length) return [];
  return H.dates.map((d, i) => ({ d, v: Math.round(sum(rows.map(r => r[i])) + (t.pickCapital || 0)), kind: 'shared' }));
}
