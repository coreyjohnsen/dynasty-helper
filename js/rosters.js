"use strict";
/* ================= 1. ROSTERS ================= */
const RosterUI = { team: null, sort: 'dv', group: true };
/** A team's colour across the page with its best players in it. */
function teamHero(t, line) {
  const top = stars(t, 7);
  return el('section.p-hero.p-one', { style: teamVars(t) }, cutGroup(top, '.p-wide'), el('div.p-h-txt', el('h1', t.name), el('p', S.gamesPlayed ? recordOf(t) + (t.window ? ', ' + String(t.window).toLowerCase() : '') : t.window || ''), line ? el('p', line) : null));
}
/** Six numbers about a team and its place in the league on each. */
function teamFacts(t) {
  const n = S.teams.length, rk = (f, low) => { const v = f(t); return S.teams.filter(x => low ? f(x) < v : f(x) > v).length + 1; }, o = oddsOf(t), race = S.phase !== 'offseason' && o;
  const f = [[fmt(t.now, 1), 'points a week', rk(x => x.now)], [kfmt(Math.round(t.totalValue)), 'total value', rk(x => x.totalValue)]];
  if (isDynasty()) f.push([t.age ? fmt(t.age, 1) : '–', 'average age', rk(x => x.age || 99, true)], [kfmt(Math.round(t.pickCapital)), 'in draft picks', rk(x => x.pickCapital)]);
  else f.push([S.gamesPlayed ? fmt(t.avgPts, 1) : '–', 'points a game so far', S.gamesPlayed ? rk(x => x.avgPts || 0) : null], [S.gamesPlayed && t.luck !== null ? sgn(t.luck, 1) : '–', 'wins from luck', S.gamesPlayed ? rk(x => x.luck || 0) : null]);
  if (race) f.push([pct(o.playoff, 0), 'make the playoffs', rk(x => oddsOf(x).playoff)], [pct(o.title, o.title > 0 && o.title < .1 ? 1 : 0), 'win the title', rk(x => oddsOf(x).title)]);
  else if (S.phase === 'offseason') { const st = playoffStatus(t.rosterId); f.push([ord(rankOfRoster(t.rosterId)), 'in the regular season', null], [st && S.po && S.po.real ? st.label : recordOf(t), S.po && S.po.real ? 'how it ended' : 'record', null]); }
  else f.push([ord(t.powerRank), 'in power', null], [ord(isDynasty() ? t.futureRank : t.valueRank), isDynasty() ? 'in 2-3 years' : 'in value', null]);
  return el('section.p-facts', f.map(([a, b, c]) => el('div', el('b' + (String(a).length > 6 ? '.p-long' : ''), a), el('span', b), c ? el('i' + (c <= 3 ? '.p-top' : c >= n - 2 ? '.p-low' : ''), ord(c)) : null)));
}
/** Every player placed by age and scoring, drawn as their own face. */
function ageMap(t) {
  const N0 = isNarrow(), W = 860, H = N0 ? 900 : 460, k = N0 ? 1.75 : 1, P = t.players.filter(p => POS4.includes(p.pos) && p.age && ((p.dv || 0) > 500 || (p.ppg || 0) > 6)).sort((a, b) => (b.dv || 0) - (a.dv || 0)).slice(0, 26);
  if (P.length < 3) return el('p.p-mut', 'Not enough priced players to draw.');
  const a0 = Math.min(20.5, ...P.map(p => p.age - .5)), a1 = Math.max(35, ...P.map(p => p.age + 1)), m = Math.max(24, ...P.map(p => (p.ppg || 0) + 2)), px = a => 46 * k + (a - a0) / (a1 - a0) * (W - 80 * k), py = v => H - 40 * k - v / m * (H - 60 * k);
  const N = P.map(p => ({ p, r: (15 + Math.sqrt((p.dv || 0) / 10000) * 33) * k, x: px(p.age), y: py(p.ppg || 0) }));
  // push overlapping faces apart, the more valuable one moving less
  for (let i = 0; i < 160; i++) {
    N.forEach((u, j) => { for (let q = j + 1; q < N.length; q++) { const v = N[q], dx = v.x - u.x || .1, dy = v.y - u.y || .1, d = Math.hypot(dx, dy), g = u.r + v.r + 1 - d; if (g > 0) { const f = g / d * .5; v.x += dx * f * .8; v.y += dy * f * .5; u.x -= dx * f * .35; u.y -= dy * f * .2; } } });
    N.forEach(u => { u.x = clamp(u.x, u.r + 28 * k, W - u.r); u.y = clamp(u.y, u.r, H - 30 * k - u.r); });
  }
  const X = a => px(a) / W * 100 + '%', Y = v => py(v) / H * 100 + '%', yr = []; for (let y = Math.ceil(a0 / 2) * 2; y < a1; y += 2) yr.push(y);
  return el('div.p-am', { style: { aspectRatio: W + '/' + H } }, el('span.p-am-z', { style: { left: X(a0), right: 100 - px(27) / W * 100 + '%' } }, isDynasty() ? 'Building years' : 'Under 27'), el('span.p-am-z.p-b', { style: { left: X(27), right: 0 } }, isDynasty() ? 'Win now' : '27 and over'),
    [5, 10, 15, 20].filter(v => v < m).map(v => el('span.p-am-y', { style: { top: Y(v) } }, String(v))), yr.map(y => el('span.p-am-x', { style: { left: X(y) } }, String(y))),
    N.map(u => el('button.p-am-p', { type: 'button', style: { left: u.x / W * 100 + '%', top: u.y / H * 100 + '%', width: u.r * 2 / W * 100 + '%' }, title: `${u.p.name}: ${Math.floor(u.p.age)}, ${fmt(u.p.ppg || 0, 1)} a week, worth ${kfmt(Math.round(u.p.dv || 0))}`, onclick: () => openMan(u.p) }, face(u.p), u.r > (k > 1 ? 31 : 24) * k ? el('b', lastName(u.p.name)) : null)));
}
function picksGrid(t) {
  const ys = [...new Set(S.teams.flatMap(x => x.pickAssets.map(p => p.season)))].sort(), rs = [...new Set(S.teams.flatMap(x => x.pickAssets.map(p => p.round)))].sort((a, b) => a - b).slice(0, 5);
  if (!ys.length) return null;
  return el('section', el('h2', 'Draft picks'), el('table.p-pk', el('thead', el('tr', el('th', el('span.sr', 'Season')), rs.map(r => el('th', { scope: 'col' }, ord(r))))), el('tbody', ys.map(y => el('tr', el('th', { scope: 'row' }, String(y)), rs.map(r => {
    const l = t.pickAssets.filter(p => p.season === y && p.round === r), from = l.filter(p => p.origRosterId !== t.rosterId).map(p => (S.teamById[p.origRosterId] || {}).name).filter(Boolean);
    return el('td' + (l.length ? '' : '.p-no') + (l.length > 1 ? '.p-xx' : ''), { title: l.map(p => p.label).join(', ') || null }, l.length ? el('b', (l.length > 1 ? l.length + '× ' : '') + kfmt(Math.round(sum(l.map(p => p.dv || p.value || 0))))) : 'traded', from.length ? el('small', 'from ' + from.join(', ')) : null);
  }))))));
}
function viewRoster() {
  const teams = S.teams, mine = S.teamById[S.myRosterId];
  if (RosterUI.team === null || !S.teamById[RosterUI.team]) RosterUI.team = (mine || teams[0]).rosterId;
  const t = S.teamById[RosterUI.team], n = teams.length, out = h('div.pro');
  out.append(teamSwitch('Teams', (mine ? [mine] : []).concat(teams.filter(x => x !== mine).sort((a, b) => a.powerRank - b.powerRank)), t, x => { RosterUI.team = x.rosterId; render(); }), teamHero(t), teamFacts(t));
  out.append(el('div.p-cols', el('section', el('h2', 'Now or later', el('small', 'points a week by age; a bigger face is worth more')), ageMap(t)), el('aside',
    el('section', el('h2', 'Against the league', el('small', 'starters, points a week')), POS4.map(pos => el('div.p-ps', el('b', pos), strip(teams.map(x => x.posNow[pos]), t.posNow[pos]), el('span', fmt(t.posNow[pos], 1)), el('i', ord(t.posNow[pos + 'Rank']))))),
    isDynasty() ? picksGrid(t) : null)));
  const body = el('div.p-pad.grid'), changes = hypRosterChanges(t), inj = injuryReportCard(t);
  if (changes) body.append(changes);
  body.append(el('section', el('h2', 'Roster', el('small', t.players.length + ' players'), isSimple() ? null : el('span.p-right', segmented([{ k: true, label: 'By position' }, { k: false, label: 'All together' }], RosterUI.group, v => { RosterUI.group = v; render(); }))), rosterTable(t)));
  if (inj) body.append(foldOnPhone('ros-inj', inj));
  out.append(body); return out;
}
/** Projected points a player is expected to miss, ROS regular season, because of injury. */
function pointsLost(p) {
  const cw = injCurrentWeek(); let lost = 0;
  for (let k = cw; k <= (S.horizon || S.regEnd); k++) {
    const base = p.wk ? (p.wk[k] ? p.wk[k].p : 0) : (p.flat !== undefined ? p.flat : (p.ppgHealthy !== undefined ? p.ppgHealthy : p.ppg || 0));
    lost += base * (1 - availability(p, k));
  }
  return lost;
}
/** Who on this roster is hurt, when each is due back, and what it costs the lineup. */
function injuryReportCard(t) {
  const hurt = t.players.filter(p => p.inj).map(p => ({
    p, slot: t.taxi.has(p.id) ? 'TAXI' : t.ir.has(p.id) ? 'IR' : t.starterIds.has(p.id) ? 'START' : 'BN',
    missed: gamesMissed(p), lost: pointsLost(p)
  }));
  if (!hurt.length) return null;
  const tbl = table([
    { k: 'name', h: 'Player', sort: r => r.p.name, f: r => h('div.row', { style: { gap: '7px', flexWrap: 'nowrap' } },
      isSimple() ? playerFace(r.p) : posPill(r.p.pos), pname(r.p, { face: false, style: { fontWeight: 560 } }), injuryTag(r.p.injury, r.p, { full: true })) },
    { k: 'slot', prio: 2, h: 'Role', sort: r => r.slot, f: r => h('span.tag', r.slot) },
    { k: 'body', prio: 2, keepSimple: true, h: 'Injury', sort: r => r.p.inj.body || '', f: r => h('span.tiny', r.p.inj.body || '—') },
    { k: 'back', h: 'Back', sort: r => r.p.inj.kind === 'day' ? injCurrentWeek() : r.p.inj.R, f: r => r.p.inj.kind === 'day' ? h('span.tiny.muted', r.p.inj.pNow >= 0.8 ? 'Likely plays' : 'Likely sits')
      : h('div', h('b', r.p.inj.label), r.p.inj.retDate ? h('div.tiny.muted', fmtDay(r.p.inj.retDate)) : null) },
    { k: 'missed', h: 'Games out', num: true, sort: r => r.missed, f: r => r.p.inj.season ? 'Rest of year' : fmt(r.missed, 1) },
    { k: 'lost', prio: 2, keepSimple: true, h: 'Pts lost', num: true, sort: r => r.lost, f: r => fmt(r.lost, 0) },
    { k: 'src', prio: 2, h: 'Source', sort: r => r.p.inj.src, f: r => h('span.tiny.muted', r.p.inj.espn && r.p.inj.retDate ? 'ESPN' : r.p.inj.src === 'note' ? 'Notes' : r.p.inj.src === 'tag' ? 'Tag' : 'Estimate') }
  ], hurt, { sortKey: 'lost', sortDir: -1 });
  const out = hurt.filter(r => r.p.inj.kind === 'long' && !r.p.inj.season && r.slot !== 'TAXI').length;
  return card('Injury report', `${hurt.length} on the report` + (out ? ` · ${out} due back` : '') + ' · estimated return weeks and what the lineup loses until then', tbl);
}
function rosterTable(t) {
  const from = HYP.on && S.base ? S.base : null, best = Math.max(1, ...t.players.map(p => p.dv || 0));
  const tag = p => [t.taxi.has(p.id) ? el('em', 'taxi') : t.ir.has(p.id) ? el('em', 'IR') : t.starterIds.has(p.id) ? el('em', 'starts') : null, from && from.own[p.id] !== t.rosterId ? el('em.p-new', 'what if') : null];
  if (!RosterUI.group && !isSimple()) {
    const k = RosterUI.sort || 'dv', wk = nextWeek(), key = { week: p => onBye(p, wk) ? 0 : pw(p, wk), age: p => -(p.age || 99) }[k] || (p => p[k] || 0);
    return manTable(t.players.slice().sort((a, b) => key(b) - key(a)), { mx: best, tag, total: t.totalValue || 1, sort: { key: k, set: v => { RosterUI.sort = v; render(); } } });
  }
  const groups = {}; t.players.forEach(p => { const k = POS4.concat(['K', 'DEF']).includes(p.pos) ? p.pos : 'Other'; (groups[k] = groups[k] || []).push(p); });
  return el('div', POS4.concat(['K', 'DEF', 'Other']).filter(k => groups[k]).map(k => manTable(groups[k].sort((a, b) => (b.dv || 0) - (a.dv || 0) || (b.ppg || 0) - (a.ppg || 0)), { head: k, mx: best, tag, total: t.totalValue || 1 })));
}
