"use strict";
/* ================= 10. START / SIT ================= */

/* ================= Start / Sit: several projection sources, one confidence =================
   Four independent readings of the same week, each in this league's own scoring:
     Sleeper   the Rotowire weekly lines the rest of the app already uses
     ESPN      ESPN's fantasy projections (fetched live; scaled to this league's scoring)
     Last 3    the average of his last three games with a recorded score (injured, bye
               and inactive weeks are skipped)
     Market    the model built from the market price / positional rank
   The sources are blended into one number per player, by weight. Each slot then gets a tier: Must start, Strong start, Lean or Toss-up. The tier is
   how likely that number has the right man (ssCallSure in lineup-sim.js), which is a different
   thing from how often he outscores the other in a single week. When Sleeper and ESPN would
   start different men it is a Lean at most, and one of the top few at his position this season
   (seasonForm: real scores first, trade value never) is a must whenever he plays, unless the man behind him is too. */
const PSRC_LIST = [
  { id: 'sleeper', label: 'Sleeper (Rotowire)', short: 'Sleeper', kind: 'ext', w: 3 },
  { id: 'espn', label: 'ESPN', short: 'ESPN', kind: 'ext', w: 3 },
  { id: 'form', label: 'Last 3 healthy games', short: 'Last 3', kind: 'form', w: .5 },
  { id: 'market', label: 'Market model', short: 'Market', kind: 'model', w: .25 }
];
/* Projections are somebody's actual forecast for this week; Last 3 and Market are our own derivations from
   past scores and trade value, so they count for less. Three games are mostly luck: over 2024 and 2025 giving them about
   7% of the blend picked the better man slightly more often than the projection alone, and 20% picked worse. */
const PSRC = { data: {}, status: {}, pending: {}, espnMap: null, espnScale: {} };
PSRC_LIST.forEach(x => { PSRC.status[x.id] = { state: 'idle', msg: '', n: 0 }; });
let _psrcTimer = null;
function psrcChanged() {
  clearTimeout(_psrcTimer);
  _psrcTimer = setTimeout(() => { if (S.view === 'lineup') render(); }, 140);
}
function psrcSet(id, state, msg, n, quiet) {
  PSRC.status[id] = { state, msg: msg || '', n: n || 0 };
  if (!quiet) psrcChanged();
}

/** What one source says for one player in one week, before injuries (null = it has no number for him). */
function psrcRaw(id, p, wk) {
  if (!p) return null;
  if (id === 'sleeper') { const r = p.wk && p.wk[wk]; return r ? r.p : null; }
  if (id === 'market') return POS4.includes(p.pos) && !p.unranked && p.ppgHealthy > 0 ? p.ppgHealthy : null;
  if (id === 'form') return psrcForm(p, wk).mean;
  const m = PSRC.data[id] && PSRC.data[id][wk];
  if (!m) return null;
  const v = m.get(p.id);
  return v === undefined ? null : v;
}
/** The same, as the app plays it: nothing on a bye, and scaled by the chance he is healthy to play. */
/** Has this source's feed for the week actually arrived? Without that, "no number" would just mean "not asked yet". */
let _sleeperWk = { ref: null };
function psrcLoadedFor(id, wk) {
  if (id === 'espn') return !!(PSRC.data.espn && PSRC.data.espn[wk]);
  if (id !== 'sleeper') return false;
  if (_sleeperWk.ref !== S.wproj) _sleeperWk = { ref: S.wproj };   // a data refresh starts the cache over
  if (_sleeperWk[wk] === undefined) _sleeperWk[wk] = Object.values(S.index || {}).some(p => p.wk && p.wk[wk]);
  return _sleeperWk[wk];
}
/** Not expected to play: the injury report says so, unless the manager has overridden it for that week. */
function ruledOutAuto(p, wk) {
  if (!p) return false;
  // listed questionable/doubtful and the projection sources that have loaded either put him at zero or carry no
  // line for him at all (a player expected to miss the game is dropped from the weekly feeds): they are saying he is not playing
  if ((p.injury === 'Questionable' || p.injury === 'Doubtful') && wk <= injCurrentWeek()) {
    const loaded = ['sleeper', 'espn'].filter(id => psrcLoadedFor(id, wk));
    if (loaded.length && loaded.every(id => { const v = psrcRaw(id, p, wk); return v === null || v <= 0; })) return true;
  }
  if (p.inj) return availability(p, wk) < 0.1;
  return OUT_TAGS.includes(p.injury) && wk <= injCurrentWeek();
}
function ruledOut(p, wk) {
  const o = (LS.get('ssout', {}) || {})[wk + ':' + p.id];
  return o === 1 ? true : o === 0 ? false : ruledOutAuto(p, wk);
}
function setRuledOut(p, wk, on) {
  const m = LS.get('ssout', {}) || {}, k = wk + ':' + p.id;
  if (on === ruledOutAuto(p, wk)) delete m[k]; else m[k] = on ? 1 : 0;
  LS.set('ssout', m);
}
function psrcPts(id, p, wk) {
  if (!p) return null;
  if (onBye(p, wk) || ruledOut(p, wk)) return 0;
  const v = psrcRaw(id, p, wk);
  if (v === null) return null;
  return v * (p.inj ? availability(p, wk) : 1);
}
/** Every source's number for a player, and their weighted blend. */
function psrcAll(p, wk) {
  const per = {};
  PSRC_LIST.forEach(x => { per[x.id] = psrcPts(x.id, p, wk); });
  const have = PSRC_LIST.filter(x => per[x.id] !== null);
  const W = sum(have.map(x => x.w));
  return { per, cons: have.length ? sum(have.map(x => per[x.id] * x.w)) / W : null, n: have.length };
}
/** The consensus the lineup is built from; with no source at all, the app's usual weekly number. */
function consensusPts(p, wk) {
  const a = psrcAll(p, wk);
  return a.cons !== null ? a.cons : pw(p, wk);
}

/* ---- last three healthy games ---- */
function psrcActuals(p, wk) {
  const out = [];
  for (let w = Math.min(S.lastWeek, wk - 1); w >= 1 && out.length < 3; w--) {
    let v = null;
    const m = (S.matchups[w] || []).find(x => x.players_points && x.players_points[p.id] !== undefined);
    if (m) v = m.players_points[p.id];
    else if (WSTATS.pts[w] && WSTATS.pts[w][p.id] !== undefined) v = WSTATS.pts[w][p.id];
    if (v !== null && v !== 0) out.push({ week: w, pts: v });     // a recorded, non-zero score means he played
  }
  return out;
}
function psrcForm(p, wk) {
  const g = psrcActuals(p, wk);
  return { mean: g.length ? mean(g.map(x => x.pts)) : null, games: g };
}
async function psrcLoadForm(wk, players) {
  if (!S.lastWeek) { psrcSet('form', 'off', 'No games have been played yet this season.'); return; }
  const need = [];
  for (let w = 1; w <= Math.min(S.lastWeek, wk - 1); w++) {
    const rows = S.matchups[w] || [];
    if (!WSTATS.state[w] && players.some(p => !rows.some(m => m.players_points && m.players_points[p.id] !== undefined))) need.push(w);
  }
  if (need.length) { psrcSet('form', 'loading', 'Loading past weeks...'); await Promise.all(need.map(loadWeekStats)); }
  const n = players.filter(p => psrcForm(p, wk).games.length).length;
  psrcSet('form', n ? 'ok' : 'off', n ? n + ' of ' + players.length + ' players have a recent scored game' : 'No recent scored games were found.', n);
}

