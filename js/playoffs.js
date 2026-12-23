"use strict";
/* ==================================================================
   Playoffs and the offseason.

   The rest of the app reads a season as "weeks 1 to regEnd, then a bracket that
   only exists inside the simulator". This file is what lets it read the real thing:
   Sleeper's own winners bracket (who plays whom, who has gone out, who won it),
   the week each round is played in, and what the finished season means for next
   year's rookie draft.

   Everything here is plain data built once per league load (`buildPlayoffs`,
   `settlePhase`, `computeNextDraft`), plus the few widgets more than one page uses
   (`bracketCard`, `playoffStatus`). It runs after the matchups are in and before the
   rosters are built, so it reads S.rosters and S.matchups, never S.teams.

   S.phase is one of:
     pre       nothing played yet (a renewed league before week 1 included)
     regular   the regular season is under way
     playoffs  the regular season is over and the bracket is being played
     offseason the season is over: a champion is crowned, or the league is an old one
   ================================================================== */

/* ---------- layout: how many rounds, which weeks ---------- */
/** Sleeper's `playoff_round_type`: 0 one week a round, 1 a two-week championship, 2 every round two weeks. */
function poLayout(league, bracketRounds) {
  const st = (league && league.settings) || {};
  const start = st.playoff_week_start ? +st.playoff_week_start : 15;
  const teams = Math.max(2, +st.playoff_teams || 6);
  const R = bracketRounds || Math.max(1, Math.ceil(Math.log2(teams)));
  const type = +st.playoff_round_type || 0;
  const weeks = [];
  let w = start;
  for (let r = 1; r <= R; r++) {
    const n = type === 2 || (type === 1 && r === R) ? 2 : 1;
    const wk = []; for (let k = 0; k < n; k++) wk.push(w++);
    weeks.push(wk);
  }
  // fantasy weeks cannot run past the NFL regular season
  const capped = weeks.map(a => a.filter(x => x <= 18)).filter(a => a.length);
  const flat = [].concat.apply([], capped);
  return { start, R: capped.length || R, weeks: capped, end: flat.length ? flat[flat.length - 1] : start };
}
function poRoundName(r, R, hasByes) {
  const d = R - r;
  if (d === 0) return 'Championship';
  if (d === 1) return 'Semifinals';
  if (r === 1 && hasByes && R >= 3) return d === 2 ? 'Wild card' : 'Round 1';
  if (d === 2) return 'Quarterfinals';
  return 'Round ' + r;
}

/* ---------- reading Sleeper's bracket ---------- */
function normBracket(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(g => g && g.r && g.m !== undefined).map(g => {
    const ref = (x) => x && typeof x === 'object' ? (x.w !== undefined ? { kind: 'w', m: x.w } : x.l !== undefined ? { kind: 'l', m: x.l } : null) : null;
    return {
      id: +g.m, r: +g.r, p: g.p ? +g.p : null,
      t1: g.t1 === null || g.t1 === undefined ? null : +g.t1,
      t2: g.t2 === null || g.t2 === undefined ? null : +g.t2,
      f1: ref(g.t1_from), f2: ref(g.t2_from),
      w: g.w === null || g.w === undefined ? null : +g.w,
      l: g.l === null || g.l === undefined ? null : +g.l
    };
  }).sort((a, b) => a.r - b.r || a.id - b.id);
}
/** Seeds as the app understands them: division winners first where the league has divisions, then record, then points. */
function seedingOrder() {
  const st = (S.league && S.league.settings) || {};
  const rows = S.rosters.map(r => {
    const s = r.settings || {};
    return {
      rid: r.roster_id, div: s.division || null,
      w: (s.wins || 0) + 0.5 * (s.ties || 0), pf: (s.fpts || 0) + (s.fpts_decimal || 0) / 100
    };
  }).sort((a, b) => (b.w - a.w) || (b.pf - a.pf));
  const nDiv = st.divisions && rows.some(r => r.div) ? st.divisions : 0;
  if (nDiv > 1) {
    const seen = new Set(), win = [];
    rows.forEach(r => { if (r.div && !seen.has(r.div)) { seen.add(r.div); win.push(r); } });
    const ws = new Set(win);
    return win.concat(rows.filter(r => !ws.has(r)));
  }
  return rows;
}
function poPoints(rid, wk) {
  const m = (S.matchups[wk] || []).find(x => x.roster_id === rid);
  return m ? (m.points || 0) : 0;
}

/** Turn Sleeper's two bracket lists into the structure every page reads. `S.po.real` is false when there is no
 *  bracket to read (playoffs not yet drawn, or a league that runs them off Sleeper), and the simulator falls back to
 *  seeding one itself. */
