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
/** Every score a team has put up, as ticks on the league's own scale, with its average in its colour. */
function scoreStrip(l, avg, lo, hi) {
  const x = v => 3 + (v - lo) / (hi - lo || 1) * 94;
  return el('span.p-strip', { role: 'img', 'aria-label': `from ${fmt(Math.min(...l), 0)} to ${fmt(Math.max(...l), 0)}` }, l.map(v => el('i', { style: { left: x(v) + '%' } })), el('b', { style: { left: x(avg) + '%' } }));
}
/** The last few results, oldest first. */
function formDots(l) {
  return el('span.p-fm', l.slice(-5).map(x => el('i' + (x.w ? '.w' : x.w === false ? '.l' : ''), { title: `Week ${x.wk}: ${fmt(x.pts, 1)}` + (x.opp ? ` to ${fmt(x.vs, 1)} against ${x.opp.name}` : '') }, x.w ? 'W' : x.w === false ? 'L' : 'T')));
}
/** What the standings leave out: who has been lucky, how steady they are, how they are going, and how much of their best lineup they start. */
function luckTable() {
  const R = new Map(S.teams.map(t => [t, weekResults(t)])), all = [...R.values()].flat().map(x => x.pts), lo = Math.min(...all), hi = Math.max(...all), most = Math.max(...S.teams.map(t => Math.abs(t.luck || 0)), .5), won = t => t.wins + .5 * t.ties;
  return table([
    { k: 'name', h: 'Team', sort: t => t.name, f: t => teamCell(t, { sub: false }) },
    { k: 'luck', h: 'Luck', num: true, div: true, phoneBar: true, tip: 'Wins above or below what the all-play record earns', bar: t => (t.luck || 0) / most, f: t => t.luck === null ? '–' : h('span', { class: +t.luck.toFixed(1) > 0 ? 'up' : +t.luck.toFixed(1) < 0 ? 'down' : 'flat' }, +t.luck.toFixed(1) === 0 ? '0' : sgn(t.luck, 1)) },
    { k: 'wins', h: 'Wins', num: true, sort: won, f: t => h('b', String(won(t))) },
    { k: 'expWins', h: 'Earned', num: true, tip: 'The wins they would have if every team played every other team each week', f: t => t.expWins === null || t.expWins === undefined ? '–' : fmt(t.expWins, 1) },
    { k: 'allPlay', prio: 2, h: 'All-play', num: true, tip: 'Record if every team played every other team each week', f: t => t.allPlay === null ? '–' : `${t.apW}-${t.apL}` },
    { k: 'form', prio: 2, keepSimple: true, h: 'Last five', sortable: false, f: t => formDots(R.get(t)) },
    { k: 'avgPts', prio: 2, keepSimple: true, h: 'Average', num: true, f: t => h('b', fmt(t.avgPts, 1)) },
    { k: 'range', prio: 2, keepSimple: true, h: 'Every score, low to high', sortable: false, f: t => { const l = R.get(t).map(x => x.pts); return l.length ? scoreStrip(l, mean(l), lo, hi) : '–'; } },
    { k: 'ptsSd', prio: 2, h: 'Swing', num: true, tip: 'How far a usual week lands from the average: high means boom or bust', f: t => '±' + fmt(t.ptsSd, 0) },
    { k: 'fptsAgainst', prio: 2, keepSimple: true, h: 'Points against', num: true, f: t => fmt(t.fptsAgainst, 0) },
    { k: 'maxPts', prio: 2, keepSimple: true, h: 'Of best lineup', num: true, tip: 'Points scored as a share of the best possible lineup each week', sort: t => t.maxPts ? t.fpts / t.maxPts : 0, f: t => t.maxPts ? pct(t.fpts / t.maxPts, 0) : '–' }
  ], S.teams, { sortKey: 'luck', sortDir: -1 });
}
function viewStandings() {
  const out = h('div.pro'), race = titleRace(), wrap = el('div.p-pad.grid');
  if (race) out.append(race);
  out.append(wrap); wrap.append(standingsTable());
  if (!S.gamesPlayed) return out;
  const grid = scoreGrid(); if (grid) wrap.append(grid);
  wrap.appendChild(card('Luck and form', 'luck is wins above or below what playing every team every week would have earned', luckTable()));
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