/* ---- ESPN ---- */
/* ESPN's own team and position numbering, for matching a player Sleeper has no ESPN id for. */
const ESPN_TEAM = { 1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU' };
const ESPN_POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'DEF' };
const SLEEPER_TEAM_ALIAS = { WSH: 'WAS', JAC: 'JAX', LA: 'LAR', OAK: 'LV' };
/** The Sleeper player an ESPN row is: by ESPN id when Sleeper has one, otherwise by name + position (+ team to tell namesakes apart). */
function espnMatch(pl, eid) {
  if (!PSRC.espnMap) {
    PSRC.espnMap = new Map(); PSRC.espnNames = new Map();
    for (const id in S.players) {
      const sp = S.players[id]; if (!sp) continue;
      if (sp.e) PSRC.espnMap.set(String(sp.e), id);
      if (sp.p === 'DEF') continue;
      const k = normName(sp.n) + '|' + sp.p;
      if (!PSRC.espnNames.has(k)) PSRC.espnNames.set(k, []);
      PSRC.espnNames.get(k).push(id);
    }
  }
  if (PSRC.espnMap.has(eid)) return PSRC.espnMap.get(eid);
  const pos = ESPN_POS[pl.defaultPositionId], team = ESPN_TEAM[pl.proTeamId];
  if (!pos) return null;
  if (pos === 'DEF') return team && S.players[team] ? team : null;
  const c = PSRC.espnNames.get(normName(pl.fullName || ((pl.firstName || '') + ' ' + (pl.lastName || ''))) + '|' + pos) || [];
  if (c.length === 1) return c[0];
  const same = c.filter(id => { const t = S.players[id].t; return t && (SLEEPER_TEAM_ALIAS[t] || t) === team; });
  return same.length === 1 ? same[0] : null;
}
function espnParse(j, wk) {
  const list = Array.isArray(j) ? j : (j && (j.players || (j.data && j.data.players))) || [];
  const raw = new Map(), noLine = [];
  let unmatched = 0;
  for (const e of list) {
    const pl = (e && e.player) || e || {};
    const eid = String(e && e.id !== undefined ? e.id : pl.id);
    const sid = espnMatch(pl, eid);
    if (!sid) { unmatched++; continue; }
    const stats = pl.stats || [];
    // ESPN sends last season's lines along with this one's, often first, so the year has to match as well as the week
    const mine = stats.filter(x => x.statSourceId === 1 && x.scoringPeriodId === wk && (x.seasonId === undefined || +x.seasonId === +S.season));
    const s1 = mine.find(x => x.statSplitTypeId === undefined || x.statSplitTypeId === 1) || mine[0];
    if (!s1) { noLine.push(sid); continue; }
    const v = typeof s1.appliedTotal === 'number' ? s1.appliedTotal : null;
    if (v !== null && isFinite(v)) raw.set(sid, v);
  }
  // ESPN scores with its own default league rules, not this one's. Line it up with this league's scale by
  // position (the median ratio against Sleeper's lines), so a running back and a receiver are comparable.
  const byPos = {};
  raw.forEach((v, id) => {
    const p = S.index[id], sv = p && p.wk && p.wk[wk] ? p.wk[wk].p : 0;
    if (p && v > 3 && sv > 3) (byPos[p.pos] = byPos[p.pos] || []).push(v / sv);
  });
  const scale = {};
  for (const pos in byPos) {
    const a = byPos[pos].sort((x, y) => x - y);
    if (a.length >= 8) { const m = a[a.length >> 1]; if (m < 0.93 || m > 1.07) scale[pos] = clamp(m, 0.5, 2); }
  }
  PSRC.espnScale = scale;
  PSRC.espnDiag = { returned: list.length, unmatched, withLine: raw.size, noLine: noLine.length };
  (PSRC.espnNoLine = PSRC.espnNoLine || {})[wk] = new Set(noLine);
  const out = new Map();
  raw.forEach((v, id) => { const p = S.index[id]; out.set(id, v / ((p && scale[p.pos]) || 1)); });
  return out;
}
/** Why ESPN has no number for him, in words. */
function espnWhy(p, wk) {
  const sp = S.players[p.id]; if (!(sp && sp.e)) return 'Sleeper has no ESPN id for him and ESPN has nobody under his name, so its numbers cannot be matched to him';
  if (!PSRC.data.espn || !PSRC.data.espn[wk]) return 'ESPN has not loaded';
  if (PSRC.espnNoLine && PSRC.espnNoLine[wk] && PSRC.espnNoLine[wk].has(p.id)) return 'ESPN lists him but has no projection for week ' + wk;
  return 'ESPN did not return him at all this week (inactive, unprojected, or outside its most-owned list)';
}
async function psrcLoadEspn(wk) {
  if (demoOn()) return psrcSet('espn', 'off', 'not used in the demo league');
  psrcSet('espn', 'loading', 'Asking ESPN...', 0, true);
  try {
    const season = S.season, ck = 'psrc:espn3:' + S.leagueId + ':' + season + ':' + wk;   // saved in this league's scoring
    let map = null;
    const rec = await idbGet(ck);
    if (rec && rec.d && isFresh(rec.t, 6 * 3600 * 1000)) { map = new Map(rec.d); (PSRC.espnNoLine = PSRC.espnNoLine || {})[wk] = new Set(rec.nl || []); }
    if (!map) {
      const filter = JSON.stringify({ players: { filterSlotIds: { value: [0, 2, 4, 6, 16, 17, 23] }, limit: 1500, offset: 0, filterStatsForSourceIds: { value: [1] }, filterStatsForSplitTypeIds: { value: [1] }, sortPercOwned: { sortPriority: 1, sortAsc: false } } });
      let j = null, err = null;
      for (const host of ['https://lm-api-reads.fantasy.espn.com', 'https://fantasy.espn.com']) {
        try {
          const r = await fetch(`${host}/apis/v3/games/ffl/seasons/${season}/segments/0/leaguedefaults/3?scoringPeriodId=${wk}&view=kona_player_info`, { headers: { 'x-fantasy-filter': filter }, cache: 'no-store' });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          j = await r.json(); break;
        } catch (e) { err = e; }
      }
      if (!j) throw err || new Error('no response');
      map = espnParse(j, wk);
      if (!map.size) throw new Error('the response had no projections for week ' + wk);
      idbSet(ck, { t: Date.now(), d: Array.from(map), nl: Array.from(PSRC.espnNoLine[wk] || []) });
    }
    (PSRC.data.espn = PSRC.data.espn || {})[wk] = map;
    const sc = Object.keys(PSRC.espnScale).map(k => k + ' ×' + fmt(1 / PSRC.espnScale[k], 2)).join(', ');
    psrcSet('espn', 'ok', map.size + ' players' + (PSRC.espnDiag ? ' (of ' + PSRC.espnDiag.returned + ' ESPN returned' + (PSRC.espnDiag.unmatched ? '; ' + PSRC.espnDiag.unmatched + ' could not be matched to a Sleeper player' : '') + ')' : '') + (sc ? ' · scaled to this league\'s scoring (' + sc + ')' : ''), map.size);
  } catch (e) {
    const blocked = e && /Failed to fetch|NetworkError|Load failed|TypeError/i.test(String(e.message || e) + String(e));
    psrcSet('espn', 'fail', blocked ? 'ESPN did not answer. The browser blocked the request or ESPN is unreachable.' : 'ESPN: ' + (e && e.message || e));
  }
}

/** Start whatever each source still needs for this week; each runs once and redraws the page as it lands. */
function psrcKick(wk, players) {
  const once = (k, fn) => { if (PSRC.pending[k]) return; PSRC.pending[k] = true; fn(); };
  once('espn:' + wk, () => psrcLoadEspn(wk));
  once('form:' + wk + ':' + players.length, () => psrcLoadForm(wk, players));
  PSRC.status.sleeper = { state: S.wproj && Object.keys(S.wproj).length ? 'ok' : 'off', msg: S.wproj ? 'Rotowire weekly lines via Sleeper' : 'no weekly lines loaded', n: 0 };
  PSRC.status.market = { state: 'ok', msg: 'built from each player\'s market rank and this league\'s scoring', n: 0 };
}

/* ---- confidence ---- */
/** A slot's candidates side by side: what each source says (`rows`), whom it would pick (`leader`; a near tie backs nobody), and
 *  the scores a week might bring (`dists`, `sim`). */
