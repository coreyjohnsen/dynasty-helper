"use strict";
/* ================= 3. POWER RANKINGS ================= */
const PowerUI = { mode: 'now' };
function viewPower() {
  if (!isDynasty() && PowerUI.mode === 'future') PowerUI.mode = 'now';
  const teams = S.teams.slice();
  const wrap = h('div.grid');

  wrap.appendChild(h('div.row', { style: { justifyContent: 'space-between' } },
    segmented(isDynasty()
      ? [{ k: 'now', label: 'This season' }, { k: 'future', label: 'Future' }, { k: 'pos', label: 'By position' }]
      : [{ k: 'now', label: 'This season' }, { k: 'pos', label: 'By position' }],
      PowerUI.mode, m => { PowerUI.mode = m; render(); }),
    h('span.tiny.muted', S.gamesPlayed
      ? (S.phase === 'offseason' ? 'Season complete' : S.phase === 'playoffs' ? 'Regular season complete' : `Week ${S.lastWeek} complete`)
        + `: rating is ${pct(S.blendW, 0)} results, ${pct(1 - S.blendW, 0)} projection`
      : 'Preseason: rating is 100% projection')));

  if (PowerUI.mode === 'pos') return wrap.appendChild(powerByPosition()), wrap;
  // The first look runs a few thousand simulated seasons. Show the page at once with a note, and run the
  // simulation in the background just after it has painted. (The tab above never needs it.)
  // a finished season has no odds left to run: the finish is a fact, so the table reads next year's strength instead
  const off = S.phase === 'offseason';
  if (!S.sim && !off) {
    setTimeout(() => { if (!S.sim && !S._simRun) runSeasonSim(S.simN); }, 40);
    wrap.appendChild(card('Power rankings', null,
      h('div.empty', { style: { padding: '34px 18px' } }, h('span.spin'), h('div', { style: { marginTop: '10px' } }, 'Simulating ' + kfmt(S.simN) + ' seasons...'))));
    return wrap;
  }
  const sim = S.sim || { by: {}, n: 0, playoffTeams: 0 };
  // a redraft league has no second timeline to rank, so that tab does not exist
  const future = PowerUI.mode === 'future' && isDynasty();
  const key = future ? 'futurePower' : 'power';
  teams.sort((a, b) => b[key] - a[key]);

  const rows = teams.map((t, i) => {
    const s = sim.by[t.rosterId] || {};
    return {
      i: i + 1, t, s,
      rating: t[key],
      move: future ? null : (t.projZ !== null && t.actualZ !== null ? null : null)
    };
  });

  if (!future && off) {
    const champ = S.po && S.po.real && S.po.champion !== null ? S.teamById[S.po.champion] : null;
    const best = teams[0];
    wrap.appendChild(h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fit,minmax(min(160px,100%),1fr))' } },
      champ ? kpi('Champion', champ.name, S.season + ' title') : null,
      kpi('Strongest roster', best.name, 'power rating ' + fmt(best.power, 1)),
      kpi('Strongest future', teams.slice().sort((a, b) => b.futurePower - a.futurePower)[0].name, 'age-adjusted, picks included'),
      isDynasty() ? kpi('Contending', String(teams.filter(t => t.window === 'Contend' || t.window === 'Win-now').length), 'teams in a win-now window') : null
    ));
  } else if (!future) {
    const top = rows.slice().sort((a, b) => b.s.title - a.s.title)[0];
    wrap.appendChild(h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fit,minmax(min(160px,100%),1fr))' } },
      kpi('Title favorite', top.t.name, pct(top.s.title, 1) + ' championship odds',
        '<div class="k">Highest championship odds</div>Not always the top power rating. Power weights results already banked, while title odds come from simulating the games left.'),
      kpi('Playoff spots', String(sim.playoffTeams), `of ${teams.length} teams`),
      kpi('Simulations', kfmt(sim.n), S.lastPlayed >= S.regEnd ? 'the playoff bracket' : `weeks ${Math.min(S.lastWeek + 1, S.regEnd)}–${S.regEnd} + bracket`),
      kpi('Locks', String(rows.filter(r => r.s.playoff >= 0.9).length), 'teams above 90% playoff odds'),
      kpi('Live races', String(rows.filter(r => r.s.playoff > 0.15 && r.s.playoff < 0.85).length), 'teams between 15% and 85%')
    ));
  }

  const cols = [
    { k: 'i', h: '#', num: true, rank: true, f: r => r.i, sortable: false },
    { k: 'name', h: 'Team', sort: r => r.t.name, f: r => teamCell(r.t, { sub: isNarrow() ? recordOf(r.t) : (r.t.window ? r.t.window + ', ' : '') + recordOf(r.t) }) },
    { k: 'rating', h: (future ? 'Future' : 'Power') + (isNarrow() ? '' : ' rating'), num: true, bar: r => (r.rating - 20) / 60, f: r => fmt(r.rating, 1) },
    { k: 'proj', prio: 2, keepSimple: true, h: 'Points a week', sort: r => future ? r.t.future : r.t.now, num: true, tip: 'Projected points per week from the optimal lineup', f: r => fmt(future ? r.t.future : r.t.now, 1) },
    { k: 'value', prio: 2, keepSimple: true, sort: r => r.t.totalValue, h: isDynasty() ? 'Capital' : 'Value', num: true, tip: isDynasty() ? 'Total dynasty trade value incl. picks' : 'Total redraft trade value of the roster', f: r => kfmt(Math.round(r.t.totalValue)) },
    off ? { k: 'fin', prio: 2, keepSimple: true, h: 'Finish', sortable: false, f: r => statusTag(r.t.rosterId) } : null,
    off ? null : { k: 'pwins', prio: 2, h: 'Proj W', num: true, tip: 'Projected final regular-season wins', f: r => fmt(r.s.wins, 1) },
    off ? null : { k: 'playoff', h: 'Playoffs', num: true, sort: r => r.s.playoff, bar: r => r.s.playoff, f: r => pct(r.s.playoff, 0) },
    off ? null : { k: 'bye', prio: 2, h: 'Bye', num: true, sort: r => r.s.bye, f: r => pct(r.s.bye, 0) },
    off ? null : { k: 'title', h: 'Title', num: true, sort: r => r.s.title, f: r => h('b', pct(r.s.title, 1)) }
  ].filter(Boolean);
  if (HYP.on && HYP.base && hypCount()) {
    cols.push({
      k: 'vsreal', h: 'vs actual', num: true, tip: 'Change against the real league, same simulation seed',
      sort: r => r.rating - (future ? HYP.base[r.t.rosterId].futurePower : HYP.base[r.t.rosterId].power),
      f: r => {
        const was = future ? HYP.base[r.t.rosterId].futurePower : HYP.base[r.t.rosterId].power;
        return Math.abs(r.rating - was) < 0.05 ? h('span.flat.tiny', '–') : deltaTag(r.rating - was, 1);
      }
    });
  }
  wrap.appendChild(card(future ? 'Future power rankings' : 'Power rankings',
    future ? '2–3 years out: age-adjusted lineup value plus draft capital' : null,
    table(cols, rows, { sortKey: 'rating', sortDir: -1 })));

  if (!future) {
    // odds composition + weekly trajectory
    const parts = r => [
      { v: r.s.title, k: 1, tip: `<div class="k">${esc(r.t.name)}</div>Wins it all: <b>${pct(r.s.title, 1)}</b>` },
      { v: Math.max(0, r.s.final - r.s.title), k: .7, tip: `<div class="k">${esc(r.t.name)}</div>Loses the final: <b>${pct(r.s.final - r.s.title, 1)}</b>` },
      { v: Math.max(0, r.s.semi - r.s.final), k: .45, tip: `<div class="k">${esc(r.t.name)}</div>Out in the semis: <b>${pct(r.s.semi - r.s.final, 1)}</b>` },
      { v: Math.max(0, r.s.playoff - r.s.semi), k: .24, tip: `<div class="k">${esc(r.t.name)}</div>Out in round 1: <b>${pct(r.s.playoff - r.s.semi, 1)}</b>` },
      { v: Math.max(0, 1 - r.s.playoff), k: 0, tip: `<div class="k">${esc(r.t.name)}</div>Misses the playoffs: <b>${pct(1 - r.s.playoff, 1)}</b>` }
    ];
    if (!off) wrap.appendChild(card('How each season ends', sim.n.toLocaleString() + ' simulations', h('div', table([
      { k: 'name', h: 'Team', sort: r => r.t.name, f: r => teamCell(r.t, { sub: false }) },
      { k: 'ends', h: 'Champion to missed', sortable: false, f: r => oddsBar(parts(r)) },
      { k: 'playoff', prio: 2, keepSimple: true, h: 'Playoffs', num: true, sort: r => r.s.playoff, f: r => pct(r.s.playoff, 0) },
      { k: 'title', h: 'Title', num: true, sort: r => r.s.title, f: r => h('b', pct(r.s.title, 1)) }
    ], rows, { sortKey: 'title', sortDir: -1 }),
      h('div.legend.ob-k', [['Champion', 1], ['Lost the final', .7], ['Lost the semifinal', .45], ['Lost in round 1', .24], ['Missed', 0]].map(([n, k]) => el('span', el('i', { style: { '--k': k * 100 + '%' } }), n))))));

    if (S.lastWeek >= 2) wrap.appendChild(weeklyTrajectory());
  } else {
    wrap.appendChild(h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))' } },
      proOnly(dynOnly(card('Contend vs. build', 'each team\'s two-axis position', contendMatrix()))),
      card('Draft capital', 'total value of picks held', barList(
        S.teams.slice().sort((a, b) => b.pickCapital - a.pickCapital).map(t => ({
          t, label: t.name, v: t.pickCapital, vl: kfmt(Math.round(t.pickCapital)),
          tip: `<div class="k">${esc(t.name)}</div>` + (t.pickAssets.length ? t.pickAssets.slice(0, 12).map(p => `${p.label}: <b>${kfmt(Math.round(p.value))}</b>`).join('<br>') : 'No future picks')
        })), { labelW: '150px', dec: 0 })))
    );
  }
  return wrap;
}
function weeklyTrajectory() {
  const teams = S.teams.slice().sort((a, b) => a.powerRank - b.powerRank);
  const me = S.teamById[S.myRosterId], shown = (me ? [me] : []).concat(teams.filter(t => t !== me)).slice(0, 4), colors = lineColors(shown);
  const series = shown.map((t, i) => ({
    name: t.short, color: colors[i], width: t === me ? 3.4 : 2,
    points: t.weekly.map((v, w) => v === null || v <= 0 ? null : ({ x: w + 1, y: v, label: 'Week ' + (w + 1) })).filter(Boolean)
  })).filter(s => s.points.length);
  const rows = teams.map(t => ({ t, ...t }));
  const tbl = table([
    { k: 'name', h: 'Team', sort: r => r.t.name, f: r => teamCell(r.t, { sub: false }) },
    ...Array.from({ length: S.lastWeek }, (_, i) => ({ k: 'w' + (i + 1), h: 'W' + (i + 1), num: true, sort: r => r.t.weekly[i] || 0, f: r => r.t.weekly[i] ? fmt(r.t.weekly[i], 1) : '—' })),
    { k: 'avg', h: 'Avg', num: true, sort: r => r.t.avgPts, f: r => h('b.mono', fmt(r.t.avgPts, 1)) }
  ], rows, { sortKey: 'avg', sortDir: -1 });
  const wt = withTable(h('div', lineChart(series, { h: 240, yFmt: v => fmt(v, 0), xFmt: v => 'Wk ' + fmt(v, 0), xTicks: Math.min(S.lastWeek - 1, 8), aria: 'weekly scores' }),
    teamLegend(shown, colors)), tbl);
  return card('Weekly scoring', (me ? 'your team and the three highest rated others' : 'the four highest rated teams') + ', every team is in the table view', wt.body, wt.btn);
}
function contendMatrix() {
  const teams = S.teams;
  const W = 560, H = 330, m = { t: 14, r: 16, b: 34, l: 44 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const xs = teams.map(t => t.powerZ), ys = teams.map(t => t.futureZ);
  const xr = Math.max(1.6, Math.max(...xs.map(Math.abs)) * 1.15), yr = Math.max(1.6, Math.max(...ys.map(Math.abs)) * 1.15);
  const X = v => m.l + (v + xr) / (2 * xr) * iw, Y = v => m.t + ih - (v + yr) / (2 * yr) * ih;
  const g = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'contend versus build scatter' });
  g.style.height = H + 'px';
  g.appendChild(svg('rect', { x: X(0), y: m.t, width: iw / 2, height: ih / 2, fill: 'var(--s1)', opacity: .05 }));
  g.appendChild(svg('line', { class: 'gl', x1: X(0), x2: X(0), y1: m.t, y2: m.t + ih }));
  g.appendChild(svg('line', { class: 'gl', x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0) }));
  [['Contend now', X(0) + 8, m.t + 14, 'start'], ['Rebuild', m.l + 8, m.t + ih - 8, 'start'], ['Win-now, thin future', X(0) + 8, m.t + ih - 8, 'start'], ['Young, not ready', m.l + 8, m.t + 14, 'start']]
    .forEach(([tx, x, y, a]) => { const t = svg('text', { class: 'ax', x, y, 'text-anchor': a, opacity: .8 }); t.textContent = tx; g.appendChild(t); });
  teams.forEach(t => {
    const c = svg('circle', { cx: X(t.powerZ), cy: Y(t.futureZ), r: 7.5, fill: onPage(teamKit(t)[0]), stroke: 'var(--surface-1)', 'stroke-width': 2 });
    const hit = svg('circle', { cx: X(t.powerZ), cy: Y(t.futureZ), r: 14, fill: 'transparent' });
    hit.addEventListener('mousemove', e => ttShow(e, `<div class="k">${esc(t.name)}</div>Now <b>${fmt(t.power, 1)}</b> (#${t.powerRank})<br>Future <b>${fmt(t.futurePower, 1)}</b> (#${t.futureRank})<br>Window <b>${t.window}</b>`));
    hit.addEventListener('mouseleave', ttHide);
    const lb = svg('text', { class: 'ax', x: X(t.powerZ), y: Y(t.futureZ) - 10, 'text-anchor': 'middle', fill: 'var(--text-secondary)', 'font-weight': 600 });
    lb.textContent = t.short;
    g.appendChild(c); g.appendChild(lb); g.appendChild(hit);
  });
  const xl = svg('text', { class: 'ax', x: m.l + iw / 2, y: H - 8, 'text-anchor': 'middle' }); xl.textContent = 'Win now  →';
  const yl = svg('text', { class: 'ax', x: 12, y: m.t + ih / 2, 'text-anchor': 'middle', transform: `rotate(-90 12 ${m.t + ih / 2})` }); yl.textContent = 'Future  →';
  g.appendChild(xl); g.appendChild(yl);
  return g;
}
function powerByPosition() {
  const teams = S.teams.slice().sort((a, b) => a.powerRank - b.powerRank);
  const wrap = h('div.grid');
  wrap.appendChild(card('Positional strength: current starters', 'projected points per week from each position group',
    h('div', heat(teams, POS4, (t, p) => t.posNow[p], {
      rowLabel: t => t.name, fmt: v => fmt(v, 1),
      tip: (t, p, v) => `<div class="k">${esc(t.name)} · ${p}</div>Starters produce <b>${fmt(v, 1)}</b> pts/wk, ${ord(t.posNow[p + 'Rank'])} of ${teams.length}`
    }), h('div', { style: { marginTop: '10px' } }, seqLegend('weakest', 'strongest', 'Points per week')))));
  wrap.appendChild(card('Positional ' + valueWord() + ' value', 'total trade value at each position, all rostered players',
    h('div', heat(teams, POS4, (t, p) => t.posValue[p], {
      rowLabel: t => t.name, fmt: v => kfmt(Math.round(v)),
      tip: (t, p, v) => `<div class="k">${esc(t.name)} · ${p}</div>Value <b>${kfmt(Math.round(v))}</b>, ${ord(t.posValue[p + 'Rank'])} of ${teams.length}`
    }), h('div', { style: { marginTop: '10px' } }, seqLegend('weakest', 'strongest', isDynasty() ? 'Dynasty value' : 'Redraft value')))));
  const cols = [{ k: 'name', h: 'Team', sort: r => r.name, f: r => teamCell(r, { sub: false }) }];
  POS4.forEach(p => {
    cols.push({ k: p + 'n', h: p + ' pts', num: true, sort: r => r.posNow[p], f: r => fmt(r.posNow[p], 1) });
    // on a phone the eight-column cross-tab becomes the four points columns; the
    // value half is what the heat map directly above already shows
    cols.push({ k: p + 'v', prio: 2, h: p + ' val', num: true, sort: r => r.posValue[p], f: r => h('span', kfmt(Math.round(r.posValue[p])), h('span.tiny.muted', ' ' + ord(r.posValue[p + 'Rank']))) });
  });
  const posTbl = proOnly(card('Position table', 'every number above, sortable', table(cols, teams, { sortKey: 'QBv', sortDir: -1 })));
  if (posTbl) wrap.appendChild(posTbl);
  return wrap;
}

