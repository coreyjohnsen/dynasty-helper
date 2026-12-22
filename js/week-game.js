"use strict";
/* ================= one game, face to face =================
   The two-colour panel, the strip of the week's other games and the two lineups spot by spot. Your Week opens on your own
   game with them; All Games uses the same pieces for whichever game is open. */

/** The week's games, yours first and always seen from your side. */
function weekGames(wk) {
  const me = S.myRosterId, mine = g => g.A.rosterId === me || g.B.rosterId === me;
  return liveMatchups(wk).map(g => g.B.rosterId === me ? flipGame(g) : g).sort((a, b) => mine(b) - mine(a));
}
function flipGame(g) {
  const neg = v => v === undefined || v === null ? v : -v;
  return Object.assign({}, g, { A: g.B, B: g.A, a: g.b, b: g.a, pA: g.pB, pB: g.pA, med: neg(g.med), lo: neg(g.hi), hi: neg(g.lo) });
}
/** Where a player's game is, in a few words: "Final v MIA", "Playing at KC", "at KC". */
function gameWord(p, wk) {
  const g = nflGame(p.team, wk);
  if (!g) { const o = onBye(p, wk) ? null : pwOpp(p, wk); return onBye(p, wk) ? 'Bye' : o ? (/^(@|vs)/.test(o) ? o.replace('@', 'at ').replace('vs ', 'v ') : 'v ' + o) : p.team || 'No team'; }
  const st = livePlayerState(p, wk), o = (g.home ? 'v ' : 'at ') + g.opp;
  return st === 'done' ? 'Final ' + o : st === 'live' ? 'Playing ' + o : o;
}
/** Both teams in their own colours, their biggest names, the score, and the odds between them. */
function matchHero(g, wk) {
  const live = wk === S.liveWeek, order = tableOrder(), leftN = s => s.leftN + s.liveN, me = S.myRosterId, now = live && weekStarted(wk), over = g.settled || (weekFinished(wk) && wk <= S.lastPlayed);
  const side = (t, s, r) => {
    const top = s.rows.filter(x => x.p).slice().sort((a, b) => b.used - a.used).slice(0, 3).map(x => x.p);
    return el('div.p-h-side' + (r ? '.p-r' : ''), { style: teamVars(t) }, cutGroup(top), el('div.p-h-txt', bigMark(t, '.p-h-mk'),
      el('button.p-h-nm', { type: 'button', onclick: () => toTeam(t) }, t.name), el('p', S.gamesPlayed ? recordOf(t) + ', ' + ord(order.indexOf(t) + 1) : ord(t.powerRank) + ' in the preseason ranking'),
      el('div.p-h-pts', fmt(now || over ? s.banked : s.total, 1)), el('p.p-h-pr', over ? 'final' : now ? [el('b', fmt(s.total, 1)), ' projected'] : 'projected'),
      now && !over ? el('p.p-h-left', leftN(s) ? leftN(s) + ' still to finish' : 'All done') : null,
      s.pickups && s.pickups.length ? el('p.p-h-left', { title: s.pickups.map(x => x.player.name).join(', ') }, 'counts ' + s.pickups.length + ' free agent' + (s.pickups.length > 1 ? 's' : '')) : null));
  };
  const path = now && !over ? probPath(g.A, g.B, wk) || [] : [], win = g.pA >= g.pB ? g.A : g.B;
  return el('section.p-hero', side(g.A, g.a), side(g.B, g.b, true), el('div.p-h-odds', over
    ? [el('span', win.rosterId === me ? 'You won' : win.name + ' won'), el('b', 'by ' + fmt(Math.abs(g.a.banked - g.b.banked), 1))]
    : [el('span', g.A.rosterId === me ? 'You win' : g.A.name + ' wins'), el('b', pct(g.pA, 0)), path.length > 1 && Math.abs(g.pA - path[0].p) >= .005 ? el('span', (g.pA >= path[0].p ? 'up from ' : 'down from ') + pct(path[0].p, 0)) : null]));
}
/** Every game as two short lines. `on` is the game being shown. */
function gameStrip(games, on, pick) {
  if (games.length < 2) return null;
  return el('section.p-others', { 'aria-label': 'Games this week', style: { '--n': games.length > 8 ? Math.ceil(games.length / 2) : games.length } }, games.map(x => el('button', { type: 'button', 'aria-pressed': String(x === on), onclick: () => pick(x) },
    [[x.A, x.a, x.pA], [x.B, x.b, x.pB]].map(([t, s, p]) => el('span.p-o-r' + (p >= .5 ? '.p-w' : ''), mark(t), el('span.p-o-n', t.name), el('b', fmt(s.total, 1)), el('i', x.settled ? '' : pct(p, 0)))))));
}
/** The two lineups spot by spot. A bar is what counts today, the thin line the likely range of a player still to come. */
function lineupDuel(g, wk) {
  const la = liveLineupSlots(g.A, wk), lb = liveLineupSlots(g.B, wk), [CA, CB] = pairColors(g.A, g.B, 45), n = Math.max(la.length, lb.length);
  const row = (s, slot) => slot && slot.player ? s.rows.find(r => r.p.id === slot.player.id) || null : null;
  const range = r => { const d = ssDist(r.p, wk), k = r.state === 'live' ? .7 : 1; return [Math.max(r.banked || 0, r.used - d.sd * .84 * k), r.used + d.sd * .84 * k]; };
  const open = r => r.state !== 'done' && !onBye(r.p, wk) && !(weekFinished(wk) && wk <= S.lastPlayed);
  const MX = Math.max(30, ...g.a.rows.concat(g.b.rows).map(r => open(r) ? range(r)[1] : r.used)) + 1, w = v => clamp(v / MX * 100, 0, 100);
  const bar = (r, rev) => {
    if (!r) return el('span.p-lb');
    const un = open(r), [lo, hi] = un ? range(r) : [0, 0], at = rev ? 'right' : 'left';
    return el('span.p-lb' + (rev ? '.p-rev' : ''), { title: un ? `Likely between ${fmt(lo, 0)} and ${fmt(hi, 0)}` : r.proj ? `${fmt(r.proj, 1)} was expected` : null }, el('i' + (un ? '.p-est' : ''), { style: { width: w(r.used) + '%' } }),
      un ? el('s', { style: { [at]: w(lo) + '%', width: w(hi) - w(lo) + '%' } }) : r.proj ? el('u', { style: { [at]: w(r.proj) + '%' } }) : null);
  };
  const man = r => r ? [plink(r.p, face(r.p), el('span.p-who', el('b', shortName(r.p.name)), el('small' + (r.state === 'live' ? '.p-live' : ''), gameWord(r.p, wk)))), el('span.p-pts' + (open(r) ? '.p-est' : ''), fmt(r.used, 1))] : [el('span.p-mut', 'Empty'), el('span.p-pts', '0.0')];
  const rows = []; for (let i = 0; i < n; i++) {
    const a = row(g.a, la[i]), b = row(g.b, lb[i]), d = (a ? a.used : 0) - (b ? b.used : 0), sl = (la[i] || lb[i]).slot, c = d > 0 ? CA : CB;
    rows.push(el('div.p-lu', el('div.p-l', man(a)), bar(a, true), el('span.p-slot', { style: Math.abs(d) < .05 ? {} : { '--s': c, '--si': inkOn(c) } }, el('b', SLOT_LABEL[sl] || sl), el('small', Math.abs(d) < .05 ? '0' : '+' + fmt(Math.abs(d), 1))), bar(b), el('div.p-l.p-r', man(b).reverse())));
  }
  return el('section', el('div.p-lu-h', el('h2', 'Lineups'), el('p.p-key', el('span', 'scored'), el('span.p-k2', 'still to come'), el('span.p-k3', 'likely range'), el('span.p-k4', 'was expected'))), el('div.p-lus', { style: { '--a': CA, '--b': CB } }, rows));
}
/** The players with the widest spread still to come: the ones the result hangs on. */
function decidersOf(g, wk) {
  if (weekFinished(wk) && wk <= S.lastPlayed) return null;
  const open = g.a.rows.map(r => [r, g.A]).concat(g.b.rows.map(r => [r, g.B])).filter(([r]) => r.p && r.state !== 'done' && !onBye(r.p, wk))
    .map(([r, t]) => ({ r, t, sd: ssDist(r.p, wk).sd * (r.state === 'live' ? .7 : 1) })).filter(o => o.sd > 0).sort((a, b) => b.sd - a.sd).slice(0, 5), mx = Math.max(1, ...open.map(o => o.r.used + o.sd));
  const lo = o => Math.max(o.r.banked || 0, o.r.used - o.sd * .84), hi = o => o.r.used + o.sd * .84, at = v => Math.min(100, v / mx * 88) + '%';
  return el('section', el('h2', 'Who decides it'), open.length ? open.map(o => el('div.p-dc', plink(o.r.p, face(o.r.p), el('span.p-who', el('b', shortName(o.r.p.name)), el('small', o.t.name + ', ' + gameWord(o.r.p, wk)))),
    el('span.p-rg', { style: teamVars(o.t), title: 'Likely range' }, el('i', { style: { left: at(lo(o)), width: `calc(${at(hi(o))} - ${at(lo(o))})` } }), el('b', { style: { left: at(o.r.used) } })), el('span.p-pts', fmt(lo(o), 0) + '–' + fmt(hi(o), 0)))) : el('p.p-mut', 'Everyone has played.'));
}