function psrcConfidence(cands, wk) {
  const rows = cands.map(p => psrcAll(p, wk));
  const dists = cands.map((p, i) => ssDist(p, wk, rows[i]));
  const sim = ssSlotOdds(cands, dists, cands.map(p => p.id).join('+') + '@' + wk);
  // sources that have a number for every candidate can say who they would pick
  const leader = {};
  PSRC_LIST.filter(x => rows.every(r => r.per[x.id] !== null)).forEach(x => {
    const vals = rows.map(r => r.per[x.id]), top = Math.max(...vals), i = vals.indexOf(top);
    if (top - Math.max(...vals.filter((_, k) => k !== i)) > 0.05) leader[x.id] = i;
  });
  return { rows, leader, dists, sim };
}
/* ---- the players nobody benches ---- */
/** One of the top few starts unless someone else projects this many points more. Kept small: in close calls over 2024 and 2025
 *  the man with the better season did no better than the projections said. */
const STAR_HOLD = 2;
/** How many projected games are mixed in with the real ones: his own scoring is 40% of the number after four games and 70% after
 *  fourteen. On 2024 and 2025 the season average alone picked clearly worse players for the weeks to come; this mix did not. */
const SEASON_MIX = 6;
/** How many men the league starts at a position, not counting flex spots. */
function startedAt(pos) { return (S.teams || []).length * (S.cfg.rosterPositions || []).filter(x => x === pos || (pos === 'QB' && x === 'SUPER_FLEX')).length; }
/** Every score of the season before `wk`: { by: id -> [{ week, pts }], line: week -> position -> what the last starter scored }. A
 *  recorded score of anything but zero means he played. Scores of men nobody rostered come from the raw stats, once loaded. */
let _seasonLog = { key: null, val: null };
function seasonLog(wk) {
  const end = Math.min(S.lastWeek || 0, wk - 1), key = [S.leagueId, end, Object.keys(WSTATS.state).filter(w => WSTATS.state[w] === 'ok').join()].join('|');
  if (_seasonLog.key === key && _seasonLog.ref === S.matchups && _seasonLog.idx === S.index) return _seasonLog.val;
  const by = {}, line = {};
  for (let w = 1; w <= end; w++) {
    const all = Object.assign({}, WSTATS.pts[w]); ((S.matchups || {})[w] || []).forEach(m => Object.assign(all, m.players_points));
    const at = {}; POS4.forEach(p => { at[p] = []; });
    for (const id in all) { const p = S.index[id], v = all[id]; if (!p || !at[p.pos] || !v) continue; (by[id] = by[id] || []).push({ week: w, pts: v }); at[p.pos].push(v); }
    line[w] = {}; POS4.forEach(p => { at[p].sort((a, b) => b - a); line[w][p] = at[p][Math.min(startedAt(p), at[p].length) - 1]; });
  }
  _seasonLog = { key, ref: S.matchups, idx: S.index, val: { by, line } };
  return _seasonLog.val;
}
/** A player's season before `wk`: games, average, how often he scored like a starter, and the `score` the top few are ranked by.
 *  Trade value plays no part. null when there is too little to go on: from the fourth week he must have played 40% of the weeks. */
function seasonForm(p, wk) {
  const { by, line } = seasonLog(wk), g = by[p.id] || [], done = Math.min(S.lastWeek || 0, wk - 1), n = g.length;
  if (done >= 3 && n < Math.max(2, done * .4)) return null;
  const said = []; for (let w = wk; w >= 1 && said.length < 3; w--) if (p.wk && p.wk[w] && p.wk[w].p > 0) said.push(p.wk[w].p);
  const proj = done >= 3 && said.length ? mean(said) : p.ppg || 0, tot = sum(g.map(x => x.pts)), good = g.filter(x => x.pts >= line[x.week][p.pos]).length;
  // a man who starts every week is worth up to a tenth more than his points, one who never does a tenth less
  return { games: n, avg: n ? tot / n : 0, good, score: (tot + SEASON_MIX * proj) / (n + SEASON_MIX) * (n ? .9 + .2 * good / n : 1) };
}
/** id -> his place at his position this season, for the top few: a quarter of the men this league starts there, but never fewer
 *  than 5 or more than 8. A man more likely to miss `wk` than play is left out, and nobody moves up for it. */
function starRanks(wk) {
  const out = new Map();
  POS4.forEach(pos => {
    const started = startedAt(pos); if (!started) return;
    const l = []; Object.values(S.index).forEach(p => { const f = p.pos === pos ? seasonForm(p, wk) : null; if (f && f.score > 0) l.push([p, f.score]); });
    l.sort((a, b) => b[1] - a[1]).slice(0, clamp(Math.round(started / 4), 5, 8)).forEach(([p], i) => { if (availability(p, wk) >= .5) out.set(p.id, i + 1); });
  });
  return out;
}
/** Fetch the past weeks in which someone near the top of his position was on nobody's roster, so his early games count too. */
function starsLoad(wk) {
  const done = Math.min(S.lastWeek || 0, wk - 1); if (done < 1 || PSRC.pending['season:' + done]) return;
  PSRC.pending['season:' + done] = true;
  const near = POS4.flatMap(pos => Object.values(S.index).filter(p => p.pos === pos && p.team && (p.ppg || p.ppgHealthy)).sort((a, b) => (b.ppg || b.ppgHealthy) - (a.ppg || a.ppgHealthy)).slice(0, startedAt(pos)));
  const need = []; for (let w = 1; w <= done; w++) if (!WSTATS.state[w] && near.some(p => !(S.matchups[w] || []).some(m => m.players_points && m.players_points[p.id] !== undefined))) need.push(w);
  if (need.length) Promise.all(need.map(loadWeekStats)).then(ok => { if (ok.some(Boolean) && (S.view === 'lineup' || S.view === 'home')) render(); });
}
/** `val` with the stars held in place. For choosing who starts, never for showing points. */
function starHeld(val, stars) { return p => { const v = val(p); return v > .05 && stars.has(p.id) ? v + STAR_HOLD : v; }; }

/* ---- the tiers ---- */
const CALL_WORDS = { must: 'Must start', strong: 'Strong start', lean: 'Lean', toss: 'Toss-up', solo: 'Only option', swap: 'Change it', locked: 'Locked in' };
const CALL_STEPS = { must: 4, strong: 3, lean: 2, toss: 1 };
/** The tier for a man who is `sure` (0 to 1) to be the better start. When the two projections are `split` over who to start, even a
 *  good lead is only a Lean: over 2024 and 2025 such leads of two points or more delivered about half of what they promised. */
