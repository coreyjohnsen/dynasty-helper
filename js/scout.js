"use strict";
/* ================= 11. TEAM NEEDS =================
   One grid for the league, one report for the team you press, and the deals where a gap of theirs is a spare of yours.
   Each position gets one verdict (DEPTH_SHAPES), so a colour means the same thing everywhere on the page. */
const ScoutUI = { team: null, sort: null };
const NEED_ORDER = { thin: 0, committee: 1, topHeavy: 2, covered: 3, deep: 4 };

function needChip(e, short) { return el('em.nd-v', { style: { '--v': e.verdict.colour } }, short ? e.verdict.short : e.verdict.label); }
function pickNeeds(t) {
  ScoutUI.team = t.rosterId; render();
  // on a phone the report is under the grid, so pressing a team goes to it
  if (isNarrow()) { const r = $('.nd-r'); if (r) r.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
}
/** Every team down the side, every position across: who starts there, what they score, and what the team is short of. */
function needsGrid(scouts, posList, cur) {
  const D = depthLeague(), of = (s, p) => D.byTeam[s.team.rosterId][p], k = ScoutUI.sort;
  const rows = scouts.slice().sort((a, b) => (k ? NEED_ORDER[of(a, k).shape] - NEED_ORDER[of(b, k).shape] || a.team.posNow[k] - b.team.posNow[k] : 0) || a.team.powerRank - b.team.powerRank);
  const head = (key, label) => el('th', { scope: 'col', 'aria-sort': k === key ? 'ascending' : 'none' }, el('button.thb', { type: 'button', title: key ? 'Neediest at ' + key + ' first' : 'Strongest team first', onclick: () => { ScoutUI.sort = key; render(); } }, label, k === key ? el('span', { 'aria-hidden': 'true' }, ' ↓') : null));
  return el('table.nd-t', el('thead', el('tr', head(null, 'Team'), posList.map(p => head(p, p)))), el('tbody', rows.map(s => {
    const t = s.team;
    return el('tr' + (t === cur ? '.nd-on' : ''), { onclick: () => pickNeeds(t) },
      el('th', { scope: 'row' }, el('button.nd-n', { type: 'button', 'aria-pressed': String(t === cur), title: t.name + ' · ' + t.owner, onclick: e => { e.stopPropagation(); pickNeeds(t); } }, mark(t), el('span.p-who', el('b', t.name), el('small', t.rosterId === S.myRosterId ? 'you' : s.strategy.headline.toLowerCase())))),
      posList.map(p => {
        const e = of(s, p);
        return el('td', { style: { '--v': e.verdict.colour }, class: 'nd-' + e.shape, title: `${t.name}, ${p}: ${fmt(t.posNow[p], 1)} a week, ${ord(t.posNow[p + 'Rank'])} of ${S.teams.length}. ${e.note}` },
          el('span.nd-c', e.best ? face(e.best) : null, el('span', el('b', fmt(t.posNow[p], 1)), el('small', ord(t.posNow[p + 'Rank']))), needChip(e, isNarrow())));
      }));
  })));
}
/** One position group: every player as a bar with his face on it, starters solid, the league's usual starter as a line. */
function groupBars(e) {
  const show = e.group.slice(0, Math.max(4, Math.min(6, e.n + 2))), mx = Math.max(e.top, e.lgStart, 1), H = v => clamp(v / mx, .03, 1) * 46;
  return el('div.nd-b', { style: { '--v': e.shape === 'covered' ? 'var(--me)' : e.verdict.colour, '--lg': H(e.lgStart) + 'px' } }, show.map((p, i) => el('button' + (i < e.n ? '' : '.nd-w'), { type: 'button', title: `${p.name}: ${fmt(p.ppg || 0, 1)} a week, ${i < e.n ? 'starts' : 'on the bench'}`, onclick: () => openMan(p) },
    face(p), el('i', { style: { height: H(p.ppg || 0) + 'px' } }), el('b', fmt(p.ppg || 0, 1)))));
}
/** The report on one team: what it is trying to do, what it has at each position, and what to offer. */
function needsReport(s) {
  const t = s.team, groups = depthProfile(t), me = S.teamById[S.myRosterId], mine = t === me;
  const need = groups.filter(e => ['thin', 'committee', 'topHeavy'].includes(e.shape)).sort((a, b) => NEED_ORDER[a.shape] - NEED_ORDER[b.shape]), sell = groups.filter(e => e.shape === 'deep');
  const facts = [[ord(t.powerRank), 'in power'], [ord(t.valueRank), 'in value'], isDynasty() && t.age ? [fmt(t.age, 1), 'average age'] : [fmt(t.now, 1), 'points a week'], [String(s.stat ? s.stat.n : 0), s.stat && s.stat.n === 1 ? 'trade' : 'trades']];
  const list = (l, none) => l.length ? l.map(e => e.pos).join(', ') : none;
  return el('section.nd-r', { 'aria-label': 'Report: ' + t.name, style: teamVars(t) },
    el('div.nd-h', cutGroup(stars(t, 2)), el('div', bigMark(t), el('h2', t.name), el('p', s.strategy.headline))),
    el('div.nd-f', facts.map(([a, b]) => el('span', el('b', a), b))),
    el('p.nd-s', s.strategy.detail),
    groups.map(e => el('div.nd-g', el('div', el('b', e.pos), needChip(e), el('small', e.note)), groupBars(e))),
    el('p.nd-k', el('i'), 'the league’s usual starter; faded players are on the bench'),
    el('dl.nd-d', el('dt', mine ? 'Look for' : 'Offer them'), el('dd', list(need, isDynasty() ? 'picks or value: no gaps' : 'value: no gaps')), el('dt', mine ? 'You can sell' : 'Ask for'), el('dd', list(sell, isDynasty() ? 'picks: nothing to spare' : 'nothing to spare'))),
    me ? el('button.btn.pri', { type: 'button', onclick: () => findWith(mine ? null : t, null) }, mine ? 'Find me a trade' : 'Find trades with ' + t.name) : null);
}
/** Open the trade finder already set to this partner and player. */
function findWith(partner, o) {
  Object.assign(FinderUI, { team: S.myRosterId || S.teams[0].rosterId, partners: partner ? [partner.rosterId] : [], focus: o ? o.offer.id : null, positions: [], shape: o && o.kind === 'consolidate' ? 'consolidate' : 'any', results: null });
  goView('finder');
}
function viewScout() {
  const stat = {}; traderStats().list.forEach(x => stat[x.team.rosterId] = x);
  const scouts = S.teams.map(t => { const s = scoutTeam(t); s.stat = stat[t.rosterId]; s.strategy = projectedStrategy(t, s.stat); return s; });
  if (ScoutUI.team === null || !S.teamById[ScoutUI.team]) ScoutUI.team = S.myRosterId || S.teams[0].rosterId;
  const cur = scouts.find(s => s.team.rosterId === ScoutUI.team), me = S.teamById[S.myRosterId];
  // kickers and defences are picked up week to week and never traded for, so they are not here; nor is a position nobody scores at
  const posList = depthLeague().positions.filter(p => S.teams.some(t => t.posNow[p] > .05));
  if (ScoutUI.sort && !posList.includes(ScoutUI.sort)) ScoutUI.sort = null;
  const wrap = el('div.grid.nd');
  wrap.append(el('div.nd-cols', el('section', el('h2', 'Who needs what', el('small', 'points a week from the starters; press a team for its report')), needsGrid(scouts, posList, cur.team),
    el('div.nd-l', Object.keys(NEED_ORDER).map(k => el('span', { style: { '--v': DEPTH_SHAPES[k].colour } }, el('b', DEPTH_SHAPES[k].label), DEPTH_SHAPES[k].say)))), needsReport(cur)));

  const deals = me ? depthOpenings(me).slice(0, isNarrow() ? 6 : 9) : [];
  if (me) wrap.append(el('section', el('h2', 'Trades that suit both sides', el('small', 'they are short where you have a spare')), deals.length
    ? el('div.nd-o', deals.map(o => el('div', { style: { '--v': o.them.verdict.colour } }, plink(o.offer, face(o.offer), who(o.offer, 'to ' + o.team.name)), needChip(o.them), el('p', o.why), el('button.btn.sm', { type: 'button', 'aria-label': 'Build a trade: ' + o.offer.name + ' to ' + o.team.name, onclick: () => findWith(o.team, o) }, 'Build it'))))
    : el('p.p-mut', 'Nobody is short where you have a spare right now. The trade finder looks at value instead.')));

  if (!isSimple()) wrap.append(card('Every team at a glance', 'the plan is read from the roster and the trades they have made', table([
    { k: 'name', h: 'Team', sort: r => r.team.name, f: r => teamCell(r.team) },
    { k: 'power', h: 'Power', num: true, sort: r => r.team.powerRank, f: r => '#' + r.team.powerRank },
    isDynasty() ? { k: 'window', prio: 2, h: 'Window', sort: r => r.team.window, f: r => r.team.window } : null,
    { k: 'strategy', h: 'Plan', sort: r => r.strategy.headline, f: r => h('b', r.strategy.headline) },
    { k: 'dir', prio: 2, h: 'Trading', sort: r => r.strategy.direction.label, f: r => r.strategy.direction.label + (r.stat && r.stat.n ? ' (' + r.stat.n + ')' : '') },
    isDynasty() ? { k: 'age', prio: 2, h: 'Age', num: true, sort: r => r.team.age || 0, f: r => r.team.age ? fmt(r.team.age, 1) : '–' } : null,
    isDynasty() ? { k: 'picks', prio: 2, h: 'Pick value', num: true, sort: r => r.team.pickCapital, f: r => kfmt(Math.round(r.team.pickCapital)) } : null,
    { k: 'value', prio: 2, h: 'Roster value', num: true, sort: r => r.team.totalValue, f: r => kfmt(Math.round(r.team.totalValue)) }
  ], scouts, { sortKey: 'power', sortDir: 1, onRow: r => pickNeeds(r.team) })));
  return wrap;
}