function buildPlayoffs(winnersRaw, losersRaw) {
  const winners = normBracket(winnersRaw);
  const lay = poLayout(S.league, winners.length ? Math.max.apply(null, winners.map(g => g.r)) : 0);
  S.poStart = lay.start; S.poEnd = lay.end; S.poRounds = lay.R; S.poWeeks = lay.weeks;
  const po = {
    real: false, started: false, done: false, rounds: [], byId: {}, field: [], byes: [], seedOf: {}, exit: {}, alive: new Set(),
    champion: null, runnerUp: null, third: null, layout: lay, consolation: normBracket(losersRaw), weekOf: {}
  };
  S.po = po;
  const seeds = seedingOrder(); const seedRank = {}; seeds.forEach((r, i) => seedRank[r.rid] = i + 1);
  if (!winners.length || !winners.some(g => g.t1 !== null || g.t2 !== null)) return po;
  const R = lay.R;
  po.real = true;
  const lastPlayed = S.lastPlayed || 0;
  const hasByes = (() => {
    const r1 = winners.filter(g => g.r === 1 && !g.p).length, r2 = winners.filter(g => g.r === 2 && !g.p).length;
    return r2 > 0 && r1 < r2 * 2;
  })();
  for (let r = 1; r <= R; r++) po.rounds.push({ r, name: poRoundName(r, R, hasByes), weeks: lay.weeks[r - 1] || [], games: [] });
  // resolve in round order: a later game's teams are the winners and losers of earlier ones
  winners.forEach(src => {
    const rd = po.rounds[src.r - 1]; if (!rd) return;
    const g = { id: src.id, r: src.r, p: src.p, main: !src.p || src.p === 1, af: src.f1, bf: src.f2, weeks: rd.weeks };
    const fromRef = (ref) => {
      if (!ref) return null;
      const e = po.byId[ref.m]; if (!e) return null;
      return ref.kind === 'w' ? e.winner : e.loser;
    };
    g.a = src.t1 !== null ? src.t1 : fromRef(src.f1);
    g.b = src.t2 !== null ? src.t2 : fromRef(src.f2);
    g.pts = { a: 0, b: 0 };
    g.played = rd.weeks.length > 0 && rd.weeks.every(w => w <= lastPlayed);
    g.live = rd.weeks.some(w => w === S.liveWeek);
    if (g.a !== null) g.pts.a = sum(rd.weeks.filter(w => w <= lastPlayed).map(w => poPoints(g.a, w)));
    if (g.b !== null) g.pts.b = sum(rd.weeks.filter(w => w <= lastPlayed).map(w => poPoints(g.b, w)));
    let win = src.w !== null ? src.w : null;
    // Sleeper stamps the result a little after the week ends; when the points are in and it has not, the points decide
    if (win === null && g.played && g.a !== null && g.b !== null && (g.pts.a > 0 || g.pts.b > 0)) {
      win = g.pts.a > g.pts.b ? g.a : g.pts.b > g.pts.a ? g.b : ((seedRank[g.a] || 99) <= (seedRank[g.b] || 99) ? g.a : g.b);
    }
    g.winner = win;
    g.loser = win === null ? null : (src.l !== null ? src.l : (win === g.a ? g.b : g.a));
    rd.games.push(g); po.byId[g.id] = g;
  });
  // who is in the field: everyone who plays round 1, plus whoever was handed a place in round 2 or later
  const inGame = new Set(); const r1 = new Set();
  po.rounds.forEach(rd => rd.games.forEach(g => {
    [g.a, g.b].forEach(x => { if (x !== null) { inGame.add(x); if (rd.r === 1) r1.add(x); } });
  }));
  const fieldSet = new Set();
  po.rounds.forEach(rd => rd.games.filter(g => g.main).forEach(g => {
    // a seed that appears directly (not through a winner) is in the field
    if (g.a !== null && !g.af) fieldSet.add(g.a);
    if (g.b !== null && !g.bf) fieldSet.add(g.b);
  }));
  po.field = Array.from(fieldSet).sort((x, y) => (seedRank[x] || 99) - (seedRank[y] || 99));
  po.field.forEach((rid, i) => po.seedOf[rid] = i + 1);
  po.byes = po.field.filter(rid => !r1.has(rid));
  // who has gone out, and where
  po.rounds.forEach(rd => rd.games.filter(g => g.main && g.loser !== null).forEach(g => { po.exit[g.loser] = rd.r; }));
  const final = po.rounds[R - 1] && (po.rounds[R - 1].games.find(g => g.p === 1) || po.rounds[R - 1].games.find(g => g.main));
  po.final = final || null;
  if (final && final.winner !== null) {
    po.champion = final.winner; po.runnerUp = final.loser; po.exit[final.winner] = R + 1; po.done = true;
  }
  const third = po.rounds[R - 1] && po.rounds[R - 1].games.find(g => g.p === 3);
  if (third && third.winner !== null) po.third = third.winner;
  po.field.forEach(rid => { if (po.exit[rid] === undefined) po.alive.add(rid); });
  if (po.done) { po.alive = new Set([po.champion]); }
  // the weeks each team plays a bracket game in, for tagging a matchup as a playoff one
  po.rounds.forEach(rd => rd.games.forEach(g => rd.weeks.forEach(w => {
    [g.a, g.b].forEach(x => { if (x !== null) (po.weekOf[w] = po.weekOf[w] || {})[x] = g; });
  })));
  po.started = po.rounds[0].weeks.some(w => w <= lastPlayed || w === S.liveWeek)
    || po.rounds.some(rd => rd.games.some(g => g.winner !== null));
  return po;
}
/** The bracket game a team plays in a given week: { kind: 'bracket', game } or { kind: 'consolation' } or null. */
function playoffGameOf(rid, wk) {
  const po = S.po;
  if (!po || wk < S.poStart || wk > S.poEnd) return null;
  const g = po.real && po.weekOf[wk] && po.weekOf[wk][rid];
  if (g) return { kind: 'bracket', game: g };
  return { kind: 'consolation' };
}
/** The bracket round a playoff week belongs to (the first of two weeks counts as the round's week 1). */
function poRoundOfWeek(wk) {
  const po = S.po; if (!po || !po.real) return null;
  const rd = po.rounds.find(x => x.weeks.includes(wk));
  return rd ? { round: rd, leg: rd.weeks.indexOf(wk) + 1, legs: rd.weeks.length } : null;
}