function callTier(sure, star, split) { return star ? 'must' : split && sure >= .65 ? 'lean' : sure >= .995 ? 'must' : sure >= .85 ? 'strong' : sure >= .65 ? 'lean' : 'toss'; }
/** When Sleeper and ESPN would start different men: { sleeper, espn }, each one's pick. Otherwise null. */
function splitPick(a, b, wk) {
  const x = psrcAll(a, wk).per, y = psrcAll(b, wk).per; if ([x.sleeper, x.espn, y.sleeper, y.espn].some(v => v === null)) return null;
  const s = x.sleeper - y.sleeper, e = x.espn - y.espn; return s * e < 0 && Math.min(Math.abs(s), Math.abs(e)) > .05 ? { sleeper: s > 0 ? a : b, espn: e > 0 ? a : b } : null;
}
/** Give each slot its tier, and the bench player it was weighed against. Two slots are never told to bring in the same man. */
function callSlots(plan, wk, stars) {
  const val = p => p ? consensusPts(p, wk) : 0, held = starHeld(p => val(p), stars), hold = p => p ? held(p) : 0, taken = new Set();
  const against = (sl, a) => { sl.alt = a; sl.edge = a ? val(sl.rec) - val(a) : null; };
  plan.forEach(sl => { against(sl, (sl.rec ? sl.cands[1] : sl.cands[0]) || null); });
  // in the week being played the man in the slot is whoever was set, who may not be the best one left
  const better = (sl, p) => val(p) - val(sl.rec) > .5 && hold(p) - hold(sl.rec) > .5;
  plan.filter(sl => !sl.locked && sl.alt && better(sl, sl.alt)).sort((a, b) => a.edge - b.edge).forEach(sl => {
    const a = (sl.rec ? sl.cands.slice(1) : sl.cands).find(p => !taken.has(p.id) && better(sl, p));
    if (a) { taken.add(a.id); against(sl, a); sl.kind = 'swap'; } else against(sl, null);
  });
  plan.forEach(sl => {
    const err = p => ssCallErr(psrcAll(p, wk));
    // two men from the top few are judged against each other like anyone else
    sl.star = sl.rec && val(sl.rec) > .05 && !(sl.alt && stars.has(sl.alt.id)) ? stars.get(sl.rec.id) || 0 : 0;
    // the runner-up on the blend is not always the man a projection prefers, so every option in the slot is asked about
    sl.split = null; if (sl.rec && sl.alt) for (const p of [sl.alt].concat(sl.cands)) if (p !== sl.rec && (sl.split = splitPick(sl.rec, p, wk))) break;
    sl.sure = sl.rec && sl.alt && !sl.locked && sl.kind !== 'swap' ? ssCallSure(val(sl.rec), err(sl.rec), val(sl.alt), err(sl.alt)) : null;
    sl.kind = sl.locked ? 'locked' : sl.kind || (sl.star ? 'must' : sl.sure === null ? 'solo' : callTier(sl.sure, false, !!sl.split));
  });
  return plan;
}

/* ---- the slots ---- */
function slotNames(slots) {
  const base = s => SLOT_LABEL[s] || s;
  const total = {}; slots.forEach(s => { total[base(s.slot)] = (total[base(s.slot)] || 0) + 1; });
  const seen = {};
  return slots.map(s => {
    const b = base(s.slot); seen[b] = (seen[b] || 0) + 1;
    return total[b] > 1 || ['QB', 'RB', 'WR', 'TE'].includes(b) ? b + seen[b] : b;
  });
}
/** The lineup the consensus recommends, and for each slot the two or three players who could fill it. */
function startSitPlan(T, wk) {
  const act = activePlayers(T);
  const live = wk === S.liveWeek;
  const val = p => consensusPts(p, wk), stars = starRanks(wk);
  // in the week being played the lineup is whatever was set, and a game that has started can no longer be changed
  const lineup = live ? liveLineupSlots(T, wk, true) : optimalLineup(act, starHeld(val, stars));
  const names = slotNames(lineup);
  const chosen = new Set(lineup.filter(s => s.player).map(s => s.player.id));
  const open = p => !live || livePlayerState(p, wk) === 'upcoming';
  const plan = lineup.map((s, i) => {
    const rec = s.player;
    const elig = SLOT_ELIG[s.slot] || [s.slot];
    if (live && rec && !open(rec)) return { slot: s.slot, name: names[i], rec, cands: [rec], conf: null, locked: true };
    // someone already starting in a different slot is not a free choice here
    const pool = act.filter(p => elig.includes(p.pos) && open(p) && (!chosen.has(p.id) || (rec && p.id === rec.id)));
    const outs = pool.filter(p => ruledOut(p, wk) && !(rec && p.id === rec.id));
    const cands = pool.filter(p => !outs.includes(p)).sort((a, b) => val(b) - val(a)).filter((p, k) => (rec && p.id === rec.id) || val(p) > 0.05).slice(0, 3);
    if (rec && cands.length && cands[0].id !== rec.id) { cands.splice(cands.indexOf(rec), 1); cands.unshift(rec); }
    return { slot: s.slot, name: names[i], rec, cands, outs, conf: cands.length >= 2 ? psrcConfidence(cands, wk) : null, locked: false };
  });
  // the same week played out against the real opponent, for the lineup as recommended and for each swap
  const match = ssWeekOdds(T, wk, plan);
  plan.forEach((sl, i) => { sl.odds = match && match.bySlot[i] ? match.bySlot[i] : null; sl.winBase = match ? match.pWin : null; });
  plan.match = match;
  return callSlots(plan, wk, stars);
}

