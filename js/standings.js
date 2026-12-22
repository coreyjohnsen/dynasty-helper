"use strict";
/* ================= 4. STANDINGS ================= */
/** Every finished week of one team: { wk, pts, vs, opp, w } with w null for a tie or a week without an opponent. */
function weekResults(t) {
  const out = [];
  for (let w = 1; w <= S.lastWeek; w++) {
    const m = S.matchups[w] || [], a = m.find(x => x.roster_id === t.rosterId); if (!a) continue;
    const b = a.matchup_id ? m.find(x => x.matchup_id === a.matchup_id && x !== a) : null, pts = a.points || 0, vs = b ? b.points || 0 : 0;
    out.push({ wk: w, pts, vs, opp: b && S.teamById[b.roster_id], w: !b || pts === vs ? null : pts > vs });
  }
  return out;
}
/** Each team as a column as tall as its title chance, its best-known player standing on it. */
function titleRace() {
  const over = S.phase === 'offseason', po = S.po && S.po.real ? S.po : null;
  if (over || !S.sim || !S.sim.by) return null;
  const L = S.teams.slice().sort((a, b) => oddsOf(b).title - oddsOf(a).title || oddsOf(b).playoff - oddsOf(a).playoff), m = oddsOf(L[0]).title || 1;
  return el('section.p-race', el('h2', 'Title race', el('small', 'chance of winning it all, from ' + kfmt(S.sim.n || S.simN) + ' simulated seasons')), el('div.p-rc', { style: { '--n': L.length } }, L.map(t => {
    const o = oddsOf(t), star = stars(t, 1)[0], v = o.title;
    return el('button' + (t.rosterId === S.myRosterId ? '.p-me' : ''), { type: 'button', title: `${t.name}: ${pct(v, 1)} to win it, ${pct(o.playoff, 0)} to make the playoffs`, style: Object.assign(teamVars(t), { '--h': v / m }), onclick: () => toTeam(t) },
      star ? cutout(star) : null, el('span.p-col', el('b', pct(v, v > 0 && v < .1 ? 1 : 0))), el('span.p-cn', mark(t), el('span', t.name)));
  })));
}
/** Where each team finishes, as a row of bars from first to last. */
function finishBars(o, cut) {
  const d = o.seedDist.slice(1), m = Math.max(.01, ...d);
  return el('span.p-sd', { role: 'img', 'aria-label': 'Most likely finish: ' + ord(d.indexOf(Math.max(...d)) + 1) }, d.map((v, i) => el('i' + (i < cut ? '.p-in' : ''), { title: `${ord(i + 1)}: ${pct(v, 0)}`, style: { '--v': v / m } })));
}
function standingsTable() {
  const T = S.phase === 'offseason' && S.po && S.po.real ? finalPlaces().map(r => r.t) : tableOrder(), sim = S.phase !== 'offseason' && S.sim && S.sim.by, n = sim ? S.sim.playoffTeams : +(S.league.settings || {}).playoff_teams || 6, live = S.gamesPlayed > 0;
  const left = sim && S.lastWeek < S.regEnd, sos = left ? S.teams.map(t => oddsOf(t).sos || 0) : [], div = (S.league.settings || {}).divisions > 1;
  return el('section', el('h2', S.phase === 'offseason' && S.po && S.po.real ? 'Final standings' : 'Standings', live ? null : el('small', 'nothing played yet, so this is the projection')), el('div.p-tw', el('table.p-st', el('thead', el('tr', el('th', el('span.sr', 'Place')), el('th.p-nm', { scope: 'col' }, 'Team'), el('th', { scope: 'col' }, 'Record'),
    S.po && S.po.real ? el('th', { scope: 'col' }, 'Playoffs') : sim ? el('th', { scope: 'col' }, 'Playoffs') : null, live ? el('th', { scope: 'col' }, 'Points') : null, el('th', { scope: 'col', title: 'Projected points a week from the best lineup' }, 'Strength'),
    left ? el('th', { scope: 'col' }, 'Where they finish') : null, left ? el('th', { scope: 'col', title: 'The dot is this team; further right is harder' }, 'Schedule left') : null)),
    el('tbody', T.map((t, i) => { const o = sim ? oddsOf(t) : null; return el('tr' + (t.rosterId === S.myRosterId ? '.p-me' : '') + (i === n - 1 && !div && S.phase !== 'offseason' ? '.p-po' : ''), el('td.p-rk', String(i + 1)), el('td.p-nm', el('span.p-tl', teamBtn(t), el('span.p-fs', { 'aria-hidden': 'true' }, stars(t, 4).map(p => face(p))))), el('td', el('b', recordOf(t))),
      S.po && S.po.real ? el('td', statusTag(t.rosterId)) : sim ? el('td', el('span.p-pb', { style: teamVars(t) }, el('i', { style: { width: o.playoff * 100 + '%' } })), el('b', pct(o.playoff, 0))) : null, live ? el('td', fmt(t.fpts, 0)) : null, el('td', el('b', fmt(t.now, 1))),
      left ? el('td', finishBars(o, n)) : null, left ? el('td', el('span.p-sos', strip(sos, o.sos || 0))) : null); })))));
}
function scoreGrid() {
  const R = new Map(S.teams.map(t => [t, weekResults(t)])), all = [...R.values()].flat().map(x => x.pts), lo = Math.min(...all), hi = Math.max(...all), wks = []; if (!all.length) return null;
  for (let w = 1; w <= S.lastWeek; w++) if ([...R.values()].some(l => l.some(x => x.wk === w))) wks.push(w);
  return el('section', el('h2', 'Every score', el('small', 'filled when they won')), el('div.p-tw', el('table.p-hm', el('thead', el('tr', el('th.p-nm', { scope: 'col' }, 'Team'), wks.map(w => el('th', { scope: 'col' }, 'Wk ' + w)), el('th', { scope: 'col' }, 'Average'))), el('tbody', tableOrder().map(t => {
    const l = R.get(t); return el('tr' + (t.rosterId === S.myRosterId ? '.p-me' : ''), el('td.p-nm', teamBtn(t)), wks.map(w => { const x = l.find(y => y.wk === w); return x ? el('td' + (x.w ? '.p-w' : ''), { title: x.opp ? `Week ${w}: ${x.w === null ? 'tied' : x.w ? 'beat' : 'lost to'} ${x.opp.name}, ${fmt(x.pts, 1)} to ${fmt(x.vs, 1)}` : `Week ${w}`, style: Object.assign(teamVars(t), { '--v': (x.pts - lo) / (hi - lo || 1) }) }, fmt(x.pts, 0)) : el('td', ''); }),
      el('td', el('b', l.length ? fmt(mean(l.map(x => x.pts)), 1) : '–')));
  })))));
}
function viewStandings() {
  const out = h('div.pro'), race = titleRace(), wrap = el('div.p-pad.grid'), teams = S.teams.slice();
  if (race) out.append(race);
  out.append(wrap); wrap.append(standingsTable());
  if (!S.gamesPlayed) return out;
  const grid = scoreGrid(); if (grid) wrap.append(grid);
  teams.sort((a, b) => (b.wins - a.wins) || (b.fpts - a.fpts));
  const lucky = teams.slice().sort((a, b) => (b.luck || 0) - (a.luck || 0));

  const cols = [
    { k: 'rk', h: '#', num: true, sortable: false, f: (r, i) => h('b.mono', i + 1) },
    { k: 'name', h: 'Team', sort: r => r.name, f: r => teamCell(r) },
    S.po && S.po.real ? { k: 'po', h: 'Playoffs', sort: r => S.po.exit[r.rosterId] === undefined ? (S.po.seedOf[r.rosterId] ? 0 : 99) : -S.po.exit[r.rosterId], f: r => statusTag(r.rosterId) } : null,
    { k: 'wins', h: 'W', num: true, f: r => h('b.mono', r.wins) },
    { k: 'losses', h: 'L', num: true },
    { k: 'winPct', prio: 2, h: 'Pct', num: true, f: r => r.winPct === null ? '—' : r.winPct.toFixed(3).replace(/^0/, '') },
    { k: 'fpts', h: 'PF', num: true, f: r => fmt(r.fpts, 1) },
    { k: 'fptsAgainst', prio: 2, keepSimple: true, h: 'PA', num: true, f: r => fmt(r.fptsAgainst, 1) },
    { k: 'diff', prio: 2, h: 'Diff', num: true, sort: r => r.fpts - r.fptsAgainst, f: r => h('span', { class: r.fpts - r.fptsAgainst >= 0 ? 'up mono' : 'down mono' }, sgn(r.fpts - r.fptsAgainst, 1)) },
    { k: 'avgPts', h: 'PPG', num: true, f: r => fmt(r.avgPts, 1) },
    { k: 'ptsSd', prio: 2, h: 'Volatility', num: true, tip: 'Standard deviation of weekly scores: high means boom/bust', f: r => fmt(r.ptsSd, 1) },
    { k: 'allPlay', prio: 2, h: 'All-play', num: true, tip: 'Record if every team played every other team each week', f: r => r.allPlay === null ? '—' : h('span', h('b.mono', pct(r.allPlay, 1)), h('span.tiny.muted', ` ${r.apW}-${r.apL}`)) },
    { k: 'luck', prio: 2, keepSimple: true, h: 'Luck', num: true, tip: 'Wins above or below what the all-play record predicts', f: r => r.luck === null ? '—' : deltaTag(r.luck, 1, ' W') },
    { k: 'maxPts', prio: 2, keepSimple: true, h: 'Efficiency', num: true, tip: 'Points scored as a share of the best possible lineup each week', sort: r => r.maxPts ? r.fpts / r.maxPts : 0, f: r => r.maxPts ? pct(r.fpts / r.maxPts, 1) : '—' },
    { k: 'spark', prio: 2, h: 'Form', sortable: false, f: r => sparkline(r.weekly.filter(v => v !== null && v > 0).map(v => ({ v })), { w: 74, h: 22 }) }
  ].filter(Boolean);
  wrap.appendChild(card('Luck and form', 'every number here comes from weeks that are over', table(cols, teams, { sortKey: 'wins', sortDir: -1 })));
  wrap.appendChild(card('Schedule luck', 'wins above or below what playing everyone every week would have given',
    divBar(lucky.map(t => ({ label: t.name, v: t.luck, vl: sgn(t.luck, 1), tip: `<div class="k">${esc(t.name)}</div>Actual <b>${t.wins + 0.5 * t.ties}</b> wins<br>Expected <b>${fmt(t.expWins, 1)}</b> from all-play<br>All-play record <b>${t.apW}-${t.apL}</b>` })), { dec: 1, labelW: '170px' })));
  return out;
}

