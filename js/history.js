"use strict";
/* ================= league history =================
   Sleeper starts a new league every season and links it to the last one through
   `previous_league_id`. Following that chain back gives the league's whole past:
   every champion, every manager's all-time record, and who has beaten whom.
   Managers are followed by their Sleeper account, not by roster slot, because a
   slot changes hands when someone leaves. Nothing is loaded until the page is opened. */
const HistUI = { data: null, loading: false, err: null, for: null, who: null, progress: '' };
const HIST_MAX = 15;   // seasons to follow back, at most

async function loadHistory() {
  if (HistUI.loading) return;
  HistUI.loading = true; HistUI.err = null; HistUI.for = S.leagueId; HistUI.progress = 'Finding past seasons...';
  const lid = S.leagueId;
  try {
    const seasons = [currentSeasonRecord()];
    let prev = S.league.previous_league_id, guard = 0;
    while (prev && prev !== '0' && guard++ < HIST_MAX) {
      HistUI.progress = 'Reading the ' + (+S.season - guard) + ' season...'; if (S.view === 'history') render();
      const rec = await pastSeasonRecord(prev);
      if (S.leagueId !== lid) return;
      if (!rec) break;
      seasons.push(rec);
      prev = rec.prev;
    }
    HistUI.data = buildHistory(seasons);
  } catch (e) { console.error(e); HistUI.err = String(e.message || e); }
  finally { HistUI.loading = false; if (S.leagueId === lid && S.view === 'history') render(); }
}

/** One season as plain data: who managed which roster, their record, the bracket's result and every game. */
function seasonShape(league, users, rosters, bracket, weeks) {
  const st = league.settings || {};
  const poStart = st.playoff_week_start || 15;
  const userById = {}; (users || []).forEach(u => userById[u.user_id] = u);
  const ownerOf = {}, mgr = {};
  (rosters || []).forEach(r => {
    const oid = r.owner_id || ('roster-' + r.roster_id);
    ownerOf[r.roster_id] = oid;
    const u = userById[r.owner_id] || {}; const s = r.settings || {};
    mgr[oid] = {
      oid, user: u.display_name || ('Team ' + r.roster_id), team: (u.metadata && u.metadata.team_name) || u.display_name || ('Team ' + r.roster_id),
      avatar: u.avatar ? 'https://sleepercdn.com/avatars/thumbs/' + u.avatar : null,
      w: s.wins || 0, l: s.losses || 0, t: s.ties || 0,
      pf: (s.fpts || 0) + (s.fpts_decimal || 0) / 100, pa: (s.fpts_against || 0) + (s.fpts_against_decimal || 0) / 100
    };
  });
  // the bracket: the championship is the game Sleeper marks p: 1 (or the last round's first game)
  const br = (bracket || []).filter(g => g && g.r);
  const R = br.length ? Math.max(...br.map(g => g.r)) : 0;
  const fin = br.find(g => g.p === 1) || br.find(g => g.r === R && !g.p) || null;
  const third = br.find(g => g.p === 3) || null;
  const field = new Set(); br.forEach(g => { if (g.r === 1 || !g.t1_from) { if (g.t1) field.add(g.t1); } if (g.r === 1 || !g.t2_from) { if (g.t2) field.add(g.t2); } });
  const exit = {};   // owner -> the round they went out in
  br.forEach(g => { if (g.l && (!g.p || g.p === 1)) exit[ownerOf[g.l]] = g.r; });
  const po = [];     // playoff games, for head-to-head
  br.forEach(g => { if (g.w && g.l && (!g.p || g.p === 1)) po.push({ w: ownerOf[g.w], l: ownerOf[g.l], r: g.r }); });
  // regular-season games, paired by matchup id
  const games = [];
  (weeks || []).forEach((ms, i) => {
    const wk = i + 1; if (wk >= poStart || !ms) return;
    const by = {}; ms.forEach(m => { if (m.matchup_id) (by[m.matchup_id] = by[m.matchup_id] || []).push(m); });
    Object.values(by).forEach(pair => {
      if (pair.length !== 2) return;
      const [a, b] = pair; if (!(a.points > 0 || b.points > 0)) return;
      games.push({ wk, a: ownerOf[a.roster_id], b: ownerOf[b.roster_id], ap: a.points || 0, bp: b.points || 0 });
    });
  });
  return {
    season: String(league.season), name: league.name, prev: league.previous_league_id || null, mgr, games, po,
    champion: fin && fin.w ? ownerOf[fin.w] : null, runnerUp: fin && fin.l ? ownerOf[fin.l] : null,
    third: third && third.w ? ownerOf[third.w] : null,
    field: new Set([...field].map(r => ownerOf[r])), exit, rounds: R, complete: !!(fin && fin.w)
  };
}
function currentSeasonRecord() {
  const weeks = []; for (let w = 1; w <= 18; w++) weeks.push(S.matchups[w] || []);
  return seasonShape(S.league, S.users, S.rosters, S._bracketRaw ? S._bracketRaw[0] : [], weeks);
}
async function pastSeasonRecord(id) {
  const league = await sl('/league/' + id);
  if (!league) return null;
  const st = league.settings || {};
  const last = Math.min(18, (st.playoff_week_start || 15) - 1);
  const wk = []; for (let w = 1; w <= last; w++) wk.push(w);
  const [users, rosters, bracket, weeks] = await Promise.all([
    sl('/league/' + id + '/users'), sl('/league/' + id + '/rosters'), sl('/league/' + id + '/winners_bracket').catch(() => []),
    Promise.all(wk.map(w => sl('/league/' + id + '/matchups/' + w).catch(() => [])))
  ]);
  return seasonShape(league, users, rosters, bracket, weeks);
}