/* ---------- where the season stands ---------- */
function settlePhase() {
  const lg = S.league || {}, st = S.state || {};
  const po = S.po || {};
  const allPlayed = S.lastWeek >= S.regEnd && S.lastPlayed >= S.poEnd;
  const oldSeason = st.season !== undefined && String(S.season) !== String(st.season);
  const over = !!(po.done || lg.status === 'complete' || oldSeason || allPlayed);
  let phase;
  if (over) phase = 'offseason';
  else if (S.lastWeek >= S.regEnd || (S.liveWeek && S.liveWeek > S.regEnd) || po.started) phase = 'playoffs';
  else if (S.lastWeek > 0 || S.liveWeek) phase = 'regular';
  else phase = 'pre';
  // a season that has not begun, in the months when Sleeper itself says it is the off-season
  S.offseasonPre = phase === 'pre' && (st.season_type === 'off' || st.season_type === 'post');
  S.phase = phase;
  S.seasonOver = phase === 'offseason';
  // the last week that still counts as "left to play" for rest-of-season averages
  S.horizon = phase === 'playoffs' ? Math.max(S.regEnd, S.poEnd) : S.regEnd;
  return phase;
}
/** A short, human line for the top bar and the home banner. */
function phaseLine() {
  const po = S.po || {};
  if (S.phase === 'offseason') return po.champion && S.teamById && S.teamById[po.champion] ? 'season complete · champion ' + S.teamById[po.champion].name : 'season complete';
  if (S.phase === 'playoffs') {
    const rd = S.liveWeek ? poRoundOfWeek(S.liveWeek) : poRoundOfWeek(S.lastPlayed + 1);
    if (S.liveWeek) return (rd ? rd.round.name : 'playoffs') + ' in progress';
    return rd ? rd.round.name + ' next' : 'playoffs';
  }
  if (S.liveWeek) return 'week ' + S.liveWeek + ' in progress';
  if (S.lastWeek) return 'through week ' + S.lastWeek;
  return S.offseasonPre ? 'offseason' : 'preseason';
}
/** The week a page should open on: the one being played, otherwise the next one to play, otherwise the last one played. */
function nextWeek() {
  if (S.liveWeek) return S.liveWeek;
  const last = S.phase === 'offseason' ? S.lastPlayed : S.lastPlayed + 1;
  const hi = S.phase === 'regular' || S.phase === 'pre' ? S.regEnd : Math.max(S.regEnd, S.poEnd);
  return clamp(last, 1, hi);
}
/** Every week a week picker should offer: the regular season, plus the playoff weeks once there is a bracket to play. */
function weekChoices() {
  const out = []; for (let w = 1; w <= S.regEnd; w++) out.push(w);
  if (S.po && S.po.real) for (let w = S.poStart; w <= S.poEnd; w++) if (w > S.regEnd) out.push(w);
  return out;
}
/** What a week is called next to its number: "Week 16 · Semifinals". */
function weekName(w) {
  const r = w > S.regEnd ? poRoundOfWeek(w) : null;
  if (!r) return 'Week ' + w;
  return 'Week ' + w + ' · ' + r.round.name + (r.legs > 1 ? ' (leg ' + r.leg + ' of ' + r.legs + ')' : '');
}

/* ---------- one team's place in the bracket ---------- */
/** { k, label, tone } where k is champion | runnerup | third | out | alive | bye | missed | pending. */
function playoffStatus(rid) {
  const po = S.po;
  if (!po || !po.real) return { k: 'pending', label: S.seasonOver ? 'Season over' : '—', tone: 'muted' };
  const seed = po.seedOf[rid];
  if (po.champion === rid) return { k: 'champion', label: 'Champion', tone: 'good', seed };
  if (po.runnerUp === rid) return { k: 'runnerup', label: 'Runner-up', tone: 'good', seed };
  if (po.third === rid) return { k: 'third', label: '3rd place', tone: 'good', seed };
  if (po.exit[rid] !== undefined) {
    const rd = po.rounds[po.exit[rid] - 1];
    return { k: 'out', label: 'Lost in ' + (rd ? rd.name.toLowerCase() : 'round ' + po.exit[rid]), tone: 'bad', seed, round: po.exit[rid] };
  }
  if (po.alive.has(rid)) {
    const next = po.rounds.find(rd => rd.games.some(g => g.main && (g.a === rid || g.b === rid) && g.winner === null));
    if (po.byes.includes(rid) && next && next.r === 2 && S.lastPlayed < next.weeks[0]) return { k: 'bye', label: 'Bye, plays ' + next.name.toLowerCase(), tone: 'good', seed };
    return { k: 'alive', label: next ? 'Alive: ' + next.name.toLowerCase() : 'Alive', tone: 'good', seed };
  }
  return { k: 'missed', label: 'Missed playoffs', tone: 'muted' };
}
/** Where a team finished, in words, for tables. Tiebreaks among the teams that missed are not claimed. */
function finishLabel(rid) { const s = playoffStatus(rid); return s.label; }

/* ================= next year's rookie draft =================
   Once a season is over the order of the next rookie draft is a fact, not a forecast:
   either Sleeper has set it (then it is Sleeper's), or it follows from the results
   by the league's rule below. The simulator draws the same order for each of its seasons. */
/* How this league orders its rookie draft, chosen on the Draft Board and kept per league. Either way the teams
   that missed the playoffs pick first and the playoff teams follow by their final playoff position, champion last;
   the rule decides the order among the teams that missed, and breaks ties between playoff teams that finished level
   (out in the same round with no placement game between them).
   'pf'      fewest max points for first; record breaks a tie, then this season's head-to-head
   'record'  worst record first; max points for breaks a tie, then this season's head-to-head
   Max points for (Sleeper's `ppts`) is what each team's best possible lineup would have scored every week, so it
   does not reward benching good players; it is the points number everywhere on this card. */
const DRAFT_RULES = [
  { k: 'pf', label: 'Max PF', blurb: 'fewest max points for first, record then head-to-head breaking ties' },
  { k: 'record', label: 'Record', blurb: 'worst record first, max points for then head-to-head breaking ties' }
];
function draftRule() { const v = LS.get('draftrule:' + S.leagueId, 'record'); return DRAFT_RULES.some(r => r.k === v) ? v : 'record'; }
function setDraftRule(v) {
  LS.set('draftrule:' + S.leagueId, v);
  // a settled order prices the picks exactly, so the teams and their capital are rebuilt
  computeNextDraft();
  S._fa = null; S._sig = null; S._tl = null; S.sim = null; SimUI.res = null;
  if (S.teams && S.teams.length) { buildTeams(); computeStrength(); }
  if (S.phase !== 'offseason') autoSeasonOdds();
}
/** The rookie draft that comes next: this season's if it has not been held, otherwise next season's. Decided
 *  exactly the way buildTeams decides which picks still exist (any finished draft that season, a startup included,
 *  uses up that season's picks), so the order and the picks it is matched with are always the same draft. */