const LineupUI = { drawerY: 0, team: null, week: null, compare: [], openKey: null, browseOpen: false, st: { q: '', pos: 'all', limit: 30 } };
/* ---- the slots, one line each ---- */
function srcValue(v) { return v === null || v === undefined ? '—' : fmt(v, 1); }
function slotRow(sl, wk, open, onToggle) {
  const p = sl.rec, a = sl.alt, pts = p ? (sl.locked ? pwShown(p, wk) : consensusPts(p, wk)) : 0;
  const versus = sl.kind === 'locked' ? liveBadge(p, wk) : !a && !sl.star ? el('span.p-mut', p ? 'Nobody else can play here' : 'Nobody can play here')
    : sl.star && sl.kind === 'must' ? el('span', el('b', ord(sl.star) + ' ' + p.pos), ' this season') : [face(a), el('span', sl.kind === 'swap' ? ['Start ', el('b', shortName(a.name)), ' instead'] : ['over ', el('b', shortName(a.name))])];
  return el('button.sl-r.sl-' + sl.kind + (open ? '.sl-on' : ''), { type: 'button', onclick: onToggle, 'aria-expanded': String(!!open), 'aria-label': sl.name + ': ' + (p ? p.name : 'nobody') + ', ' + CALL_WORDS[sl.kind].toLowerCase() + (sl.kind === 'swap' ? ', start ' + a.name + ' instead' : '') },
    el('span.pill.sl-s.pos-' + (p ? p.pos : 'NA'), sl.name),
    el('span.sl-m', p ? face(p) : null, el('span.p-who', el('b', p ? p.name : 'Empty'), el('small', p ? [gameWord(p, wk), p.injury ? [' ', injuryTag(p.injury, p)] : null] : 'no one set'))),
    el('span.sl-p', el('b', fmt(pts, 1)), el('small', sl.locked ? 'points' : 'projected')),
    el('span.sl-v', versus, a && !sl.locked && !sl.star ? el('b.sl-e', sgn(sl.kind === 'swap' ? -sl.edge : sl.edge, 1)) : null),
    el('span.sl-c', el('em', CALL_WORDS[sl.kind]), CALL_STEPS[sl.kind] ? el('u', { 'aria-hidden': 'true' }, [1, 2, 3, 4].map(i => el(i <= CALL_STEPS[sl.kind] ? 'i.sl-in' : 'i'))) : null));
}
function outToggle(p, wk) {
  const out = ruledOut(p, wk);
  return h('button.btn.sm.sspc-out', { type: 'button', title: out ? 'Count him as playing again' : 'Treat him as not expected to play: every source counts him as 0',
    onclick: e => { e.stopPropagation(); setRuledOut(p, wk, !out); render(); } },
    out ? 'Mark as playing' : 'Mark as out');
}
/** Why he is one of the top few: his place, and the season that put him there. */
function starWords(p, place, wk) {
  const f = seasonForm(p, wk), lead = p.name + ' is ' + ord(place) + ' among all ' + p.pos + 's this season';
  return lead + (f && f.games ? ': ' + fmt(f.avg, 1) + ' points a game, and a starter\'s score in ' + f.good + ' of ' + f.games + '.' : ' on projections, with no games played yet.') + ' He starts whenever he plays.';
}
/** The call in words: why this tier, and why even a good call can lose on the day. */
function callWords(sl, wk) {
  const p = sl.rec, a = sl.alt, top = sl.star ? starWords(p, sl.star, wk) : '';
  if (!a) return top || (p ? 'Nobody else on this roster can play here.' : 'Nobody on this roster can play here.');
  if (!p) return a.name + ' is the best man left for this empty spot.';
  if (sl.kind === 'swap') return a.name + ' projects ' + fmt(-sl.edge, 1) + ' more than ' + p.name + ', and there is still time to change it.';
  const by = Math.abs(sl.edge) < .05 ? 'Level with ' + a.name + ' on projection.' : 'Projected ' + fmt(Math.abs(sl.edge), 1) + (sl.edge < 0 ? ' less than ' : ' more than ') + a.name + '.';
  if (top) return top + ' ' + by;
  const split = sl.split ? ' Sleeper would start ' + lastName(sl.split.sleeper.name) + ' and ESPN ' + lastName(sl.split.espn.name) + '.' : '';
  if (sl.kind === 'toss') return by + split + ' That is too close for projections to settle, so go with your gut.';
  const b = sl.conf && sl.conf.sim.beat[sl.cands.indexOf(a)], often = b === undefined ? '' : ' Any one week is noisy, so expect him to outscore ' + lastName(a.name) + ' about ' + Math.round(b * 100) + ' times in 100.';
  return by + split + ' ' + (sl.kind === 'must' ? 'There is no real case for benching him.' : sl.split ? 'He has the edge overall, but it is not a safe one.' : 'About ' + Math.round(sl.sure * 100) + '% sure he is the better start.') + often;
}
function slotPanel(sl, wk) {
  const conf = sl.conf, p0 = sl.rec || sl.alt, q = conf ? conf.sim.q : [], mx = Math.max(20, ...q.map(x => x.hi)) * 1.04, at = v => clamp(v / mx * 100, 0, 100) + '%';
  const head = el('div.sl-h', { style: { '--t': p0 ? clubDark(p0) : 'var(--soft-2)', '--ti': '#fff' } }, p0 ? cutout(p0, null, true) : null, el('div', el('span', sl.name), el('h2', sl.rec ? sl.rec.name : 'Empty'), el('p', CALL_WORDS[sl.kind])));
  if (sl.locked) return el('div.sl-d', { role: 'region', 'aria-label': sl.name + ' locked' }, head, el('p.sl-w', 'His game has started, so this spot can no longer change.'));
  const row = (p, i) => {
    const all = conf ? conf.rows[i] : psrcAll(p, wk), out = ruledOut(p, wk), w = sl.winBase === null || sl.winBase === undefined || !sl.odds || !sl.rec ? null : i ? sl.odds[i] : sl.winBase;
    const d = conf && conf.dists[i], split = d && !d.zero && d.spread / d.m >= .2;
    return el('div.sl-k' + (i === 0 && sl.rec ? '.sl-rec' : ''),
      el('div.sl-kh', plink(p, face(p), who(p, [gameWord(p, wk), p.injury ? [' ', injuryTag(p.injury, p)] : null], true)), el('span.sl-kp', el('b', out ? 'Out' : srcValue(all.cons)), out ? null : el('small', 'projected'))),
      conf && !out ? el('div.sl-g', { role: 'img', 'aria-label': `Usually between ${fmt(q[i].lo, 0)} and ${fmt(q[i].hi, 0)}, ${srcValue(all.cons)} expected` }, el('i', { style: { left: at(q[i].lo), width: 'calc(' + at(q[i].hi) + ' - ' + at(q[i].lo) + ')' } }), el('b', { style: { left: at(all.cons || 0) } }), el('small', { style: { left: at(q[i].lo) } }, fmt(q[i].lo, 0)), el('small', { style: { left: at(q[i].hi) } }, fmt(q[i].hi, 0))) : null,
      el('div.sl-src', PSRC_LIST.map(x => {
        const v = all.per[x.id], pick = conf && conf.leader[x.id] === i;
        return el('span' + (pick ? '.sl-win' : ''), { title: x.label + (v === null ? ' has no number for him' + (x.id === 'espn' ? ': ' + espnWhy(p, wk) : '') : pick ? ': its pick' : '') }, el('b', srcValue(v)), x.short);
      })),
      el('div.sl-kf', w !== null && w !== undefined ? el('span', 'You win ', el('b', pct(w, 0)), i && Math.abs(w - sl.winBase) >= .005 ? el('b' + (w > sl.winBase ? '.p-up' : '.p-dn'), ' ' + sgn((w - sl.winBase) * 100, 0)) : null) : null, split ? el('span', 'Sources disagree') : null, outToggle(p, wk)));
  };
  return el('div.sl-d', { role: 'region', 'aria-label': sl.name + ' candidates' }, head, el('p.sl-w', callWords(sl, wk)), sl.cands.map(row), ssInsight(sl),
    (sl.outs || []).length ? el('div.sspc-outs', el('span.p-mut', 'Not expected to play:'), sl.outs.map(p => el('span.sspc-o', pname(p, { face: false }), injuryTag(p.injury, p), outToggle(p, wk)))) : null,
    conf ? el('p.sl-n', 'The big number blends the four sources; the two projections count most and Market least. The bar is his usual range. Green marks each source’s own pick.') : null);
}
/** On a phone or a narrow window the options float over the page, as a bottom sheet or a side drawer. A redraw (marking
 *  someone out) keeps the scroll position. */