/** Every season folded into all-time numbers, by manager. */
function buildHistory(seasons) {
  const all = {};
  const latest = {};   // a manager's most recent name and badge
  seasons.forEach(s => Object.values(s.mgr).forEach(m => { if (!latest[m.oid]) latest[m.oid] = m; }));
  const A = (oid) => all[oid] = all[oid] || { oid, seasons: 0, w: 0, l: 0, t: 0, pf: 0, pa: 0, gp: 0, titles: 0, finals: 0, playoffs: 0, best: null, bestSeason: null, titleYears: [] };
  seasons.forEach(s => {
    Object.values(s.mgr).forEach(m => {
      const a = A(m.oid); a.seasons++; a.w += m.w; a.l += m.l; a.t += m.t; a.pf += m.pf; a.pa += m.pa; a.gp += m.w + m.l + m.t;
      if (s.field.has(m.oid)) a.playoffs++;
      const fin = s.champion === m.oid ? 1 : s.runnerUp === m.oid ? 2 : s.third === m.oid ? 3 : null;
      if (fin && (a.best === null || fin < a.best)) { a.best = fin; a.bestSeason = s.season; }
    });
    if (s.champion) { A(s.champion).titles++; A(s.champion).titleYears.push(s.season); }
    if (s.champion) A(s.champion).finals++;
    if (s.runnerUp) A(s.runnerUp).finals++;
  });
  // head to head: regular season and playoffs kept apart, because a playoff win is the one people remember
  const h2h = {};
  const H = (a, b) => { const k = a + '|' + b; return h2h[k] = h2h[k] || { w: 0, l: 0, t: 0, pf: 0, pa: 0, pw: 0, pl: 0 }; };
  const weekly = [];
  seasons.forEach(s => {
    s.games.forEach(g => {
      const x = H(g.a, g.b), y = H(g.b, g.a);
      x.pf += g.ap; x.pa += g.bp; y.pf += g.bp; y.pa += g.ap;
      if (g.ap > g.bp) { x.w++; y.l++; } else if (g.bp > g.ap) { y.w++; x.l++; } else { x.t++; y.t++; }
      weekly.push({ season: s.season, wk: g.wk, oid: g.a, pts: g.ap, opp: g.b, opts: g.bp });
      weekly.push({ season: s.season, wk: g.wk, oid: g.b, pts: g.bp, opp: g.a, opts: g.ap });
    });
    s.po.forEach(g => { H(g.w, g.l).pw++; H(g.l, g.w).pl++; });
  });
  return { seasons, all, latest, h2h, weekly };
}
function histName(m) { return m ? (useUsernames() ? m.user : m.team) : '?'; }
function histFace(m, size) {
  // a manager still in the league gets the league's own badge colours
  const t = S.teams.find(x => x.ownerId === m.oid);
  return teamFace(t || { short: abbrev(histName(m), '?'), avatar: m.avatar, rosterId: 7 }, size || 30);
}