function upcomingDraftSeason() {
  const y = rookieSeasonForNow();
  const held = S.drafts.some(d => String(d.season) === String(y) && d.status === 'complete');
  return held ? y + 1 : y;
}
/** This season's regular-season head-to-head, as [a|b] -> { w, l, t }, from the weeks already played. */
function seasonH2H() {
  const out = {};
  for (let wk = 1; wk <= Math.min(S.lastWeek, S.regEnd); wk++) {
    const by = {};
    (S.matchups[wk] || []).forEach(m => { if (m.matchup_id) (by[m.matchup_id] = by[m.matchup_id] || []).push(m); });
    Object.values(by).forEach(pr => {
      if (pr.length !== 2) return;
      const [a, b] = pr, k1 = a.roster_id + '|' + b.roster_id, k2 = b.roster_id + '|' + a.roster_id;
      const x = out[k1] = out[k1] || { w: 0, l: 0, t: 0 }, y = out[k2] = out[k2] || { w: 0, l: 0, t: 0 };
      if ((a.points || 0) > (b.points || 0)) { x.w++; y.l++; } else if ((b.points || 0) > (a.points || 0)) { y.w++; x.l++; } else { x.t++; y.t++; }
    });
  }
  return out;
}
/** Sort rows by a list of keys (smaller picks first); rows level on every key go by head-to-head among themselves. */
function sortWithH2H(rows, keys, H, note, words) {
  const cmp = (a, b) => { for (const k of keys) { const d = k(a) - k(b); if (d) return d; } return 0; };
  rows.sort(cmp);
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && cmp(rows[i], rows[j]) === 0) j++;
    if (j - i > 1) {
      const grp = rows.slice(i, j), ids = grp.map(r => r.rid);
      grp.forEach(r => {
        let w = 0, g = 0;
        ids.forEach(o => { if (o === r.rid) return; const x = H[r.rid + '|' + o]; if (x) { w += x.w + 0.5 * x.t; g += x.w + x.l + x.t; } });
        r.h2h = g ? w / g : 0.5; r.h2hTxt = g ? (w % 1 ? fmt(w, 1) : w) + '-' + ((g - w) % 1 ? fmt(g - w, 1) : g - w) : 'never played';
      });
      grp.sort((a, b) => (a.h2h - b.h2h) || (a.rid - b.rid));
      grp.forEach(r => note[r.rid] = words + ', head-to-head ' + r.h2hTxt + (grp.filter(x => x.h2h === r.h2h).length > 1 ? ' (still level: Sleeper roster order)' : ''));
      rows.splice(i, j - i, ...grp);
    }
    i = j;
  }
  return rows;
}
/** The next rookie draft's order: missed the playoffs first by the rule, then the playoff teams by how they finished.
 *  Before the bracket exists the playoff field is the current top of the standings, so the order is a projection;
 *  `locked` marks the slots no result still to come can change. */
function draftOrderNow(rule) {
  rule = rule || draftRule();
  const st = S.league.settings || {};
  const regDone = S.lastWeek >= S.regEnd && S.regEnd > 0;
  const left = regDone ? 0 : Math.max(0, S.regEnd - S.lastWeek);   // games each team still has
  // read from the rosters, not the teams: this also runs while the league loads, before the teams are built
  // max points for; if Sleeper has none for anyone yet (no games), the actual points stand in
  const mx = (x) => (x.ppts || 0) + (x.ppts_decimal || 0) / 100, ac = (x) => (x.fpts || 0) + (x.fpts_decimal || 0) / 100;
  const haveMax = S.rosters.some(r => mx(r.settings || {}) > 0);
  const rows = S.rosters.map(r => {
    const x = r.settings || {}, W = x.wins || 0, L = x.losses || 0, T = x.ties || 0;
    return { rid: r.roster_id, w: W + 0.5 * T, pf: Math.round((haveMax ? mx(x) : ac(x)) * 100) / 100, rec: `${W}-${L}${T ? '-' + T : ''}`, div: x.division || null };
  });
  const nPO = Math.min(st.playoff_teams || 6, rows.length);
  const po = S.po && S.po.real ? S.po : null;
  // the field: the real bracket once there is one, otherwise whoever would make it if the season ended today
  let field;
  if (po) field = new Set(po.field);
  else {
    const byRec = rows.slice().sort((a, b) => (b.w - a.w) || (b.pf - a.pf));
    field = new Set(byRec.slice(0, nPO).map(r => r.rid));
  }
  const prim = rule === 'pf' ? (r => r.pf) : (r => r.w), sec = rule === 'pf' ? (r => r.w) : (r => r.pf);
  const H = seasonH2H(), note = {};
  const miss = rows.filter(r => !field.has(r.rid)), made = rows.filter(r => field.has(r.rid));
  sortWithH2H(miss, [prim, sec], H, note, rule === 'pf' ? 'level on max PF and record' : 'level on record and max PF');
  // playoff teams: out earlier picks earlier; a placement game (3rd, 5th...) splits a round; then the rule
  const place = {};
  if (po) po.rounds.forEach(rd => rd.games.forEach(g => { if (g.p && g.winner !== null && g.winner !== undefined) { place[g.winner] = g.p; place[g.loser] = g.p + 1; } }));
  const exitKey = (r) => po ? (po.exit[r.rid] !== undefined ? po.exit[r.rid] : 50) : 0;
  sortWithH2H(made, [exitKey, r => -(place[r.rid] || 0), prim, sec], H, note, 'same playoff finish, level on ' + (rule === 'pf' ? 'max PF and record' : 'record and max PF'));
  const all = miss.concat(made);
  const order = all.map(r => r.rid), slotOf = {}; order.forEach((rid, i) => slotOf[rid] = i + 1);

  /* Locked: true when no result still to come can move the slot.
     Missed the playoffs: once the regular season is over and the bracket is drawn, the order among them is fixed.
     Before that, only in the record order (points move every week) and only without divisions (a division winner can
     get in on a worse record): a team is locked when it is sure to miss the playoffs and every other team is sure to
     finish either below it or above it on record, from each side's best and worst possible record. A tie on record
     would go to points, which are not known yet, so a possible tie never counts as sure.
     Playoff teams: once they are out, every game of the round they went out in is decided, and any placement game
     they play is decided. The champion and the runner-up once the final is played. */
  const locked = {};
  const noDiv = !(st.divisions > 1);
  const roundDone = (r) => po && po.rounds[r - 1] && po.rounds[r - 1].games.every(g => !g.main || (g.winner !== null && g.winner !== undefined));
  all.forEach(r => {
    if (!field.has(r.rid)) {
      if (regDone) { locked[r.rid] = !!po; return; }
      if (rule === 'pf' || !noDiv) { locked[r.rid] = false; return; }
      const lo = r.w, hi = r.w + left;
      const surelyOut = rows.filter(o => o !== r && o.w > hi).length >= nPO;
      locked[r.rid] = surelyOut && rows.every(o => o === r || o.w + left < lo || o.w > hi);
      return;
    }
    if (!po) { locked[r.rid] = false; return; }
    if (po.champion === r.rid || po.runnerUp === r.rid) { locked[r.rid] = po.done; return; }
    const ex = po.exit[r.rid];
    if (ex === undefined) { locked[r.rid] = false; return; }
    const pg = po.rounds.some(rd => rd.games.some(g => g.p && g.p > 1 && (g.a === r.rid || g.b === r.rid) && (g.winner === null || g.winner === undefined)));
    locked[r.rid] = roundDone(ex) && !pg;
  });
  return { order, slotOf, note, locked, field, rows: all, projected: !po, regDone, final: !!(po && po.done), rule };
}
function draftOrderFromResults() {
  const r = draftOrderNow();
  return { order: r.order, slotOf: r.slotOf, missed: r.order.filter(rid => !r.field.has(rid)).length, rule: r.rule };
}
function sleeperDraftOrder() {
  const open = S.drafts.filter(d => d.status !== 'complete' && d.type !== 'snake_startup' && !((d.settings || {}).rounds > 8));
  open.sort((a, b) => (+a.season) - (+b.season));
  for (const d0 of open) {
    const d = (S.draftMeta && S.draftMeta[d0.draft_id]) || d0;
    const map = d.slot_to_roster_id;
    if (!map || typeof map !== 'object') continue;
    const slotOf = {}; const order = [];
    Object.keys(map).map(Number).sort((a, b) => a - b).forEach(s => { const rid = map[s]; if (rid !== null && rid !== undefined) { slotOf[+rid] = s; order.push(+rid); } });
    if (order.length >= S.rosters.length && new Set(order).size === order.length) return { season: +d.season, order, slotOf, source: 'sleeper', draftId: d0.draft_id, start: d.start_time || null };
  }
  return null;
}
function computeNextDraft() {
  S.draftNext = null;
  if (!isDynasty()) return null;
  const sl = sleeperDraftOrder();
  if (sl) { S.draftNext = sl; return sl; }
  // once the bracket is finished the order is a fact (until then it is a projection: see draftOrderNow)
  if (S.phase === 'offseason' && S.po && S.po.real) {
    const r = draftOrderFromResults();
    if (r) S.draftNext = { season: upcomingDraftSeason(), order: r.order, slotOf: r.slotOf, source: 'results', missed: r.missed, rule: r.rule };
  }
  return S.draftNext;
}