function slotDrawer(sl, wk) {
  const close = () => { LineupUI.openKey = null; render(); };
  const body = h('div.ssdrawer', { role: 'dialog', 'aria-label': sl.name + ' options' },
    h('div.grab'),
    h('button.btn.sm.ssdrawer-x', { 'aria-label': 'Close', onclick: close }, ico('close')),
    slotPanel(sl, wk));
  body.addEventListener('scroll', () => { LineupUI.drawerY = body.scrollTop; });
  setTimeout(() => { body.scrollTop = LineupUI.drawerY || 0; }, 0);
  return h('div', h('div.ssdrawer-back', { onclick: close }), body);
}
if (typeof document !== 'undefined') document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && typeof S !== 'undefined' && S.view === 'lineup' && LineupUI.openKey) { LineupUI.openKey = null; render(); }
});
function srcStrip() {
  const chip = x => {
    const st = PSRC.status[x.id] || { state: 'idle', msg: '' };
    const icon = st.state === 'ok' ? '●' : st.state === 'loading' ? '...' : st.state === 'fail' ? '✕' : '○';
    return h('span.sstat.' + st.state, { title: x.label + ': ' + (st.msg || st.state) }, h('i', icon), x.short);
  };
  const failed = PSRC_LIST.filter(x => PSRC.status[x.id].state === 'fail');
  return h('div.sstrip',
    h('div.row', { style: { gap: '6px', flexWrap: 'wrap' } }, h('span.tiny.muted', 'Sources'), PSRC_LIST.map(chip)),
    failed.length ? h('div.tiny.sec', failed.map(x => x.short + ': ' + PSRC.status[x.id].msg).join(' · ')) : null);
}
/** The whole lineup in four numbers, the closest call among them. */
function lineupFacts(plan, T, total, live) {
  const open = plan.filter(s => !s.locked), swaps = open.filter(s => s.kind === 'swap'), m = plan.match, good = open.filter(s => ['must', 'strong', 'solo'].includes(s.kind)).length;
  const tight = open.filter(s => s.kind === 'toss' || s.kind === 'lean').sort((a, b) => a.sure - b.sure)[0];
  const last = swaps.length ? [sgn(sum(swaps.map(s => -s.edge)), 1), swaps.length === 1 ? 'points from one change' : 'points from ' + swaps.length + ' changes', '.p-up']
    : tight ? [CALL_WORDS[tight.kind], 'closest call: ' + lastName(tight.rec.name) + ' over ' + lastName(tight.alt.name) + ' at ' + tight.name, ''] : open.length ? ['None', 'close calls: nothing to agonize over', ''] : null;
  return el('section.sl-f', [[fmt(total, 1), live ? 'scored and still to come' : 'projected points', ''], m ? [pct(m.pWin, 0), 'to beat ' + m.opp.name, ''] : null, open.length ? [good + ' of ' + open.length, live ? 'open spots are settled' : 'spots are settled', ''] : ['Set', 'every spot is locked', ''], last].filter(Boolean)
    .map(([a, b, c]) => el('div', el('b' + c, a), el('span', b))));
}
function startSitSlots(T, wk, act) {
  psrcKick(wk, act); starsLoad(wk);
  const plan = startSitPlan(T, wk), live = wk === S.liveWeek, z = +getComputedStyle(document.documentElement).getPropertyValue('--z') || 1, side = window.innerWidth / z >= 1180;
  const total = sum(plan.map(x => x.rec ? (x.locked ? pwShown(x.rec, wk) : consensusPts(x.rec, wk)) : 0)), key = i => T.rosterId + ':' + wk + ':' + i;
  // beside the list there is always one open: the one you pressed, or the one most worth a look
  const rank = s => s.kind === 'swap' ? s.edge - 100 : s.locked ? 9 : s.star || s.sure === null ? 5 : s.sure;
  let on = plan.findIndex((_, i) => LineupUI.openKey === key(i)); if (on < 0 && side) on = plan.reduce((b, s, i) => rank(s) < rank(plan[b]) ? i : b, 0);
  const byes = act.filter(p => onBye(p, wk)).length;
  const list = el('section', el('h2', live ? 'Your lineup, week ' + wk : 'Best lineup, week ' + wk, el('small', (live ? 'live; ' : '') + 'press a spot to see the options' + (byes ? '; ' + byes + ' on bye' : ''))),
    el('div.sl-l', plan.map((sl, i) => slotRow(sl, wk, i === on, () => { LineupUI.openKey = !side && i === on ? null : key(i); LineupUI.drawerY = 0; render(); }))),
    el('dl.sl-t', [['must', 'one of the best at his position this season, or far ahead of your bench'], ['strong', 'clearly the better projection'], ['lean', 'better, but not by much'], ['toss', 'too close to call: trust your gut']].map(([k, t]) => el('div.sl-' + k, el('dt', el('i'), CALL_WORDS[k]), el('dd', t)))), srcStrip());
  return el('div.sl', lineupFacts(plan, T, total, live), el('div.sl-cols', list, side && plan[on] ? el('aside', slotPanel(plan[on], wk)) : null), !side && on >= 0 ? slotDrawer(plan[on], wk) : null);
}
function viewLineup() {
  const wrap = h('div.grid');
  const teams = S.teams;
  if (LineupUI.team === null || !S.teamById[LineupUI.team]) LineupUI.team = S.myRosterId || teams[0].rosterId;
  if (LineupUI.week === null || !weekChoices().includes(LineupUI.week)) LineupUI.week = nextWeek();
  const T = S.teamById[LineupUI.team];
  const wk = LineupUI.week;
  const act = activePlayers(T);
  const isLive = wk === S.liveWeek;
  // a week still to come is planned from several sources at once; a week under way or finished keeps its real scores
  const upcoming = !isLive && wk > S.lastPlayed;
  const val = upcoming ? (p => consensusPts(p, wk)) : (p => pwShown(p, wk));
  /* In the week being played the lineup is not a suggestion — it is whatever the
     manager actually set, with some of it already locked in. Re-optimising it
     would be advice about a decision that is no longer available. */
  const lineup = isLive ? liveLineupSlots(T, wk, true) : optimalLineup(act, upcoming ? val : (p => pw(p, wk)));
  const startIds = new Set(lineup.filter(s => s.player).map(s => s.player.id));
  const bench = act.filter(p => !startIds.has(p.id)).sort((a, b) => val(b) - val(a));
  const total = sum(lineup.map(s => s.player ? val(s.player) : 0));
  const played = wk <= S.lastPlayed;
  const lr = isLive ? liveRoster(T, wk) : null;

  const weeks = weekChoices();
  const pickBox = (label, opts, set) => h('label.fld', label, h('select', { onchange: e => { set(+e.target.value); LineupUI.compare = []; LineupUI.openKey = null; render(); } }, opts.map(o => h('option', { value: o.v, selected: o.on }, o.t))));
  wrap.appendChild(el('div.sl-pick',
    pickBox('Team', teams.slice().sort((a, b) => (b.rosterId === S.myRosterId) - (a.rosterId === S.myRosterId) || a.powerRank - b.powerRank).map(t => ({ v: t.rosterId, t: t.name + (t.rosterId === S.myRosterId ? ' (you)' : ''), on: t === T })), v => { LineupUI.team = v; }),
    pickBox('Week', weeks.map(w => ({ v: w, t: weekName(w) + (w === S.liveWeek ? ' (live)' : w <= S.lastPlayed ? ' (played)' : w === S.lastPlayed + 1 ? ' (next)' : ''), on: w === wk })), v => { LineupUI.week = v; }),
    isLive ? h('span.live', h('i'), fmt(lr.banked, 1) + ' scored, ' + (lr.leftN + lr.liveN) + ' of ' + lr.rows.length + ' still to finish')
      : played ? h('span.p-mut', 'Already played: real scores, green where they beat the projection') : null));

  // ---- the optimal lineup ----
  const byes = act.filter(p => onBye(p, wk));
  const rows = lineup.map(s => {
    const p = s.player;
    const o = p ? weekOutlook(p, wk) : null;
    // the alternative has to come off the bench — someone already starting
    // elsewhere is not a choice you get to make
    // a swap is only a real choice while both players still have a game to play
    const swappable = (x) => !isLive || livePlayerState(x, wk) === 'upcoming';
    const alts = p ? bench.filter(x => (SLOT_ELIG[s.slot] || [s.slot]).includes(x.pos) && swappable(x))
      .sort((a, b) => val(b) - val(a)).slice(0, 3) : [];
    const locked = p ? !swappable(p) : false;
    const gap = alts.length && p && !locked ? val(p) - val(alts[0]) : null;
    return { s, p, o, alts, gap, locked, close: gap !== null && gap < 2.5 };
  });
  const cols = [
    { k: 'slot', h: 'Slot', sortable: false, f: r => h('span.tag', { style: { minWidth: isNarrow() ? '34px' : '44px', textAlign: 'center' } }, SLOT_LABEL[r.s.slot] || r.s.slot) },
    {
      k: 'player', h: 'Player', sortable: false, f: r => r.p
        ? h('div', { style: { minWidth: 0 } }, h('div.row', { style: { gap: '7px', minWidth: 0 } },
          // on a phone the face and the slot already say who and where, so the position pill gives up its room
          isSimple() ? playerFace(r.p) : null, isNarrow() && isSimple() ? null : posPill(r.p.pos), pname(r.p, { face: false }),
          injuryTag(r.p.injury, r.p),
          // on a phone the tag costs more width than it earns — the card directly
          // below this table is the real place these calls get made
          r.close && !isNarrow() ? h('span.tag', { style: { borderColor: 'var(--s4)', color: 'var(--s4)' } }, 'close call') : null),
          // on a phone the status rides under the name instead of taking a column
          isLive && isNarrow() ? h('div', { style: { marginTop: '2px' } }, liveBadge(r.p, wk)) : null)
        : h('span.muted.tiny', 'nobody eligible')
    },
    {
      k: 'opp', prio: 2, h: 'Opponent', sortable: false, f: r => !r.o ? h('span.muted.tiny', '—')
        : r.o.bye ? h('span.tag', 'BYE')
          : r.o.zero ? h('span.tag', { style: { borderColor: 'var(--critical)', color: 'var(--bad-text)' } }, r.p && r.p.injury ? String(r.p.injury).toUpperCase() : 'OUT')
            : r.o.opp ? h('span.tiny', r.o.opp) : h('span.muted.tiny', '—')
    },
    isLive && !isNarrow() ? { k: 'st', h: 'Status', sortable: false, f: r => r.p ? liveBadge(r.p, wk) : null } : null,
    // on a phone the range rides under the projection instead of taking a column
    {
      // a player who has played shows what he scored, green if it beat his
      // projection and red if it did not; everyone else shows the projection
      k: 'proj', h: isLive ? 'Points' : played ? 'Scored' : 'Projected', num: true, sortable: false, f: r => {
        if (!r.o) return '—';
        const ps = playedScore(r.p, wk);
        if (ps) return scoreVsProj(ps);
        return h('div',
          h('b.mono', fmt(r.o.mean, 1)),
          isNarrow() && !r.o.bye && !r.o.final ? h('div.tiny.mono.muted', { style: { lineHeight: '1.15' } }, fmt(r.o.floor, 0) + '–' + fmt(r.o.ceil, 0)) : null);
      }
    },
    { k: 'range', prio: 2, h: 'Floor–ceiling', num: true, sortable: false, f: r => r.o && !r.o.bye && !r.o.final ? h('span.tiny.mono.muted', fmt(r.o.floor, 0) + '–' + fmt(r.o.ceil, 0)) : h('span.muted', '—') },
    {
      // once a starter's game has begun there is no next-best decision to make
      k: 'alt', prio: 2, h: 'Next best', sortable: false, f: r => r.locked
        ? h('span.muted.tiny', 'locked')
        : r.alts.length && r.gap !== null
          ? h('div.row', { style: { gap: '5px' } }, h('span.tiny.muted', r.alts[0].name.split(' ').slice(-1)[0] || r.alts[0].name),
            h('span.tiny.mono', { class: r.close ? 'down' : 'muted' }, '−' + fmt(r.gap, 1)))
          : h('span.muted.tiny', '—')
    },
    {
      // on a phone the compare picker further down the page does this job, and the button's column was what pushed the projection off the edge
      k: 'cmp', prio: 2, keepSimple: true, h: '', sortable: false, f: r => r.p ? h('button.btn.sm.cmpbtn', {
        title: 'Compare', 'aria-label': 'Compare ' + r.p.name, onclick: () => { toggleCompare(r.p.id); render(); }
      }, ico(LineupUI.compare.includes(r.p.id) ? 'check' : 'plus')) : null
    }
  ];
  if (wk > S.lastPlayed) wrap.appendChild(startSitSlots(T, wk, act));
  else {
  wrap.appendChild(card(isLive ? 'Your lineup, week ' + wk : 'Optimal lineup, week ' + wk,
    (isLive
      ? fmt(total, 1) + ' live, ' + fmt(lr.banked, 1) + ' banked plus ' + fmt(lr.projected, 1) + ' still projected'
      : fmt(total, 1) + ' projected points')
    + (byes.length ? ' · ' + byes.length + ' player' + (byes.length === 1 ? '' : 's') + ' on bye' : ''),
    table(cols.filter(Boolean), rows, {})));

  // ---- the decisions that actually matter ----
  const closeOnes = rows.filter(r => r.close && r.p);
  wrap.appendChild(card('Calls worth thinking about', closeOnes.length
    ? 'these slots are within 2.5 projected points of the next option: close enough that the projection is not the whole answer'
      + (isLive ? '. Only players who have not kicked off are listed: the rest can no longer be changed.' : '')
    : (isLive ? 'Nothing left to decide. Every slot with a game still to come has a clear best option.'
      : 'no slot is within 2.5 points of its alternative this week, so the optimal lineup is comfortable'),
    closeOnes.length
      ? h('div', { style: { display: 'grid', gap: '9px' } }, closeOnes.map(r => {
        const alt = r.alts[0];
        const pw1 = pBeats(r.p, alt, wk);
        return h('div', { style: { border: '1px solid var(--border)', borderRadius: 'var(--r-sm)', padding: '9px 11px', background: 'var(--surface-2)' } },
          h('div.row', { style: { justifyContent: 'space-between', marginBottom: '6px' } },
            h('div.row', { style: { gap: '6px' } }, h('span.tag', SLOT_LABEL[r.s.slot] || r.s.slot),
              h('b.tiny', 'start ' + r.p.name + '?')),
            h('button.btn.sm', { onclick: () => { LineupUI.compare = [r.p.id, alt.id]; render(); } }, 'Compare these two')),
          h('div.row', { style: { gap: '14px' } },
            h('span.tiny.sec', h('b', r.p.name), ' ', fmt(pw(r.p, wk), 1), ' pts'),
            h('span.tiny.muted', 'vs'),
            h('span.tiny.sec', h('b', alt.name), ' ', fmt(pw(alt, wk), 1), ' pts'),
            h('span', { style: { flex: 1 } }),
            h('span.tiny', { style: { fontWeight: 620 } }, pct(pw1, 0) + ' chance ' + r.p.name.split(' ').slice(-1)[0] + ' outscores ' + alt.name.split(' ').slice(-1)[0])));
      }))
      : h('div.empty', 'Every slot has a clear best option this week.')));
  }

  // ---- head-to-head comparison tray ----
  const chosen = LineupUI.compare.map(id => S.index[id]).filter(Boolean);
  const browseOpen = LineupUI.browseOpen;
  const rosterAssets = act.map(assetOfPlayer).sort((x, y) => val(y.ref) - val(x.ref));
  const outlookLine = (a) => { const o = weekOutlook(a.ref, wk); return (startIds.has(a.id) ? 'Starting' : 'Bench') + ' · ' + (o.bye ? 'on bye' : o.zero ? 'not expected to play' : (o.opp ? 'vs ' + o.opp : 'no opponent')); };
  wrap.appendChild(card('Compare players', chosen.length
    ? 'floor is the 10th percentile of the weekly distribution, ceiling the 90th'
    : 'line up to four players side by side',
    h('div', { style: { display: 'grid', gap: '14px' } },
      chosen.length
        ? compareGrid(chosen, wk)
        : h('button.tray-empty.a', { style: { margin: 0 }, onclick: () => { LineupUI.browseOpen = true; render(); } },
          h('span.tray-plus', ico('plus')), h('b', 'Who are you deciding between?')),
      chosen.length ? h('div.row', h('button.btn.sm', { onclick: () => { LineupUI.compare = []; render(); } }, 'Clear comparison')) : null,
      h('div.card.collapsible' + (browseOpen ? '.open' : ''), { style: { boxShadow: 'none', background: 'var(--surface-2)' } },
        h('button.chd', { 'aria-expanded': browseOpen ? 'true' : 'false', onclick: () => { LineupUI.browseOpen = !browseOpen; render(); } },
          h('div.chd-t', h('h3', 'Add players to compare'), h('span.note', chosen.length + ' of 4 chosen')),
          h('span.chd-hint', browseOpen ? 'Hide' : 'Show'), h('span.chev', ico('chev'))),
        browseOpen ? assetBrowser({
          id: 'lbrowse', color: 'a', st: LineupUI.st, title: T.rosterId === S.myRosterId ? 'Your roster' : T.name, note: 'tap to add or remove · four at most',
          assets: rosterAssets, chosen: new Set(LineupUI.compare), picks: false,
          val: a => fmt(val(a.ref), 1), meta: outlookLine, placeholder: 'Search ' + T.short + ' players...',
          onToggle: (a) => { toggleCompare(a.id); render(); }, onChange: () => render()
        }) : null))));

  // ---- the bench ----
  const benchRows = bench.map(p => {
    const o = weekOutlook(p, wk);
    const bestSlot = (S.cfg.rosterPositions || []).filter(x => !['BN', 'IR', 'TAXI'].includes(x))
      .find(sl => (SLOT_ELIG[sl] || [sl]).includes(p.pos));
    const starterHere = bestSlot ? lineup.find(s => s.slot === bestSlot) : null;
    const behind = starterHere && starterHere.player ? val(starterHere.player) - val(p) : null;
    return { p, o, behind };
  });
  wrap.appendChild(foldOnPhone('lu-bench', card('Bench', bench.length + (isLive ? ' players not in the lineup' : ' players not in the optimal lineup'), table([
    { k: 'pos', h: 'Pos', f: r => posPill(r.p.pos), sort: r => r.p.pos },
    { k: 'name', h: 'Player', sort: r => r.p.name, f: r => h('div', h('div.row', { style: { gap: '7px' } }, isSimple() ? playerFace(r.p) : null, pname(r.p, { face: false }), injuryTag(r.p.injury, r.p)),
      isLive && isNarrow() ? h('div', { style: { marginTop: '2px' } }, liveBadge(r.p, wk)) : null) },
    {
      k: 'opp', prio: 2, h: 'Opponent', sortable: false, f: r => r.o.bye ? h('span.tag', 'BYE')
        : r.o.zero ? h('span.tag', { style: { borderColor: 'var(--critical)', color: 'var(--bad-text)' } }, r.p.injury ? String(r.p.injury).toUpperCase() : 'OUT')
          : h('span.tiny', r.o.opp || '—')
    },
    isLive && !isNarrow() ? { k: 'st', h: 'Status', sortable: false, f: r => liveBadge(r.p, wk) } : null,
    {
      k: 'proj', h: isLive ? 'Points' : played ? 'Scored' : 'Projected', num: true, sort: r => r.o.mean, f: r => {
        const ps = playedScore(r.p, wk);
        if (ps) return scoreVsProj(ps);
        return h('div',
          h('b.mono', fmt(r.o.mean, 1)),
          isNarrow() && !r.o.bye && !r.o.final ? h('div.tiny.mono.muted', { style: { lineHeight: '1.15' } }, fmt(r.o.floor, 0) + '–' + fmt(r.o.ceil, 0)) : null);
      }
    },
    { k: 'range', prio: 2, h: 'Floor–ceiling', num: true, sort: r => r.o.ceil, f: r => r.o.bye || r.o.final ? h('span.muted', '—') : h('span.tiny.mono.muted', fmt(r.o.floor, 0) + '–' + fmt(r.o.ceil, 0)) },
    { k: 'behind', prio: 2, h: 'Behind starter', num: true, sort: r => r.behind === null ? 999 : r.behind, f: r => r.behind === null ? '—' : h('span.mono', { class: r.behind < 2.5 ? 'down' : 'muted' }, '−' + fmt(r.behind, 1)) },
    { k: 'cmp', h: '', sortable: false, f: r => h('button.btn.sm.cmpbtn', { title: 'Compare', 'aria-label': 'Compare ' + r.p.name, onclick: () => { toggleCompare(r.p.id); render(); } }, ico(LineupUI.compare.includes(r.p.id) ? 'check' : 'plus')) }
  ].filter(Boolean), benchRows, { sortKey: 'proj', sortDir: -1 }))));
  return wrap;
}
function toggleCompare(id) {
  const i = LineupUI.compare.indexOf(id);
  if (i >= 0) LineupUI.compare.splice(i, 1);
  else { LineupUI.compare.push(id); if (LineupUI.compare.length > 4) LineupUI.compare.shift(); }
}
function compareGrid(players, wk) {
  const outs = players.map(p => ({ p, o: weekOutlook(p, wk) }));
  const max = Math.max(...outs.map(x => x.o.ceil), 1);
  const best = outs.slice().sort((a, b) => b.o.mean - a.o.mean)[0];
  const isLive = wk === S.liveWeek;

  const card1 = ({ p, o }) => {
    const ps = playedScore(p, wk);
    const log = playerGameLog(p.id).filter(g => g.pts !== null && g.rostered && g.state === 'final');
    const avg = log.length ? mean(log.map(g => g.pts)) : null;
    const top = log.length ? Math.max(...log.map(g => g.pts)) : null;
    const lead = best && p.id === best.p.id && outs.length > 1 && !o.bye;
    const pctOf = (v) => clamp(v / max, 0, 1) * 100;
    const stat = (label, value, tip) => bindTT(h('div.cstat', { tabindex: 0 },
      h('b', value), h('span.tiny.muted', label)), tip);

    return h('div.ccard' + (lead ? '.lead' : ''),
      h('button.btn.sm.cx', { title: 'Remove from the comparison', onclick: () => { toggleCompare(p.id); render(); } }, '×'),
      h('div.chead',
        playerFace(p, { lg: true }),
        h('div', { style: { minWidth: 0 } },
          h('div.cnm', pname(p, { face: false, style: { fontWeight: 660 } })),
          h('div.row', { style: { gap: '6px', flexWrap: 'wrap', marginTop: '2px' } },
            posPill(p.pos), p.team ? teamLogo(p.team) : null,
            // the live badge already says BYE, so the meta line does not repeat it
            h('span.tiny.muted', o.bye ? (isLive ? '' : 'on bye this week')
              : o.zero ? 'not expected to play'
                : o.opp ? (isLive ? '' : 'vs ') + o.opp : 'no opponent listed'),
            injuryTag(p.injury, p), isLive ? liveBadge(p, wk) : null))),
      // the headline number: what he actually scored once he has played, else the projection
      h('div.row', { style: { alignItems: 'baseline', gap: '8px' } },
        ps && ps.final
          ? h('b.score.' + (ps.actual >= ps.proj ? 'up' : 'down'), { style: { fontSize: '27px' } }, fmt(ps.actual, 1))
          : h('b', { style: { fontSize: '27px' } }, fmt(o.mean, 1)),
        h('span.tiny.muted', ps && ps.final ? 'scored · ' + fmt(ps.proj, 1) + ' projected'
          : ps ? 'so far · ' + fmt(ps.proj, 1) + ' projected'
            : o.bye ? 'on bye' : o.zero ? 'projected nothing' : 'projected'),
        lead ? h('span.tag.leadtag', { style: { marginLeft: 'auto' } }, 'highest') : null),
      // floor → ceiling on a scale shared by every card, so they compare by eye
      o.bye || o.zero ? null : h('div',
        h('div.crange',
          h('i', { style: { left: pctOf(o.floor) + '%', width: Math.max(2, pctOf(o.ceil) - pctOf(o.floor)) + '%' } }),
          h('u', { style: { left: pctOf(o.mean) + '%' } })),
        h('div.row', { style: { justifyContent: 'space-between', marginTop: '3px' } },
          h('span.tiny.muted.mono', fmt(o.floor, 0)),
          h('span.tiny.muted', 'floor → ceiling'),
          h('span.tiny.muted.mono', fmt(o.ceil, 0)))),
      o.bye || o.zero ? null : h('div.cstats',
        stat('big week', pct(o.boom, 0), '<div class="k">Chance of a big week</div>Half again his projection or better, from the same distribution the simulator draws from.'),
        stat('dud', pct(o.bust, 0), '<div class="k">Chance of a dud</div>Half his projection or less.'),
        stat('avg so far', avg === null ? '—' : fmt(avg, 1), '<div class="k">This season</div>' + (log.length ? `Average of his <b>${log.length}</b> finished games.` : 'No finished games yet.')),
        stat('best', top === null ? '—' : fmt(top, 1), '<div class="k">Best week</div>His highest finished score this season.')));
  };

  // every pairing, as a single bar each: who wins the week between these two
  const pairs = [];
  for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
    const a = players[i], b = players[j];
    const pr = pBeats(a, b, wk);
    pairs.push(h('div.cpair',
      h('span.cpn', { style: { textAlign: 'right', fontWeight: pr >= 0.5 ? 660 : 500 } }, a.name),
      h('div.cbar',
        h('i', { style: { width: (pr * 100) + '%' } }),
        h('span.cpct.l', pct(pr, 0)), h('span.cpct.r', pct(1 - pr, 0))),
      h('span.cpn', { style: { fontWeight: pr < 0.5 ? 660 : 500 } }, b.name)));
  }

  return h('div', { style: { display: 'grid', gap: '14px' } },
    h('div.cgrid', outs.map(card1)),
    pairs.length ? h('div',
      h('div.lbl', { style: { fontSize: '11px', marginBottom: '6px' } }, 'Who outscores whom'),
      h('div', { style: { display: 'grid', gap: '5px' } }, pairs),
      h('div.tiny.muted', { style: { marginTop: '7px' } },
        'From 12,000 paired draws of the same week. A tie counts as half to each side.')) : null);
}