function viewHistory() {
  const wrap = h('div.grid');
  if (HistUI.for !== S.leagueId) { HistUI.data = null; HistUI.who = null; }
  if (!HistUI.data) {
    if (!HistUI.loading && !HistUI.err) setTimeout(loadHistory, 0);
    wrap.appendChild(card('League history', null, HistUI.err
      ? h('div.empty', 'Could not read the past seasons: ' + HistUI.err, h('div', { style: { marginTop: '10px' } }, h('button.btn.sm', { onclick: () => { HistUI.err = null; loadHistory(); } }, 'Try again')))
      : h('div.empty', { style: { padding: '30px 18px' } }, h('span.spin'), h('div', { style: { marginTop: '10px' } }, HistUI.progress || 'Loading...'))));
    return wrap;
  }
  const D = HistUI.data;
  const myOid = (S.teamById[S.myRosterId] || {}).ownerId;
  const who = HistUI.who && D.all[HistUI.who] ? HistUI.who : (D.all[myOid] ? myOid : Object.keys(D.all)[0]);
  const L = (oid) => D.latest[oid];
  const done = D.seasons.filter(s => s.complete);
  const n = D.seasons.length;

  const rows = Object.values(D.all).map(a => Object.assign({ m: L(a.oid), pct: a.gp ? (a.w + 0.5 * a.t) / a.gp : 0, ppg: a.gp ? a.pf / a.gp : 0 }, a));
  rows.sort((x, y) => (y.titles - x.titles) || (y.pct - x.pct));
  const most = rows.slice().sort((x, y) => (y.titles - x.titles) || (y.finals - x.finals))[0];
  const me = D.all[myOid];

  wrap.appendChild(h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fit,minmax(min(160px,100%),1fr))' } },
    kpi('Seasons', String(n), n === 1 ? 'this league has no earlier season on Sleeper' : D.seasons[n - 1].season + ' to ' + D.seasons[0].season),
    most && most.titles ? kpi('Most titles', histName(most.m), most.titles + (most.titles === 1 ? ' title' : ' titles') + ' · ' + most.titleYears.join(', ')) : kpi('Most titles', '—', 'no champion yet'),
    me ? kpi('Your all-time record', `${me.w}-${me.l}${me.t ? '-' + me.t : ''}`, pct(me.gp ? (me.w + 0.5 * me.t) / me.gp : 0, 0) + ' · ' + me.seasons + (me.seasons === 1 ? ' season' : ' seasons')) : null,
    me ? kpi('Your titles', String(me.titles), me.titles ? me.titleYears.join(', ') : me.playoffs + ' playoff trip' + (me.playoffs === 1 ? '' : 's')) : null));

  // ---- champions ----
  const champRows = D.seasons.map(s => ({ s, c: s.champion ? s.mgr[s.champion] : null, r: s.runnerUp ? s.mgr[s.runnerUp] : null, mine: s.mgr[myOid] || null }));
  wrap.appendChild(card('Champions', 'every season this league has on Sleeper, newest first',
    table([
      { k: 'season', h: 'Season', sort: r => r.s.season, f: r => h('b.rec-n', r.s.season) },
      { k: 'champ', h: 'Champion', sort: r => r.c ? histName(r.c) : '', f: r => r.c
        ? h('div.row', { style: { gap: '8px', flexWrap: 'nowrap' } }, histFace(r.c), h('span', h('b', histName(r.c)), h('span.tiny.muted', ' ' + r.c.w + '-' + r.c.l + (r.c.t ? '-' + r.c.t : ''))))
        : h('span.tiny.muted', r.s.season === String(S.season) ? 'in progress' : 'no bracket on Sleeper') },
      { k: 'ru', prio: 2, h: 'Runner-up', sort: r => r.r ? histName(r.r) : '', f: r => r.r ? histName(r.r) : '—' },
      { k: 'you', h: 'You', sort: r => r.mine ? r.mine.w : -1, f: r => {
        if (!r.mine) return h('span.tiny.muted', 'not in the league');
        const fin = r.s.champion === myOid ? 'Champion' : r.s.runnerUp === myOid ? 'Runner-up' : r.s.third === myOid ? '3rd place'
          : r.s.exit[myOid] ? 'Out in round ' + r.s.exit[myOid] : r.s.complete && !r.s.field.has(myOid) ? 'Missed playoffs' : '';
        return h('span.tiny', r.mine.w + '-' + r.mine.l + (r.mine.t ? '-' + r.mine.t : '') + (fin ? ' · ' + fin : ''));
      } }
    ], champRows, { sortKey: 'season', sortDir: -1 })));

  // ---- all-time standings ----
  wrap.appendChild(card('All-time standings', 'regular-season records added up across every season; titles and finals from the playoff bracket',
    table([
      { k: 'm', h: 'Manager', sort: r => histName(r.m), f: r => h('div.row', { style: { gap: '8px', flexWrap: 'nowrap' } }, histFace(r.m), h('span', { style: r.oid === myOid ? { fontWeight: 700 } : null }, histName(r.m))) },
      { k: 'seasons', prio: 2, h: 'Seasons', num: true, sort: r => r.seasons, f: r => r.seasons },
      { k: 'rec', h: 'Record', num: true, sort: r => r.pct, f: r => h('span.mono', `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`) },
      { k: 'pct', h: 'Win %', num: true, sort: r => r.pct, bar: r => r.pct, f: r => pct(r.pct, 0) },
      { k: 'ppg', prio: 2, h: 'Pts/game', num: true, sort: r => r.ppg, f: r => fmt(r.ppg, 1) },
      { k: 'po', prio: 2, h: 'Playoffs', num: true, sort: r => r.playoffs, f: r => r.playoffs },
      { k: 'fin', prio: 2, h: 'Finals', num: true, sort: r => r.finals, f: r => r.finals },
      { k: 'titles', h: 'Titles', num: true, sort: r => r.titles, f: r => r.titles ? h('b.cupn', ico('cup'), r.titles) : h('span.muted', '0') }
    ], rows, { sortKey: 'titles', sortDir: -1, rowClass: r => r.oid === myOid ? 'mineline' : '' })));

  // ---- head to head ----
  const opts = rows.map(r => ({ oid: r.oid, label: histName(r.m) }));
  const vs = Object.keys(D.all).filter(o => o !== who).map(o => {
    const x = D.h2h[who + '|' + o] || { w: 0, l: 0, t: 0, pf: 0, pa: 0, pw: 0, pl: 0 };
    return Object.assign({ oid: o, m: L(o), gp: x.w + x.l + x.t }, x);
  }).filter(r => r.gp || r.pw || r.pl);
  wrap.appendChild(card('Head to head', 'every regular-season meeting, and playoff meetings counted apart',
    h('div', { style: { display: 'grid', gap: '10px' } },
      h('label.fld', { style: { maxWidth: '320px' } }, 'Manager', h('select', { onchange: e => { HistUI.who = e.target.value; render(); } },
        opts.map(o => h('option', { value: o.oid, selected: o.oid === who }, o.label + (o.oid === myOid ? ' (you)' : ''))))),
      vs.length ? table([
        { k: 'm', h: 'Against', sort: r => histName(r.m), f: r => h('div.row', { style: { gap: '8px', flexWrap: 'nowrap' } }, histFace(r.m), histName(r.m)) },
        { k: 'rec', h: 'Record', num: true, sort: r => r.gp ? (r.w + 0.5 * r.t) / r.gp : 0, bar: r => r.gp ? (r.w + 0.5 * r.t) / r.gp : 0, f: r => h('b.mono', { class: r.w > r.l ? 'up' : r.w < r.l ? 'down' : '' }, `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`) },
        { k: 'pf', prio: 2, h: 'Points for', num: true, sort: r => r.pf, f: r => fmt(r.pf, 1) },
        { k: 'pa', prio: 2, h: 'Against', num: true, sort: r => r.pa, f: r => fmt(r.pa, 1) },
        { k: 'po', h: 'Playoffs', num: true, sort: r => r.pw - r.pl, f: r => r.pw || r.pl ? h('span.mono', r.pw + '-' + r.pl) : h('span.muted', '—') }
      ], vs, { sortKey: 'rec', sortDir: -1 }) : h('div.empty', 'No games on record for this manager.'))));

  // ---- records ----
  if (D.weekly.length) {
    const top = D.weekly.slice().sort((a, b) => b.pts - a.pts).slice(0, 5);
    const low = D.weekly.filter(x => x.pts > 0).sort((a, b) => a.pts - b.pts).slice(0, 5);
    const blow = D.weekly.filter(x => x.pts > x.opts).sort((a, b) => (b.pts - b.opts) - (a.pts - a.opts)).slice(0, 5);
    const line = (x, extra) => h('div.row', { style: { gap: '8px', flexWrap: 'nowrap', padding: '5px 0', borderBottom: '1px solid var(--border)' } },
      histFace(L(x.oid)), h('span', { style: { flex: 1, minWidth: 0 } }, h('b', histName(L(x.oid))), h('span.tiny.muted', { style: { display: 'block' } }, '' + x.season + ' week ' + x.wk + ' vs ' + histName(L(x.opp)))),
      h('b.rec-n', extra));
    wrap.appendChild(h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fit,minmax(min(300px,100%),1fr))' } },
      card('Highest scores', 'regular season, every season', top.map(x => line(x, fmt(x.pts, 1)))),
      card('Biggest blowouts', 'winning margin', blow.map(x => line(x, '+' + fmt(x.pts - x.opts, 1)))),
      card('Lowest scores', 'a week anyone would rather forget', low.map(x => line(x, fmt(x.pts, 1))))));
  }
  return wrap;
}