/* ================= the league that follows this one =================
   Sleeper starts a new league for each season, linked back by `previous_league_id`. Once a season is over, the
   page offers a way across if the manager's new league exists. */
async function findNextLeague() {
  S.nextLeague = null;
  const me = S.teamById && S.teamById[S.myRosterId];
  if (!me || !me.ownerId) return null;
  try {
    const lgs = await sl(`/user/${me.ownerId}/leagues/nfl/${(+S.season) + 1}`);
    const hit = (lgs || []).find(l => String(l.previous_league_id) === String(S.leagueId));
    if (hit) S.nextLeague = { id: hit.league_id, name: hit.name, status: hit.status, season: hit.season };
  } catch (e) { }
  return S.nextLeague;
}
function openNextLeague() {
  const n = S.nextLeague; if (!n) return;
  LS.set('last', n.id);
  S.view = 'home';
  const st = $('.splash .sp-status');
  boot(n.id, (m, p) => { if (st) st.textContent = m; });
}

/* ================= the bracket, drawn ================= */
function poTeamName(rid) { const t = S.teamById && S.teamById[rid]; return t ? t.name : ('Team ' + rid); }
/** A game's two scores for display: banked points for a finished leg, the live total for one being played. */
function poGameScores(g) {
  let a = g.pts.a, b = g.pts.b, live = false;
  if (g.live && g.a !== null && g.b !== null && S.liveWeek) {
    const A = S.teamById[g.a], B = S.teamById[g.b];
    if (A && B) { a += liveRoster(A, S.liveWeek).total; b += liveRoster(B, S.liveWeek).total; live = true; }
  }
  return { a, b, live };
}
/* A bracket is a tree, so it is laid out as one: round one fills the rows, and every later game sits half way between the two
   that feed it, joined by lines. `rounds[r][k]` is the game in slot k of round r, or null; its feeders are slots 2k and
   2k + 1 of the round before. A seed with a week off is a slot with one team in it. */