/** In the what-if, the roster page shows the roster as it would be — and this
 *  says, in one place, what is different from the real one: who arrived, who
 *  left and where they went, each with an undo. */
function hypRosterChanges(t) {
  if (!HYP.on || !S.base) return null;
  const into = [], outOf = [];
  Object.keys(HYP.moves).forEach(id => {
    const from = S.base.own[id], to = HYP.moves[id];
    if (to === t.rosterId && from !== t.rosterId) into.push({ id, from, kind: 'player' });
    if (from === t.rosterId && to !== t.rosterId) outOf.push({ id, to, kind: 'player' });
  });
  Object.keys(HYP.picks || {}).forEach(k => {
    const from = S.base.pickOwn[k], to = HYP.picks[k];
    if (to === t.rosterId && from !== t.rosterId) into.push({ id: k, from, kind: 'pick' });
    if (from === t.rosterId && to !== t.rosterId) outOf.push({ id: k, to, kind: 'pick' });
  });
  if (!into.length && !outOf.length) return null;

  const who = (rid) => rid === null || rid === undefined ? 'free agency' : ((S.teamById[rid] || {}).name || '?');
  const label = (x) => {
    if (x.kind === 'pick') { const [yr, rd, orig] = x.id.split('|'); return yr + ' ' + (ROUND_WORD[+rd] || rd + 'th') + ' (' + ((S.teamById[+orig] || {}).short || '?') + ')'; }
    const p = S.index[x.id] || ensurePlayer(x.id);
    return p.name;
  };
  const undo = (x) => h('button.btn.sm', {
    title: 'Put it back where it was',
    onclick: () => {
      hypUndoAsset(x.id); render();
    }
  }, 'Undo');
  const line = (x, dir) => {
    const p = x.kind === 'player' ? (S.index[x.id] || ensurePlayer(x.id)) : null;
    return h('div.hypline.' + dir,
      h('span.hypdir', dir === 'in' ? 'IN' : 'OUT'),
      p ? (isSimple() ? playerFace(p, { sm: true }) : posPill(p.pos)) : posPill('PICK'),
      h('span.hypnm', p ? pname(p, { face: false }) : label(x)),
      h('span.tiny.muted', dir === 'in' ? 'from ' + who(x.from) : 'to ' + who(x.to)),
      p ? h('span.mono.tiny', { style: { marginLeft: 'auto' } }, kfmt(Math.round(p.dv || 0))) : h('span', { style: { marginLeft: 'auto' } }),
      undo(x));
  };
  return card('What-if changes to this roster', into.length + ' in · ' + outOf.length + ' out. The roster below is shown as it would be',
    h('div', { style: { display: 'grid', gap: '6px' } },
      into.map(x => line(x, 'in')), outOf.map(x => line(x, 'out'))));
}
