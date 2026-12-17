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
   either Sleeper has set it (then it is Sleeper's), or it follows from the results.
   The usual dynasty rule is reverse standings for everyone who missed the playoffs,
   then the playoff teams in the order they went out, champion last. This is the same
   order the simulator draws for each of its seasons. */
function draftOrderFromResults() {
  const po = S.po; if (!po || !po.real) return null;
  const rows = S.rosters.map(r => {
    const s = r.settings || {};
    return { rid: r.roster_id, w: (s.wins || 0) + 0.5 * (s.ties || 0), pf: (s.fpts || 0) + (s.fpts_decimal || 0) / 100 };
  });
  const inField = new Set(po.field);
  const miss = rows.filter(r => !inField.has(r.rid)).sort((a, b) => (a.w - b.w) || (a.pf - b.pf));
  const made = rows.filter(r => inField.has(r.rid)).sort((a, b) => ((po.exit[a.rid] || 0) - (po.exit[b.rid] || 0)) || (a.w - b.w) || (a.pf - b.pf));
  const order = miss.concat(made).map(r => r.rid);
  const slotOf = {}; order.forEach((rid, i) => slotOf[rid] = i + 1);
  return { order, slotOf, missed: miss.length };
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
  if (S.phase === 'offseason') {
    const r = draftOrderFromResults();
    if (r) {
      // the next draft is the season after the one just played, unless that league year's draft has been played
      const season = (+S.season) + 1;
      S.draftNext = { season, order: r.order, slotOf: r.slotOf, source: 'results', missed: r.missed };
    }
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
function bracketGameView(g, opts) {
  opts = opts || {};
  const sim = S.sim && S.sim.by ? S.sim.by : null;
  const sc = poGameScores(g);
  const showPts = g.played || sc.live;
  const side = (rid, from, pts, other) => {
    const T = rid !== null ? S.teamById[rid] : null;
    const won = g.winner !== null && g.winner === rid, lost = g.winner !== null && rid !== null && g.winner !== rid;
    const seed = rid !== null ? S.po.seedOf[rid] : null;
    const label = T ? T.name : (from ? (from.kind === 'w' ? 'Winner of ' : 'Loser of ') + 'game ' + from.m : 'TBD');
    return h('div.brteam' + (won ? '.won' : '') + (lost ? '.lost' : '') + (rid !== null && rid === S.myRosterId ? '.mine' : '') + (rid === null ? '.tbd' : ''),
      { title: T ? T.name + ' · ' + T.owner : label },
      h('span.brseed', seed ? seed : ''),
      T ? teamFace(T, 20) : h('span.tface.brnone'),
      h('span.brname', T ? (isNarrow() ? T.short : matchupName(T)) : label),
      !showPts && sim && rid !== null && sim[rid] && g.winner === null && !opts.noOdds ? h('span.brodds', pct(sim[rid].title, 0)) : null,
      showPts && rid !== null ? h('span.brpts' + (sc.live ? '.brlive' : ''), fmt(pts, 1)) : null);
  };
  const tag = g.p === 3 ? '3rd place' : g.p && g.p > 3 ? ord(g.p) + ' place' : null;
  return h('div.brgame' + (g.live ? '.brlive' : '') + (g.main ? '' : '.minor'),
    tag ? h('div.brtag', tag) : null,
    side(g.a, g.af, sc.a), side(g.b, g.bf, sc.b));
}
/** The whole bracket as columns, one per round. */
function bracketCard(opts) {
  opts = opts || {};
  const po = S.po;
  if (!po || !po.real) return null;
  const cols = po.rounds.map(rd => {
    const games = rd.games.filter(g => opts.all || g.main || rd.r === po.layout.R);
    if (!games.length) return null;
    const wk = rd.weeks.length ? 'week ' + rd.weeks.join(' & ') : '';
    return h('div.brcol',
      h('div.brhead', h('b', rd.name), h('span.tiny.muted', wk)),
      h('div.brgames', games.map(g => bracketGameView(g, opts))));
  }).filter(Boolean);
  const champ = po.champion !== null ? S.teamById[po.champion] : null;
  const note = po.done && champ ? champ.name + ' won it'
    : S.liveWeek && S.liveWeek > S.regEnd ? 'scores are live, with unplayed players at their projections'
      : (S.sim && S.sim.by ? 'the percentages are each team\'s simulated title odds' : 'seeds on the left of each name');
  return card(opts.title || 'Playoff bracket', note,
    h('div', scrollBox(h('div.bracket', cols)),
      po.byes.length ? h('div.tiny.muted', { style: { marginTop: '10px' } }, 'Bye: ' + po.byes.map(r => poTeamName(r)).join(', ')) : null));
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
/** The "where you stand" tile that matches the phase: odds while there is a race, a result once there is not. */
function homeStandingKpi(me, simBy) {
  const st = playoffStatus(me.rosterId);
  if (S.phase === 'offseason') {
    if (!S.po || !S.po.real) return kpi('Final record', `${me.wins}-${me.losses}${me.ties ? '-' + me.ties : ''}`, 'season complete');
    return kpi('Your finish', st.label, st.seed ? 'seed ' + st.seed : 'regular season: ' + ord(rankOfRoster(me.rosterId)));
  }
  if (S.phase === 'playoffs' && S.po && S.po.real) {
    if (st.k === 'alive' || st.k === 'bye') return kpi('Title odds', simBy ? pct(simBy.title, 0) : '—', st.label + (simBy ? '' : S._simRun ? ' · simulating…' : ' · run the simulator'));
    return kpi('Playoffs', st.label, st.seed ? 'seed ' + st.seed : 'regular season: ' + ord(rankOfRoster(me.rosterId)));
  }
  return simBy ? kpi('Playoff odds', pct(simBy.playoff, 0), pct(simBy.title, 1) + ' title') : kpi('Playoff odds', '—', S._simRun ? 'simulating…' : 'run the simulator');
}
/** Regular-season place by record, then points (the Active Rankings order). */
function rankOfRoster(rid) {
  const order = S.teams.slice().sort((a, b) => (b.wins - a.wins) || (b.fpts - a.fpts));
  return order.findIndex(t => t.rosterId === rid) + 1;
}
/** Your first-round slot in the next rookie draft, once it is known. */
function homeDraftKpi(me) {
  const dn = S.draftNext;
  if (!isDynasty() || !dn) return null;
  const own = me.pickAssets.filter(pk => pk.season === dn.season).sort((a, b) => a.round - b.round);
  const first = own.find(pk => pk.origRosterId === me.rosterId && pk.round === 1) || own[0];
  if (!first) return kpi(dn.season + ' rookie draft', 'No picks', 'you hold none in this draft');
  return kpi(dn.season + ' rookie draft', first.slotLabel, (own.length === 1 ? '1 pick' : own.length + ' picks') + (dn.source === 'sleeper' ? ' · order set' : ' · from the results'));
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
  const dn = S.draftNext;
  if (!isDynasty() || !dn) return null;
  const N = dn.order.length;
  const ownerOf = (orig, round) => S.teams.find(t => t.pickAssets.some(pk => pk.season === dn.season && pk.round === round && pk.origRosterId === orig)) || null;
  const rows = dn.order.map((rid, i) => {
    const T = S.teamById[rid]; if (!T) return null;
    const owner = ownerOf(rid, 1);
    const asset = owner ? owner.pickAssets.find(pk => pk.season === dn.season && pk.round === 1 && pk.origRosterId === rid) : null;
    return { slot: i + 1, T, owner, asset, finish: finishLabel(rid), rec: `${T.wins}-${T.losses}${T.ties ? '-' + T.ties : ''}` };
  }).filter(Boolean);
  const cols = [
    { k: 'slot', h: 'Pick', num: true, sort: r => r.slot, f: r => h('b.mono', '1.' + String(r.slot).padStart(2, '0')) },
    { k: 'T', h: 'Slot earned by', sort: r => r.T.name, f: r => isNarrow() ? teamLine(r.T, 24) : teamCell(r.T) },
    { k: 'rec', prio: 2, h: 'Record', sort: r => r.T.wins, f: r => r.rec },
    { k: 'fin', prio: 2, h: 'Finish', sortable: false, f: r => h('span.tiny', r.finish) },
    { k: 'own', h: 'Owned by', sort: r => r.owner ? r.owner.name : '', f: r => !r.owner ? h('span.muted', 'nobody') : r.owner.rosterId === r.T.rosterId ? h('span.tiny.muted', 'own pick') : h('b.tiny', r.owner.name) },
    { k: 'val', h: 'Value', num: true, sort: r => r.asset ? r.asset.value : 0, f: r => r.asset ? kfmt(r.asset.value) : '—' }
  ];
  const src = dn.source === 'sleeper' ? 'the order Sleeper has set for the ' + dn.season + ' rookie draft'
    : 'worked out from the final results: teams that missed the playoffs by record (worst first), then the playoff teams in the order they went out';
  return card(dn.season + ' rookie draft order', src,
    table(cols, rows, { sortKey: 'slot', sortDir: 1 }));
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