function bracketTree(o) {
  const R = o.rounds.length, me = S.myRosterId, champCol = !!o.end;
  const row = (x) => {
    const t = x.team, pts = x.pts !== undefined && x.pts !== null;
    return el('span.bk-t' + (x.won ? '.bk-won' : '') + (x.lost ? '.bk-lost' : '') + (t && t.rosterId === me ? '.bk-me' : ''),
      el('i.bk-sd', x.seed ? String(x.seed) : ''), t ? mark(t) : el('span.bk-no'),
      t ? el('button.bk-n', { type: 'button', title: t.name + ' · ' + t.owner, onclick: () => toTeam(t) }, t.name) : el('span.bk-n.bk-tbd', x.label || 'To be decided'),
      x.odds !== undefined ? el('small.bk-od', pct(x.odds, 0)) : null, pts ? el('b.bk-p' + (x.live ? '.p-live' : ''), fmt(x.pts, 1)) : x.bye ? el('small.bk-bye', 'bye') : null);
  };
  const box = g => el('div.bk-g' + (g.b ? '' : '.bk-solo') + (g.live ? '.bk-live' : ''), { title: g.tip || null }, g.tag ? el('small.bk-tag', g.tag) : null, row(g.a), g.b ? row(g.b) : null);
  const winner = g => g ? [g.a, g.b].find(x => x && x.team && (x.won || x.bye)) : null;
  const cells = [];
  o.rounds.forEach((list, r) => {
    const span = 1 << r, last = r === R - 1;
    for (let k = 0; k < 1 << (R - 1 - r); k++) {
      const g = list[k], w = winner(g);
      // the line out of a game carries its winner, in your colour when that is you
      const out = !g || (last && !champCol) ? '' : last ? '.bk-out' : k % 2 ? '.bk-up' : '.bk-down', lit = w ? w.team.rosterId === me ? '.bk-mine' : '.bk-lit' : '';
      cells.push(el('div.bk-c' + out + lit + (g && r && (o.rounds[r - 1][2 * k] || o.rounds[r - 1][2 * k + 1]) ? '.bk-in' + (g.a.team && g.b && g.b.team ? '.bk-set' : '') : ''), { style: { gridColumn: String(r + 1), gridRow: (2 + k * span) + ' / span ' + span } }, g ? box(g) : null));
    }
  });
  const rows = 1 << (R - 1);
  return scrollBox(el('div.bk', { style: { '--r': R, '--n': rows } }, el('div.bk-grid' + (champCol ? '.bk-has' : ''),
    o.heads.map((x, r) => el('div.bk-h', { style: { gridColumn: String(r + 1), gridRow: '1' } }, el('b', x.name), el('small', x.sub))),
    champCol ? el('div.bk-h.bk-eh', { style: { gridColumn: String(R + 1), gridRow: '1' } }, el('b', o.endName)) : null,
    cells, champCol ? el('div.bk-end', { style: { gridColumn: String(R + 1), gridRow: '2 / span ' + rows } }, o.end) : null,
    (o.extra || []).map((l, r) => l.length ? el('div.bk-x', { style: { gridColumn: String(r + 1), gridRow: String(2 + rows) } }, l.map(box)) : null))));
}
/** The team that won it, big, for the end of the tree. */
function bracketChamp(t, line) { return el('div.bk-ch', { style: teamVars(t) }, ico('cup'), bigMark(t), el('button.bk-n', { type: 'button', onclick: () => toTeam(t) }, t.name), line ? el('small', line) : null); }

/** Sleeper's bracket as a tree. The feeders are followed back from the final; anything they do not reach takes a free slot in its round. */
function bracketCard(opts) {
  opts = opts || {};
  const po = S.po;
  if (!po || !po.real) return null;
  const R = po.layout.R, sim = S.sim && S.sim.by && !opts.noOdds ? S.sim.by : null, rounds = [], used = new Set(), final = po.final;
  for (let r = 0; r < R; r++) rounds.push(new Array(1 << (R - 1 - r)).fill(null));
  const view = g => {
    const sc = poGameScores(g), show = g.played || sc.live, one = !show && !opts.noOdds && g.winner === null && g.a !== null && g.b !== null && g.weeks.length === 1;
    const p = one || (sc.live && g.weeks.length === 1 && g.winner === null) ? liveWinProb(S.teamById[g.a], S.teamById[g.b], g.weeks[0]).pA : null;
    const side = (rid, from, pts, odds) => ({
      team: rid !== null ? S.teamById[rid] : null, seed: rid !== null ? po.seedOf[rid] : null, won: g.winner !== null && g.winner === rid, lost: g.winner !== null && rid !== null && g.winner !== rid,
      label: from ? (from.kind === 'w' ? 'Winner' : 'Loser') + ' of ' + (feeders(from.m) || 'game ' + from.m) : null,
      pts: show && rid !== null ? pts : null, live: sc.live, odds: p === null ? undefined : odds
    });
    return { a: side(g.a, g.af, sc.a, p), b: side(g.b, g.bf, sc.b, 1 - p), live: g.live, tag: g.p === 3 ? '3rd place' : g.p > 3 ? ord(g.p) + ' place' : null };
  };
  const feeders = m => { const f = po.byId[m]; return f && f.a !== null && f.b !== null ? S.teamById[f.a].short + ' v ' + S.teamById[f.b].short : null; };
  const put = (g, r, k) => {
    rounds[r][k] = view(g); used.add(g.id);
    if (!r) return;
    [[g.a, g.af], [g.b, g.bf]].forEach(([rid, from], i) => {
      const src = from && from.kind === 'w' ? po.byId[from.m] : rid !== null ? po.rounds[r - 1].games.find(x => x.main && x.winner === rid) : null;
      if (src && src.r === r && !used.has(src.id)) put(src, r - 1, 2 * k + i);
      else if (rid !== null && !src) rounds[r - 1][2 * k + i] = { a: { team: S.teamById[rid], seed: po.seedOf[rid], bye: true }, b: null };
    });
  };
  if (final) put(final, R - 1, 0);
  // latest round first: placing a semifinal places the games that fed it
  po.rounds.slice().reverse().forEach(rd => rd.games.filter(g => g.main && !used.has(g.id)).forEach(g => { const at = rounds[rd.r - 1].indexOf(null); if (at >= 0) put(g, rd.r - 1, at); }));
  const extra = po.rounds.map(rd => rd.games.filter(g => !used.has(g.id) && (g.main || opts.all || rd.r === R)).map(view));
  const champ = po.champion !== null ? S.teamById[po.champion] : null, live = S.liveWeek && S.liveWeek > S.regEnd;
  const alive = sim && !champ ? Array.from(po.alive).filter(rid => sim[rid]).sort((a, b) => sim[b].title - sim[a].title).slice(0, 6) : [];
  const end = champ ? bracketChamp(champ, S.season + ' champion') : alive.length ? el('div.bk-race', alive.map(rid => { const t = S.teamById[rid], v = sim[rid].title; return el('div' + (rid === S.myRosterId ? '.bk-me' : ''), { style: teamVars(t) }, mark(t), el('span', t.name), el('b', pct(v, 0)), el('u', el('i', { style: { width: v * 100 + '%' } }))); })) : null;
  const note = champ ? champ.name + ' won it' : live ? 'live scores, with everyone still to play at his projection' : sim ? 'the percentages are the chance of winning that game' : 'top ' + po.field.length + ' teams';
  return card(opts.title || 'Playoff bracket', note, bracketTree({
    rounds, extra, end, endName: champ ? 'Champion' : 'To win it all',
    heads: po.rounds.map(rd => ({ name: rd.name, sub: (rd.weeks.length ? 'week ' + rd.weeks.join(' & ') : '') + (rd.weeks.includes(S.liveWeek) ? ', live' : '') }))
  }));
}
/** The same tree for a season the simulator played out, followed back from its final. */
function bracketView(sim) {
  const L = sim.bracket, R = L.length, rounds = [], extra = L.map(() => []); if (!R) return null;
  for (let r = 0; r < R; r++) rounds.push(new Array(1 << (R - 1 - r)).fill(null));
  const put = (g, r, k) => {
    const side = (x, pts) => ({ team: x.team, seed: x.seed, pts, won: g.win === x, lost: g.win !== x });
    rounds[r][k] = { a: side(g.a, g.aPts), b: side(g.b, g.bPts), tip: g.win.team.name + ' by ' + fmt(g.margin, 1) + [[g.a, g.aTop], [g.b, g.bTop]].filter(x => x[1]).map(([x, p]) => '\n' + x.team.name + ': ' + p.name + ' ' + fmt(p.pts, 1)).join('') };
    if (r) [g.a, g.b].forEach((x, i) => { const src = L[r - 1].games.find(y => y.win === x); if (src) put(src, r - 1, 2 * k + i); else rounds[r - 1][2 * k + i] = { a: { team: x.team, seed: x.seed, bye: true }, b: null }; });
  };
  put(L[R - 1].games[0], R - 1, 0);
  const c = sim.champion;
  return bracketTree({ rounds, extra, heads: L.map((x, i) => ({ name: !i && R > 2 && x.byes && x.byes.length ? 'Wild card' : x.name, sub: 'week ' + x.week })), endName: 'Champion', end: c ? bracketChamp(c.team, ord(c.seed) + ' seed, ' + c.w + '-' + c.l) : null });
}
/** A tone-coloured chip for a team's playoff status. */
function statusTag(rid) {
  const s = playoffStatus(rid);
  const col = s.tone === 'good' ? 'var(--good-text)' : s.tone === 'bad' ? 'var(--bad-text)' : null;
  return h('span.tag', { style: col ? { color: col, borderColor: col } : null }, s.label);
}
/** The small pill in the top bar: live when games are on, otherwise where the season stands. */
function statusPill() {
  if (S.liveWeek) {
    const r = S.liveWeek > S.regEnd ? poRoundOfWeek(S.liveWeek) : null;
    return h('span.live', h('i'), r ? r.round.name : 'Week ' + S.liveWeek);
  }
  const label = S.phase === 'offseason' ? 'Offseason' : S.phase === 'playoffs' ? 'Playoffs'
    : S.offseasonPre ? 'Offseason' : 'Week ' + Math.min(S.week, S.regEnd);
  return h('span.live.idle', h('i'), label);
}

