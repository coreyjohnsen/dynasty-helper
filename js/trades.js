"use strict";
/* ================= 12. TRADE HISTORY ================= */
const TRADES_N = 8;
const TradesUI = { team: null, limit: TRADES_N };
/** A letter grade: green for an A, red for a D or an F. */
function gradeBox(g) { return el('span.p-gr' + (/^A/.test(g) ? '.p-ga' : /^[DF]/.test(g) ? '.p-gd' : ''), { title: 'Grade ' + g }, g); }
function viewTrades() {
  const wrap = h('div.grid');
  const { list, trades } = traderStats();
  const hyp = hypTrades();
  const empty = () => card('Trade history', null, h('div.empty',
    h('div', { style: { fontWeight: 600, color: 'var(--text-secondary)' } }, 'No completed trades yet'),
    h('div.tiny', { style: { marginTop: '6px', maxWidth: '520px', margin: '6px auto 0' } },
      'If the league has run before, earlier trades live under the previous season\'s league and are not loaded here.')));
  if (!trades.length && !hyp.length) return wrap.appendChild(empty()), wrap;
  const fit = s => s.needFit > .35 ? ['strong', 1] : s.needFit > .1 ? ['good', 1] : s.needFit < -.35 ? ['poor', -1] : s.needFit < -.1 ? ['weak', -1] : ['neutral', 0];
  const tradeCard = tr => {
    const w = tr.winner, by = w ? Math.round(Math.abs(w.net)) : 0;
    return dealCard({
      cls: tr.hyp ? '.p-hyp' : '',
      head: [tr.hyp ? h('span.tag', 'What if') : null, h('b', tr.hyp ? 'Not a real trade' : tr.when ? tr.when.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date unknown'), tr.week ? el('span.p-mut', 'week ' + tr.week) : null,
        el('span.p-dl-w', w ? [el('b', w.team ? w.team.name : 'A former team'), by >= 50 ? ' came out ' + kfmt(by) + ' ahead' : ' came out ahead'] : 'Too close to call'),
        tr.hyp ? h('button.btn.sm', { onclick: () => { hypUndo(tr.hypId); render(); } }, 'Undo') : null],
      sides: tr.sides.map(s => { const [word, way] = fit(s); return { team: s.team, label: 'got', items: s.got, total: s.gotValue, corner: gradeBox(s.grade), foot: [el('span', 'Value ', diffB(Math.round(s.net), 0)), el('span', 'Fits their needs ', el('b.p-d' + (way > 0 ? '.p-up' : way < 0 ? '.p-dn' : ''), word))] }; })
    });
  };

  // what you have tried as hypotheticals, kept apart from the record and out of every figure below
  if (hyp.length) wrap.appendChild(card('Your What If trades', 'Not real, and not counted in anything below.',
    el('div.p-dls', hyp.map(tradeCard)),
    h('button.btn.sm', { onclick: () => { S.view = 'hypo'; render(); window.scrollTo(0, 0); } }, 'Manage')));
  if (!trades.length) return wrap.appendChild(empty()), wrap;
  const graded = list.filter(x => x.n > 0);
  const best = graded.slice().sort((a, b) => b.avgScore - a.avgScore)[0];
  const busiest = graded.slice().sort((a, b) => b.n - a.n)[0];
  const richest = graded.slice().sort((a, b) => b.net - a.net)[0];

  const named = T => T ? el('span.p-tb', mark(T), el('span', T.name)) : '—';
  wrap.appendChild(h('div.grid.p-tk', { style: { gridTemplateColumns: 'repeat(auto-fit,minmax(min(160px,100%),1fr))' } },
    kpi('Completed trades', String(trades.length), graded.length + ' of ' + S.teams.length + ' managers involved'),
    busiest && busiest.n > 1 ? kpi('Most active', named(busiest.team), busiest.n + ' trades') : null,
    kpi('Best trader', named(best && best.team), best ? 'average grade ' + best.grade : '',
      '<div class="k">How this is scored</div>Average of their per-trade grades, which combine the value swing at today\'s prices with how well the pieces fit the roster.'),
    kpi('Biggest value gain', named(richest && richest.team), richest ? sgn(Math.round(richest.net), 0) + ' at today\'s prices' : '')
  ));

  // ---- every trade, or one team's ----
  if (!graded.some(x => x.team.rosterId === TradesUI.team)) TradesUI.team = null;
  const mine = TradesUI.team === null ? trades : trades.filter(tr => tr.sides.some(s => s.rosterId === TradesUI.team)), shown = mine.slice(0, TradesUI.limit);
  const pickTeam = id => { TradesUI.team = id; TradesUI.limit = TRADES_N; render(); };
  wrap.appendChild(card('Every completed trade', 'Graded at today\'s prices, so this is hindsight: a good call at the time can still grade badly.',
    el('div', trades.length > 2 ? el('div.p-chips', { role: 'group', 'aria-label': 'Whose trades' }, h('button.chip' + (TradesUI.team === null ? '.on' : ''), { 'aria-pressed': String(TradesUI.team === null), onclick: () => pickTeam(null) }, 'Everyone'),
      graded.slice().sort((a, b) => b.n - a.n).map(x => h('button.chip' + (TradesUI.team === x.team.rosterId ? '.on' : ''), { 'aria-pressed': String(TradesUI.team === x.team.rosterId), onclick: () => pickTeam(x.team.rosterId) }, mark(x.team), x.team.name, h('span.tiny', String(x.n))))) : null,
    el('div.p-dls', shown.map(tradeCard)),
    mine.length > shown.length ? h('div.row', { style: { justifyContent: 'center', marginTop: '28px' } }, h('button.btn', { onclick: () => { TradesUI.limit += TRADES_N; render(); } }, 'Show ' + Math.min(TRADES_N, mine.length - shown.length) + ' more')) : null)));

  // ---- manager table ----
  const quiet = list.length - graded.length;
  wrap.appendChild(card('Managers', 'value at today\'s prices' + (quiet ? '; ' + quiet + (quiet === 1 ? ' has' : ' have') + ' not traded yet' : ''), table([
    { k: 'name', h: 'Manager', sort: r => r.team.name, f: r => teamCell(r.team) },
    { k: 'n', h: 'Trades', num: true, f: r => r.n },
    { k: 'record', prio: 2, h: 'Won / lost', sortable: false, f: r => h('span.mono', r.wins + ' – ' + r.losses) },
    { k: 'flow', prio: 2, h: 'Picks in/out', sortable: false, f: r => h('span.mono.tiny', r.picksIn + ' / ' + r.picksOut) },
    { k: 'ageIn', prio: 2, h: 'Age acquired', num: true, sort: r => r.ageFlow || 0, f: r => r.ageFlow ? fmt(r.ageFlow, 1) : '—' },
    { k: 'ageOut', prio: 2, h: 'Age sent', num: true, sort: r => r.ageSent || 0, f: r => r.ageSent ? fmt(r.ageSent, 1) : '—' },
    { k: 'partner', prio: 2, h: 'Trades most with', sortable: false, f: r => r.topPartner && r.topPartner.team ? h('span.tiny', r.topPartner.team.name + ' (' + r.topPartner.n + ')') : h('span.muted.tiny', '—') },
    { k: 'net', h: 'Net value', num: true, div: r => r.net / Math.max(...graded.map(x => Math.abs(x.net)), 1), f: r => deltaTag(r.net, 0) },
    { k: 'grade', h: 'Grade', num: true, sort: r => r.avgScore, f: r => gradeBox(r.grade) }
  ], graded, { sortKey: 'net', sortDir: -1 })));
  return wrap;
}