/* ================= home-page pieces ================= */
/** Regular-season place by record, then points (the Standings order). */
function rankOfRoster(rid) {
  const order = S.teams.slice().sort((a, b) => (b.wins - a.wins) || (b.fpts - a.fpts));
  return order.findIndex(t => t.rosterId === rid) + 1;
}

/** The season in one card: who won, how you did, and what is next. */
function seasonRecapCard(me, opts) {
  opts = opts || {};
  const po = S.po && S.po.real ? S.po : null;
  const champ = po && po.champion !== null ? S.teamById[po.champion] : null;
  const ru = po && po.runnerUp !== null ? S.teamById[po.runnerUp] : null;
  const third = po && po.third !== null ? S.teamById[po.third] : null;
  const mine = me ? playoffStatus(me.rosterId) : null;
  const body = h('div', { style: { display: 'grid', gap: '14px' } },
    champ ? h('div.row', { style: { gap: '14px', flexWrap: 'nowrap' } },
      teamFace(champ, 54),
      h('div', { style: { minWidth: 0 } },
        h('div.tiny.muted', S.season + ' champion'),
        h('div', { style: { fontSize: '19px', fontWeight: 700 } }, champ.name),
        h('div.tiny.sec', [ru ? 'beat ' + ru.name : null, third ? 'third: ' + third.name : null].filter(Boolean).join(' · ')))) : null,
    h('div.row', { style: { gap: '8px' } },
      mine && po ? [h('span.tiny.muted', 'You:'), statusTag(me.rosterId)] : null,
      h('span.tiny.muted', champ ? 'The playoffs are over. Everything below reads the finished season and what it means for next year.'
        : 'The season is over. Everything below reads the finished season and what it means for next year.')),
    h('div.row', { style: { gap: '8px' } },
      opts.noLinks ? null : h('button.btn.sm', { onclick: () => goView('sim') }, 'Final bracket & standings →'),
      isDynasty() && S.draftNext ? h('button.btn.sm', { onclick: () => goView('draft') }, 'Next rookie draft order →') : null,
      S.nextLeague ? h('button.btn.pri.sm', { onclick: () => openNextLeague() }, 'Open ' + S.nextLeague.name + ' (' + S.nextLeague.season + ') →') : null));
  return card('Season complete', 'the ' + S.season + ' season is in the books', body);
}

/* ================= the next rookie draft, in order ================= */
function draftOrderCard() {
  if (!isDynasty()) return null;
  const dn = S.draftNext;
  const sleeper = dn && dn.source === 'sleeper';
  // Sleeper's own order is the fact; otherwise the order the league's rule makes, projected until the bracket is over
  const now = sleeper ? null : draftOrderNow();
  const season = sleeper ? dn.season : (dn ? dn.season : upcomingDraftSeason());
  const order = sleeper ? dn.order : now.order;
  const ownerOf = (orig, round) => S.teams.find(t => t.pickAssets.some(pk => pk.season === season && pk.round === round && pk.origRosterId === orig)) || null;
  const rows = order.map((rid, i) => {
    const T = S.teamById[rid]; if (!T) return null;
    const owner = ownerOf(rid, 1);
    const asset = owner ? owner.pickAssets.find(pk => pk.season === season && pk.round === 1 && pk.origRosterId === rid) : null;
    const inPO = now ? now.field.has(rid) : false;
    return {
      slot: i + 1, T, owner, asset, rec: `${T.wins}-${T.losses}${T.ties ? '-' + T.ties : ''}`,
      finish: S.po && S.po.real ? finishLabel(rid) : now && now.projected ? (inPO ? 'Playoff spot today' : 'Out today') : finishLabel(rid),
      locked: sleeper ? true : !!now.locked[rid], why: now ? now.note[rid] || '' : ''
    };
  }).filter(Boolean);
  const nLocked = rows.filter(r => r.locked).length;
  const cols = [
    { k: 'slot', h: 'Pick', num: true, rank: true, sort: r => r.slot, f: r => '1.' + String(r.slot).padStart(2, '0') },
    { k: 'lock', h: '', sortable: false, f: r => r.locked
      ? h('span.tag', { style: { color: 'var(--good-text)', borderColor: 'var(--good-text)' }, title: 'No result still to come can move this slot' }, 'Locked')
      : h('span.tiny.muted', { title: 'Still depends on games to come' }, 'open') },
    { k: 'T', h: 'Slot earned by', sort: r => r.T.name, f: r => teamCell(r.T) },
    // the numbers the order is built from stay in view in the Default view too; a phone still drops them
    { k: 'rec', prio: 2, keepSimple: true, h: 'Record', sort: r => r.T.wins + 0.5 * r.T.ties, f: r => r.rec },
    { k: 'pf', prio: 2, keepSimple: true, h: 'Max PF', num: true, tip: 'Max points for: what the best possible lineup would have scored each week. This is the points number the order uses.',
      sort: r => r.T.maxPts || r.T.fpts, bar: r => (r.T.maxPts || r.T.fpts) / Math.max(...rows.map(x => x.T.maxPts || x.T.fpts), 1), f: r => fmt(r.T.maxPts || r.T.fpts, 0) },
    { k: 'fin', prio: 2, keepSimple: true, h: 'Playoffs', sortable: false, f: r => h('span', r.finish, r.why ? h('div.tiny.muted', r.why) : null) },
    { k: 'own', h: 'Owned by', sort: r => r.owner ? r.owner.name : '', f: r => !r.owner ? h('span.muted', 'nobody') : r.owner.rosterId === r.T.rosterId ? h('span.muted', 'own pick') : h('span.row', { style: { gap: '7px', flexWrap: 'nowrap' } }, mark(r.owner), h('b', r.owner.name)) },
    { k: 'val', prio: 2, h: 'Value', num: true, sort: r => r.asset ? r.asset.value : 0, f: r => r.asset ? kfmt(r.asset.value) : '—' }
  ];
  const ruleObj = DRAFT_RULES.find(r => r.k === draftRule());
  const control = sleeper ? null : segmented(DRAFT_RULES.map(r => ({ k: r.k, label: r.label })), draftRule(), v => { setDraftRule(v); render(); });
  let src;
  if (sleeper) src = 'the order Sleeper has set for the ' + season + ' rookie draft';
  else if (now.final) src = 'final: missed the playoffs first (' + ruleObj.blurb + '), then the playoff teams by final playoff position, champion last';
  else if (now.projected) src = 'projected if the season ended today: missed the playoffs first (' + ruleObj.blurb + '), then the playoff teams, whose slots follow their playoff finish';
  else src = 'missed the playoffs first (' + ruleObj.blurb + '), then the playoff teams by how far they get, champion last';
  const lockNote = sleeper ? null : h('div.tiny.muted', { style: { marginTop: '8px', lineHeight: 1.5 } },
    nLocked ? nLocked + ' of ' + rows.length + ' slots are locked: no result still to come can move them. ' : 'No slot is locked yet. ',
    draftRule() === 'pf' && !now.regDone ? 'Max points for keep moving every week, so in this order nothing locks before the regular season ends.'
      : !now.regDone && (S.league.settings || {}).divisions > 1 ? 'With divisions, a division winner can make the playoffs on a worse record, so nothing locks before the regular season ends.'
        : !now.regDone ? 'A team locks once it cannot make the playoffs and no other team can finish level with it on record.'
          : 'A playoff team locks once its round, and any placement game it plays, is decided.');
  return card((now && now.projected ? 'Projected ' : '') + season + ' rookie draft order', src,
    h('div', table(cols, rows, { sortKey: 'slot', sortDir: 1, rowClass: r => r.T.rosterId === S.myRosterId ? 'mineline' : '' }), lockNote),
    control ? h('div.row', { style: { gap: '8px', alignItems: 'center' } }, h('span.tiny.muted', 'Order by'), control) : null);
}

/** Every team in the order it finished: the bracket from the top, then the rest by record. */
function finalPlaces() {
  const po = S.po && S.po.real ? S.po : null;
  const rows = S.teams.map(t => {
    const rid = t.rosterId;
    return {
      t, inField: po ? po.field.includes(rid) : false, ex: po ? (po.exit[rid] || 0) : 0,
      third: po && po.third === rid ? 1 : 0
    };
  });
  rows.sort((a, b) => (b.inField - a.inField) || (b.ex - a.ex) || (b.third - a.third)
    || (b.t.wins + 0.5 * b.t.ties - a.t.wins - 0.5 * a.t.ties) || (b.t.fpts - a.t.fpts));
  rows.forEach((r, i) => r.place = i + 1);
  return rows;
}
