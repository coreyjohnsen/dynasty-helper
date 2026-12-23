"use strict";
/* ================= trade evaluation engine ================= */
function assetsOf(t) {
  return t.players.map(p => ({ id: p.id, name: p.name, pos: p.pos, dv: p.dv || 0, ref: p, kind: 'player' }))
    .concat(t.pickAssets.map(p => ({ id: p.id, name: p.label, pos: 'PICK', dv: p.value, ref: p, kind: 'pick' })));
}
function afterRoster(t, out, incoming) {
  const rm = new Set(out.filter(a => a.kind === 'player').map(a => a.id));
  const keep = t.players.filter(p => !rm.has(p.id));
  return keep.concat(incoming.filter(a => a.kind === 'player').map(a => a.ref));
}
function afterPicks(t, out, incoming) {
  const rm = new Set(out.filter(a => a.kind === 'pick').map(a => a.id));
  return t.pickAssets.filter(p => !rm.has(p.id)).concat(incoming.filter(a => a.kind === 'pick').map(a => a.ref));
}
/** Full before/after picture for a two-team trade.
 *  Picks are priced twice: once on today's standings, and once on the standings
 *  the trade itself produces. Landing a starter pushes you up the table, which
 *  pushes the pick you sent down the draft order — so the deal is often better
 *  for the seller than the sticker price suggests, and worse for the buyer. */
/** The two runs a trade is judged by: the league as it is, and with the deal done, on the same random draws. */
function tradeSimPlan(A, B, aAfter, bAfter) {
  const overrides = {}; overrides[A.rosterId] = aAfter.act; overrides[B.rosterId] = bAfter.act;
  return { overrides, seed: (Math.random() * 4294967296) >>> 0 };
}
function tradeEval(A, B, aOut, bOut, simN) {
  // phase 1: rosters and strength, with pick capital deliberately excluded
  const shell = (t, out, inc) => {
    const players = afterRoster(t, out, inc);
    const picks = afterPicks(t, out, inc);
    const act = players.filter(p => !t.taxi.has(p.id) && !t.ir.has(p.id));
    const starters = optimalLineup(act, 'ppg');
    const posNow = {}, posValue = {};
    POS4.forEach(pos => {
      posNow[pos] = sum(starters.filter(s => s.player && s.player.pos === pos).map(s => s.player.ppg));
      posValue[pos] = sum(players.filter(p => p.pos === pos).map(p => p.dv || 0));
    });
    const ages = players.filter(p => POS4.includes(p.pos) && p.age && (p.dv || 0) > 300);
    return {
      team: t, players, picks, act, starters, posNow, posValue,
      now: sum(starters.map(s => s.player ? s.player.ppg : 0)),
      futureRoster: isDynasty() ? lineupPoints(players, 'fppg') : lineupPoints(act, 'ppg'),
      age: ages.length ? sum(ages.map(p => p.age * p.dv)) / sum(ages.map(p => p.dv)) : null
    };
  };
  // phase 2: price the picks against a given league state, then fold them in
  const finish = (sh, price) => {
    const priced = sh.picks.map(pk => {
      const q = price(pk);
      return Object.assign({}, pk, {
        value: q.value, dv: q.value, slot: q.slot, tier: q.tier, ownerRank: q.rank,
        slotLabel: pk.round + '.' + String(q.slot).padStart(2, '0')
      });
    });
    const pickCapital = sum(priced.map(p => p.value));
    return Object.assign({}, sh, {
      picks: priced, pickCapital,
      future: sh.futureRoster + pickCapital / 620,
      value: sum(sh.players.map(p => p.dv || 0)) + pickCapital
    });
  };

  const dyn = isDynasty();
  const aSh = shell(A, aOut, bOut), bSh = shell(B, bOut, aOut);
  const aShB = shell(A, [], []), bShB = shell(B, [], []);
  const ov = {};
  ov[A.rosterId] = { now: aSh.now, futureRoster: aSh.futureRoster };
  ov[B.rosterId] = { now: bSh.now, futureRoster: bSh.futureRoster };
  const zero = () => ({ value: 0, slot: 0, tier: '', rank: 0 });
  const priceBefore = dyn ? pickPricer(null) : zero, priceAfter = dyn ? pickPricer(ov) : zero;
  const aAfter = finish(aSh, priceAfter), bAfter = finish(bSh, priceAfter);
  const aBefore = finish(aShB, priceBefore), bBefore = finish(bShB, priceBefore);

  // every pick either side touches, priced both ways
  const shifts = [];
  const seen = new Set();
  [[aBefore, A], [bBefore, B]].forEach(([sh, t]) => sh.picks.forEach(pk => {
    if (seen.has(pk.id)) return; seen.add(pk.id);
    const bq = priceBefore(pk), aq = priceAfter(pk);
    const heldAfter = aAfter.picks.some(x => x.id === pk.id) ? A
      : bAfter.picks.some(x => x.id === pk.id) ? B : null;
    shifts.push({
      pk, label: pk.label, season: pk.season, round: pk.round,
      origTeam: S.teamById[pk.origRosterId], heldBefore: t, heldAfter,
      before: bq, after: aq, delta: aq.value - bq.value, moved: aq.slot !== bq.slot
    });
  }));
  [[aAfter, A], [bAfter, B]].forEach(([sh, t]) => sh.picks.forEach(pk => {
    if (seen.has(pk.id)) return; seen.add(pk.id);
    const bq = priceBefore(pk), aq = priceAfter(pk);
    shifts.push({
      pk, label: pk.label, season: pk.season, round: pk.round,
      origTeam: S.teamById[pk.origRosterId], heldBefore: null, heldAfter: t,
      before: bq, after: aq, delta: aq.value - bq.value, moved: aq.slot !== bq.slot
    });
  }));
  shifts.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));

  // league-wide ranks after the trade (only two teams move)
  const rankAfter = (metric, getAfter) => {
    const vals = S.teams.map(t => t.rosterId === A.rosterId ? getAfter(aAfter) : t.rosterId === B.rosterId ? getAfter(bAfter) : metric(t));
    const r = rankOf(vals);
    const idx = {}; S.teams.forEach((t, i) => idx[t.rosterId] = r[i]);
    return idx;
  };
  const nowRankAfter = rankAfter(t => t.now, x => x.now);
  const futRankAfter = rankAfter(t => t.future, x => x.future);
  const valRankAfter = rankAfter(t => t.totalValue, x => x.value);
  const posRankAfter = {};
  POS4.forEach(pos => { posRankAfter[pos] = rankAfter(t => t.posNow[pos], x => x.posNow[pos]); });

  let simBefore = null, simAfter = null;
  if (simN) {
    // Common random numbers: identical seed on both runs, so the difference
    // reflects the trade rather than simulation noise.
    const plan = tradeSimPlan(A, B, aAfter, bAfter);
    simBefore = simulate(simN, { seed: plan.seed });
    simAfter = simulate(simN, { overrides: plan.overrides, seed: plan.seed });
  }
  // headline balance stays at today's market prices — that is what you negotiate at
  const aVal = sum(aOut.map(a => a.dv)), bVal = sum(bOut.map(a => a.dv));
  return {
    A, B, aOut, bOut, aAfter, bAfter, aBefore, bBefore, shifts,
    aGives: aVal, bGives: bVal, delta: bVal - aVal,
    nowRankAfter, futRankAfter, valRankAfter, posRankAfter, simBefore, simAfter
  };
}
function fairness(aVal, bVal) {
  const hi = Math.max(aVal, bVal), lo = Math.min(aVal, bVal);
  if (hi <= 0) return 1;
  return lo / hi;
}

/* ================= 2. TRADE CALCULATOR ================= */
/* Five thousand seasons is enough that a one-point swing in title odds is real
   rather than noise, and it runs in about a second — so there is nothing left
   for the user to choose, only a button to press. */
const TRADE_SIMS = 5000;
/** How many of a roster to list before asking for more: enough to pick from without burying what the deal does. */
function LIST_N() { return isNarrow() ? 8 : 12; }
const TradeUI = { a: null, b: null, aOut: [], bOut: [], result: null, sig: null, running: false, tab: 'a', st: { q: '', pos: 'all', limit: 0 }, st2: { q: '', pos: 'all', limit: 0 } };
/** What the current proposal is, so a repeat render does not re-run the sim. */
function tradeSig() {
  return [TradeUI.a, TradeUI.b, TradeUI.aOut.map(a => a.id).join(','), TradeUI.bOut.map(a => a.id).join(',')].join('|');
}
/** Evaluate the current proposal with the simulations running in the background. */
async function tradeRunAsync() {
  const A = S.teamById[TradeUI.a], B = S.teamById[TradeUI.b];
  if (!A || !B || !(TradeUI.aOut.length || TradeUI.bOut.length)) { TradeUI.result = null; TradeUI.sig = null; return null; }
  if (TradeUI.running) return null;
  TradeUI.running = true; render();
  const redraw = () => { if (S.view === 'trade') render(); };
  try {
    await new Promise(r => setTimeout(r, 16));          // let the "Simulating…" state paint first
    const sig = tradeSig();
    const r = tradeEval(A, B, TradeUI.aOut, TradeUI.bOut, 0);
    const plan = tradeSimPlan(A, B, r.aAfter, r.bAfter);
    // both jobs are read from the league now, together, then played alongside each other
    const pb = simulateAsync(TRADE_SIMS, { seed: plan.seed });
    const pa = simulateAsync(TRADE_SIMS, { overrides: plan.overrides, seed: plan.seed });
    const [sb, sa] = await Promise.all([pb, pa]);
    // dropped if the league moved on, or the proposal was edited, while it ran
    if (sb && sa && tradeSig() === sig) { r.simBefore = sb; r.simAfter = sa; TradeUI.result = r; TradeUI.sig = sig; track('trade-evaluated', 'Trade evaluated', true); }
  } catch (e) { console.error(e); }
  TradeUI.running = false; redraw();
  setTimeout(() => { const el = $('#tresult'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  return TradeUI.result;
}
/* ================= desk components =================
   The pieces the trade calculator is made of, kept apart so any page that pairs
   two teams, shows what each side holds, or lets you pick things from a roster
   can use the same ones and look like the same app. */

/** A selectable team as a card in its side's colour ('a' blue, 'b' orange). */
function teamCard(which, T, o) {
  o = o || {};
  const teams = o.teams || S.teams, id = o.id || ('tsel-' + which + '-' + (o.key || 'x'));
  return el('div.tpick.' + which, { style: teamVars(T) },
    mark(T, '.p-big'),
    h('div.tpick-main',
      h('label.tpick-lbl', { for: id }, o.label || (T.rosterId === S.myRosterId ? 'Your team' : which === 'a' ? 'Team A' : 'Team B')),
      o.onPick ? h('select', { id, onchange: e => o.onPick(+e.target.value) },
        teams.map(t => h('option', { value: t.rosterId, selected: T.rosterId === t.rosterId, disabled: t.rosterId === o.disabledId }, t.name)))
        : h('div.tpick-name', T.name),
      h('div.tpick-meta', h('span', `${T.wins}-${T.losses} · ${ord(T.powerRank)} power`),
        isDynasty() ? h('span.tpx', `· ${ord(T.futureRank)} future`) : null,
        T.window ? h('span.tag.tpx', T.window) : null)));
}

/** The same shape the app uses for tradeable things, for a bare player. */
function assetOfPlayer(p) { return { id: p.id, name: p.name, pos: p.pos, dv: p.dv || 0, ref: p, kind: 'player' }; }
/** One line under its name: position and rank, club, age and points for a player; where it should land for a pick. */
function assetMeta(a, short) {
  if (a.kind === 'faab') return 'Waiver budget';
  const sl = a.ref ? a.ref.slotLabel : a.slotLabel, p = a.ref;
  return a.kind === 'pick' ? (sl ? (short ? 'Projects ' : 'Draft pick, projects ') + sl : 'Draft pick')
    : [a.pos + (p.posRank || ''), p.team || 'no team', p.age ? String(Math.floor(p.age)) : null, p.ppg && !short ? fmt(p.ppg, 1) + ' a week' : null].filter(Boolean).join(', ');
}
function assetFace(a) {
  if (a.kind === 'faab') return el('span.p-face.p-pf', { 'aria-hidden': 'true' }, el('i', '$'));
  return a.kind === 'pick' ? face({ pos: 'PICK', round: a.ref ? a.ref.round : a.round }) : a.ref ? face(a.ref) : null;
}
/** A chosen asset, large enough to read: face, name, position, where he plays, value. */
function assetCard(a, o) {
  o = o || {};
  return h('div.dealitem' + (o.compact ? '.compact' : ''),
    assetFace(a),
    h('div.dealmain',
      h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, h('span.dealnm', a.name), a.kind === 'player' && a.ref ? injuryTag(a.ref.injury, a.ref) : null, o.extra || null),
      h('div.tiny.muted.dealmeta', o.meta || assetMeta(a))),
    h('span.dealval.mono', o.value !== undefined ? o.value : kfmt(Math.round(a.dv))),
    o.action ? o.action : (o.onRemove ? h('button.dealx', { title: 'Remove', 'aria-label': 'Remove ' + a.name, onclick: o.onRemove }, ico('close')) : null));
}
/** One thing in a deal, on one line. A player opens his page. */
function dealLine(a, extra) {
  const p = a.kind === 'player' ? a.ref : null, v = a.value !== undefined ? a.value : a.dv, kids = [assetFace(a), el('span.p-who', el('b', a.name), el('small', p && p.injury ? el('em.p-inj', { title: injuryTitle(p) || p.injury }, INJ_SHORT[p.injury] || p.injury) : null, assetMeta(a, isNarrow())))];
  return el('li', p ? plink(p, kids) : el('span.p-pl', kids), extra || null, el('b.p-dl-v', v ? kfmt(Math.round(v)) : '–'));
}
/** A whole deal as one card, wherever one is shown: a panel in each team's colour with its best piece, and what is in it underneath.
 *  `sides` are { team, name, label, items, total, corner, extra(item), foot }. */
function dealCard(o) {
  const two = o.sides.length === 2 && o.sides.every(s => s.team), card = el('article.p-dl.p-inline' + (o.sides.length > 2 ? '.p-many' : '') + (o.cls || ''), { style: { '--n': o.sides.length } },
    el('div.p-dl-h', o.head),
    el('div.p-dl-b', o.sides.map((s, i) => {
      const best = s.items.filter(a => a.kind === 'player' && a.ref).sort((x, y) => (y.dv || y.value || 0) - (x.dv || x.value || 0))[0];
      return el('section' + (two && i ? '.p-r' : ''), el('div.p-dl-t', { style: s.team ? teamVars(s.team) : { '--t': '#5b6775', '--ti': '#fff' } }, best ? cutout(best.ref) : null,
        el('div.p-dl-n', s.team ? mark(s.team) : null, el('span', el('small', s.label), el('b', s.name || (s.team ? s.team.name : 'A former team')))), el('div.p-dl-s', el('b', kfmt(Math.round(s.total))), s.corner || null)),
        el('ul', s.items.length ? s.items.map(a => dealLine(a, s.extra ? s.extra(a) : null)) : el('li.p-mut', 'Nothing')), s.foot ? el('div.p-dl-f', s.foot) : null);
    })), o.foot || null);
  return two ? setPair(card, o.sides[0].team, o.sides[1].team) : card;
}
/**
 * A roster to choose from: tabs, search, position filters, and a grid of cards that
 * toggle in and out of the deal. The page owns the state (`o.st` holds the query, the
 * position and how many are shown); typing filters the grid in place without a re-render.
 */
function assetBrowser(o) {
  const st = o.st, step = o.step || 30, color = o.color || 'a';
  const chosen = o.chosen || new Set();
  const matches = (q) => o.assets.filter(a => (st.pos === 'all' || a.pos === st.pos)
    && (!q || (a.name + ' ' + (a.ref && a.ref.team || '')).toLowerCase().includes(q.toLowerCase())));
  // `o.cols` caps how many cards sit on a row, so names are not squeezed on a wide screen
  const list = h('div.bgrid' + (o.cols ? '.fixed' : '')), more = h('div.row', { style: { justifyContent: 'center', marginTop: '10px' } });
  const item = (a) => {
    const inDeal = chosen.has(a.id), face = assetFace(a);
    return h('button.bitem' + (inDeal ? '.in' : ''), { 'aria-pressed': inDeal ? 'true' : 'false', onclick: () => o.onToggle(a, inDeal) },
      face ? h('span.bface', face) : null,
      h('span.bmain',
        h('span.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, h('span.bnm', a.name), a.kind === 'player' ? injuryTag(a.ref.injury, a.ref) : null),
        h('span.tiny.muted.bmeta', o.meta ? o.meta(a) : assetMeta(a))),
      h('span.bval.mono', o.val ? o.val(a) : kfmt(Math.round(a.dv))),
      h('span.badd', ico(inDeal ? 'check' : 'plus')));
  };
  const fill = (q) => {
    const ms = matches(q), shown = ms.slice(0, st.limit || step);
    clear(list); clear(more);
    if (!ms.length) list.appendChild(h('div.empty', { style: { gridColumn: '1/-1', padding: '28px' } }, 'Nothing matches.'));
    shown.forEach(a => list.appendChild(item(a)));
    if (ms.length > shown.length) more.appendChild(h('button.btn', { onclick: () => { st.limit = (st.limit || step) + step; fill(st.q); } },
      'Show ' + Math.min(step, ms.length - shown.length) + ' more · ' + (ms.length - shown.length) + ' left'));
  };
  fill(st.q);
  const posOpts = o.posOpts || ['all', 'QB', 'RB', 'WR', 'TE'].concat(isDynasty() && o.picks !== false ? ['PICK'] : []);
  const tabs = o.tabs && o.tabs.length > 1 ? h('div.btabs', o.tabs.map(t =>
    h('button.btab.' + t.color + (o.tab === t.k ? '.on' : ''), { onclick: () => o.onTab(t.k) },
      h('span.btab-dot'), h('span.btab-nm', t.label), t.n ? h('span.btab-n', t.n + (o.tabNote || ' in deal')) : null))) : null;
  const shell = h('div.card.tbrowse.t' + color, { id: o.id },
    h('div.bhd', h('h3', o.title || 'Add to the deal'), o.note ? h('span.note', o.note) : null),
    h('div.bd', tabs,
      h('div.bbar',
        h('div.bsearch', ico('finder'), h('input', {
          type: 'search', placeholder: o.placeholder || 'Search...', value: st.q, 'aria-label': 'Search',
          oninput: e => { st.q = e.target.value; st.limit = step; fill(e.target.value); }
        })),
        h('div.chipwrap', posOpts.map(p => h('button.chip' + (st.pos === p ? '.on' : ''), {
          onclick: () => { st.pos = p; st.limit = step; o.onChange(); }
        }, p === 'all' ? 'All' : p === 'PICK' ? 'Picks' : p)))),
      list, more));
  if (o.cols) shell.style.setProperty('--bcols', String(o.cols));
  return shell;
}

/** The words and colour for a value balance. */
function tradeVerdict(f) {
  return f >= 0.93 ? ['Even trade', 'var(--good)'] : f >= 0.82 ? ['Slightly lopsided', 'var(--warning)'] : f >= 0.68 ? ['Lopsided', 'var(--serious)'] : ['Very lopsided', 'var(--critical)'];
}

/* ================= TRADE CALCULATOR =================
   Built like a desk, in the order you think: who is trading, what each side
   sends, is it fair, and only then the long list of things you could add. The
   two trays sit side by side with the balance between them, so every tap on the
   roster below shows its effect on the deal at once. */
function viewTrade() {
  const teams = S.teams;
  if (TradeUI.a === null) TradeUI.a = (S.myRosterId || teams[0].rosterId);
  if (TradeUI.b === null) TradeUI.b = teams.find(t => t.rosterId !== TradeUI.a).rosterId;
  if (TradeUI.a === TradeUI.b) TradeUI.b = teams.find(t => t.rosterId !== TradeUI.a).rosterId;
  const A = S.teamById[TradeUI.a], B = S.teamById[TradeUI.b];
  const T_OF = { a: A, b: B };
  // the trays hold assets from the rosters as they are now: anything a hypothetical move has since taken away is dropped
  [['aOut', A], ['bOut', B]].forEach(([k, T]) => { const have = new Set(assetsOf(T).map(a => a.id)); if (TradeUI[k].some(a => !have.has(a.id))) { TradeUI[k] = TradeUI[k].filter(a => have.has(a.id)); TradeUI.result = null; } });
  const wrap = h('div.pro');

  const outOf = (w) => TradeUI[w + 'Out'];
  const setOut = (w, arr) => { TradeUI[w + 'Out'] = arr; TradeUI.result = null; render(); };
  const sumA = sum(TradeUI.aOut.map(a => a.dv)), sumB = sum(TradeUI.bOut.map(a => a.dv));
  const canRun = TradeUI.aOut.length || TradeUI.bOut.length;
  const f = canRun ? fairness(sumA, sumB) : 1;
  const verdict = tradeVerdict(f);
  const who = (T) => T.rosterId === S.myRosterId ? 'You' : T.name;

  /* ---- what each side sends: its colour, the faces, the total. The heading picks the team. ---- */
  const setTeam = (w, id) => {
    const o = w === 'a' ? 'b' : 'a';
    if (TradeUI[o] === id) { TradeUI[o] = TradeUI[w]; const x = TradeUI.aOut; TradeUI.aOut = TradeUI.bOut; TradeUI.bOut = x; } else TradeUI[w + 'Out'] = [];
    TradeUI[w] = id; TradeUI.result = null; TradeUI.st.q = TradeUI.st2.q = ''; render();
  };
  const half = (w) => {
    const T = T_OF[w], out = outOf(w), send = x => x.rosterId === S.myRosterId ? 'You send' : x.name + ' sends';
    return el('div.p-t-side' + (w === 'b' ? '.p-r' : ''), { style: teamVars(T) },
      el('label.p-t-who', mark(T), el('span.sr', 'Team ' + w.toUpperCase()), el('select', { onchange: e => setTeam(w, +e.target.value) }, teams.map(x => el('option', { value: x.rosterId, selected: x === T }, send(x))))),
      el('div.p-t-v', kfmt(Math.round(w === 'a' ? sumA : sumB))),
      el('div.p-t-as' + (out.length > 3 ? '.p-many' : ''), out.length ? out.map(a => el('button', { type: 'button', title: 'Take ' + a.name + ' out', onclick: () => setOut(w, outOf(w).filter(x => x.id !== a.id)) },
        a.kind === 'player' ? cutout(a.ref, '', true) || face(a.ref) : el('span.p-pick', el('b', String(a.ref.season)), ord(a.ref.round)), el('span', el('b', a.kind === 'player' ? lastName(a.name) : a.ref.slotLabel || ord(a.ref.round)), kfmt(Math.round(a.dv)), el('i', { 'aria-hidden': 'true' }, '×')))) : el('span.p-none', 'Add someone from the list below')));
  };

  /* ---- is it fair, and what next ---- */
  const run = () => {
    if (!canRun || TradeUI.running) return;
    tradeRunAsync();
  };
  const sig = tradeSig();
  const fresh = TradeUI.result && TradeUI.sig === sig;
  if (!canRun) { TradeUI.result = null; TradeUI.sig = null; }
  const runBtn = () => h('button.btn.pri.trun', { disabled: !canRun || TradeUI.running, onclick: run },
    TradeUI.running ? h('span', h('span.spin'), ' Simulating...') : !canRun ? 'Add an asset to start' : fresh ? 'Re-evaluate' : 'Evaluate trade');
  const both = TradeUI.aOut.length > 0 && TradeUI.bOut.length > 0;
  const applyBtn = () => both ? h('button.btn.sm.tapply', {
    disabled: TradeUI.running, title: 'Every page recomputes as if this trade had happened. Nothing is sent to Sleeper.',
    onclick: () => {
      hypProcessTrade(A, B, TradeUI.aOut, TradeUI.bOut);
      TradeUI.aOut = []; TradeUI.bOut = []; TradeUI.result = null; TradeUI.st.q = '';
      go('hypo');
    }
  }, ico('flask'), 'Try it across the site') : null;
  const gap = Math.abs(sumA - sumB), overpay = sumA > sumB ? A : B;
  const word = !canRun ? 'Pick both sides' : !both ? (sumA ? who(A) : who(B)) + (who(sumA ? A : B) === 'You' ? ' send ' : ' sends ') + kfmt(Math.round(gap)) + ' for nothing' : f >= .93 ? 'Even trade' : (overpay === A ? who(A) + (who(A) === 'You' ? ' give ' : ' gives ') : overpay === B && who(A) === 'You' ? 'You get ' : who(B) + (who(B) === 'You' ? ' give ' : ' gives ')) + kfmt(Math.round(gap)) + ' more';
  const partners = teams.filter(x => x !== A);
  wrap.append(teamSwitch('Trade with', partners, B, x => setTeam('b', x.rosterId)),
    el('section.p-trade', half('a'), half('b'), el('div.p-h-odds', el('b.p-wd', word), both ? splitBar(sumA, sumB, A, B) : null)));
  const acts = el('div.p-acts', runBtn(), applyBtn(), canRun ? el('button.btn', { type: 'button', onclick: () => { TradeUI.aOut = []; TradeUI.bOut = []; TradeUI.result = null; render(); } }, 'Clear') : null);
  const body = el('div.p-pad.grid');
  if (canRun) body.append(acts);
  wrap.append(body);

  // how to even it out: the side that is sending less could add the asset closest to the gap
  if (canRun && f < 0.93) {
    const short = sumA < sumB ? A : B, sw = short === A ? 'a' : 'b';
    const taken = new Set(outOf(sw).map(a => a.id));
    const picks = assetsOf(short).filter(a => !taken.has(a.id) && a.dv > 100)
      .sort((x, y) => Math.abs(x.dv - gap) - Math.abs(y.dv - gap)).slice(0, 3);
    if (picks.length) acts.append(h('div.balhelp',
      h('span.tiny.sec', `To even it out, ${who(short) === 'You' ? 'you' : short.name} could add:`),
      picks.map(a => h('button.chip', { onclick: () => setOut(sw, outOf(sw).concat([a])) }, assetFace(a), a.name, h('span.tiny.muted', kfmt(Math.round(a.dv)))))));
  }

  // roster spots: informational, since a real league would make someone cut down
  const spots = S.cfg.activeSpots || 0;
  if (both && spots) {
    const active = (T, out, inc) => { const gone = new Set(out.map(a => a.id)); return T.players.filter(p => !gone.has(p.id) && !T.taxi.has(p.id) && !T.ir.has(p.id)).length + inc.filter(a => a.kind === 'player').length; };
    const over = [[A, TradeUI.aOut, TradeUI.bOut], [B, TradeUI.bOut, TradeUI.aOut]].map(([T, o, i]) => ({ T, n: active(T, o, i) })).filter(x => x.n > spots);
    if (over.length) body.appendChild(h('div', { style: { color: 'var(--bad-text)', fontWeight: 560 } },
      over.map(x => `${x.T.name} would carry ${x.n} active players for ${spots} spots and need to cut ${x.n - spots}. `).join('')));
  }
  let R = fresh ? TradeUI.result : null;
  if (canRun && !R) try { R = tradeEval(A, B, TradeUI.aOut, TradeUI.bOut, 0); } catch (e) { console.error(e); }

  /* ---- the rosters to choose from: side by side, one at a time on a phone ---- */
  const list = (w) => {
    const T = T_OF[w], st = w === 'a' ? TradeUI.st : TradeUI.st2;
    return assetBrowser({
      id: w === 'a' || isNarrow() ? 'tbrowse' : 'tbrowse2', color: w, st, cols: 2,
      step: LIST_N(),
      title: isNarrow() ? 'Add to the deal' : T.name, tabs: isNarrow() ? ['a', 'b'].map(x => ({ k: x, color: x, label: who(T_OF[x]) === 'You' ? 'Your roster' : T_OF[x].name, n: outOf(x).length })) : null, tab: w,
      onTab: k => { TradeUI.tab = k; render(); }, assets: assetsOf(T).sort((x, y) => y.dv - x.dv), chosen: new Set(outOf(w).map(a => a.id)), placeholder: 'Search ' + (who(T) === 'You' ? 'your roster' : T.name),
      onToggle: (a, inDeal) => setOut(w, inDeal ? outOf(w).filter(x => x.id !== a.id) : outOf(w).concat([a])), onChange: () => render()
    });
  };
  wrap.append(setPair(el('div.p-lists', isNarrow() ? list(TradeUI.tab === 'b' ? 'b' : 'a') : [list('a'), list('b')]), A, B));
  // the lists stay right under the deal, and what it does comes after them
  // on a phone the short answer comes before the detail rather than after it
  if (R) wrap.append(setPair(el('div.p-cols', { id: 'tresult' }, el('div.p-stack', isNarrow() ? tradeShort(R) : null, tradeChanges(R), tradeLineups(R)), el('aside', isNarrow() ? null : tradeShort(R), tradeTitle(R), tradeOuts(R))), A, B));
  if (fresh) { const more = tradePicks(R); if (more.childNodes.length) wrap.append(el('div.p-pad', more)); }
  return wrap;
}
/** The heading of a mirrored section: whose side is whose. */
function duelHead(A, B, title, note) {
  const nm = T => T.rosterId === S.myRosterId ? 'You' : T.name;
  return [el('h2', title, note ? el('small', note) : null), el('div.p-tc-h', { 'aria-hidden': 'true' }, el('span.p-tb', mark(A), el('span', nm(A))), el('span.p-tb', el('span', nm(B)), mark(B)))];
}
/** What the deal does to both teams, down the middle of the page: the bar is after it, the line across it is now. */
function tradeChanges(R) {
  const { A, B, aAfter, bAfter, aBefore, bBefore } = R, [CA, CB] = pairColors(A, B, 45), show = (v, d) => d === 'p' ? pct(v, 0) : d ? fmt(v, d) : kfmt(Math.round(v));
  const row = (label, a, b, d, o) => {
    o = o || {}; const mx = Math.max(...a, ...b, d === 'p' ? .1 : 1) * 1.04;
    const side = ([was, now], T, rev) => {
      const x = d === 'p' ? (now - was) * 100 : now - was, k = d === 'p' ? 1 : d, flat = Math.abs(x) < (k ? .05 : .5), r = o.pos ? [T.posNow[o.pos + 'Rank'], R.posRankAfter[o.pos][T.rosterId]] : null;
      const val = el('span.p-tc-v', el('b.p-pts', show(now, d)), el('small', 'now ' + show(was, d), r && r[0] !== r[1] ? el('span.p-tc-r', ord(r[0]) + ' → ' + ord(r[1])) : null));
      const ch = el('b.p-d' + (flat ? '' : (o.low ? x < 0 : x > 0) ? '.p-up' : '.p-dn'), flat ? '0' : k ? sgn(x, k) : (x > 0 ? '+' : '−') + kfmt(Math.round(Math.abs(x))));
      const bar = el('span.p-lb' + (rev ? '.p-rev' : '') + (o.bare ? '.p-none' : ''), { 'aria-hidden': 'true' }, o.bare ? null : [el('i', { style: { width: clamp(now / mx * 100, 0, 100) + '%' } }), el('u', { style: { [rev ? 'right' : 'left']: clamp(was / mx * 100, 0, 100) + '%' } })]);
      return rev ? [el('div.p-l', { role: 'cell' }, val, ch), bar] : [bar, el('div.p-l.p-r', { role: 'cell' }, ch, val)];
    };
    return el('div.p-lu.p-tc', { role: 'row' }, side(a, A, true), el('b.p-tc-n', { role: 'rowheader' }, label), side(b, B));
  };
  const both = (label, f, d, o) => row(label, [f(aBefore), f(aAfter)], [f(bBefore), f(bAfter)], d, o), odds = (label, k) => R.simAfter ? row(label, ...[A, B].map(T => [R.simBefore.by[T.rosterId][k], R.simAfter.by[T.rosterId][k]]), 'p') : null;
  return el('section', duelHead(A, B, 'What changes', 'the line on each bar is now'), el('div.p-lus', { role: 'table', 'aria-label': 'What changes for both teams', style: { '--a': CA, '--b': CB } },
    both('Points a week', x => x.now, 1), odds('Playoffs', 'playoff'), odds('Title', 'title'), POS4.map(p => both(p + ' starters', x => x.posNow[p], 1, { pos: p })), both('Player value', x => sum(x.players.map(p => p.dv || 0)), 0),
    isDynasty() ? [both('Draft picks', x => x.pickCapital, 0), both('In 2-3 years', x => x.future, 1), both('Average age', x => x.age || 0, 1, { low: true, bare: true })] : null));
}
/** Both best lineups after the deal, spot by spot, with whoever was not starting before marked. */
function tradeLineups(R) {
  const { A, B } = R, [CA, CB] = pairColors(A, B, 45), la = R.aAfter.starters, lb = R.bAfter.starters, mx = Math.max(20, ...la.concat(lb).map(s => s.player ? s.player.ppg || 0 : 0)) * 1.04;
  const side = (before, inc) => { const was = new Set(before.filter(s => s.player).map(s => s.player.id)), got = new Set(inc.map(a => a.id)); return p => !p || was.has(p.id) ? null : got.has(p.id) ? 'New' : 'Off the bench'; };
  const ta = side(R.aBefore.starters, R.bOut), tb = side(R.bBefore.starters, R.aOut);
  const man = (p, tag) => p ? [plink(p, face(p), el('span.p-who', el('b', shortName(p.name)), el('small', tag ? el('em.p-new', tag) : [p.pos, p.team || 'no team'].join(', ')))), el('span.p-pts', fmt(p.ppg || 0, 1))] : [el('span.p-mut', 'Empty'), el('span.p-pts', '0.0')];
  const bar = (p, rev) => el('span.p-lb' + (rev ? '.p-rev' : ''), { 'aria-hidden': 'true' }, el('i', { style: { width: clamp((p ? p.ppg || 0 : 0) / mx * 100, 0, 100) + '%' } }));
  return el('section', duelHead(A, B, 'Lineups after the trade', 'best lineup, points in a usual week'), el('div.p-lus', { style: { '--a': CA, '--b': CB } }, la.map((s, i) => {
    const a = s.player, b = lb[i] && lb[i].player, x = ta(a), y = tb(b);
    return el('div.p-lu' + (x || y ? '.p-chg' : ''), el('div.p-l', man(a, x)), bar(a, true), el('span.p-slot', el('b', SLOT_LABEL[s.slot] || s.slot)), bar(b), el('div.p-l.p-r', man(b, y).reverse()));
  })));
}
/** The deal in a line for each team. */
function tradeShort(R) {
  const one = (T, was, now) => {
    const d = now.now - was.now, f = now.future - was.future, w = (x, big) => x > big ? 'better' : x < -big ? 'worse' : 'same', n = w(d, .5), l = isDynasty() ? w(f, 1) : 'same';
    const head = n === l ? (n === 'same' ? 'Not much changes' : n === 'better' ? (isDynasty() ? 'Better now and later' : 'Better') : isDynasty() ? 'Worse now and later' : 'Worse') : !isDynasty() ? (n === 'better' ? 'Better' : 'Worse') : n === 'same' ? 'About the same now, ' + l + ' later' : l === 'same' ? cap1(n) + ' now, about the same later' : cap1(n) + ' now, ' + l + ' later';
    return el('div.p-mv', mark(T), el('span.p-who', el('b', head), el('small', T.rosterId === S.myRosterId ? 'You' : T.name)), el('span.p-gain' + (Math.abs(d) < .05 ? '.p-mut' : d < 0 ? '.p-dn' : ''), { title: 'Points a week' }, Math.abs(d) < .05 ? '0' : sgn(d, 1)));
  };
  return el('section', el('h2', 'In short', el('small', 'points a week')), one(R.A, R.aBefore, R.aAfter), one(R.B, R.bBefore, R.bAfter));
}
function cap1(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
/** Whose title odds move, the two teams in the deal first. Anyone else who barely moves is only counted. */
function tradeTitle(R) {
  if (!R.simAfter) return el('section', el('h2', 'Title odds'), el('p.p-mut', 'Press Evaluate trade to play out ' + TRADE_SIMS.toLocaleString() + ' seasons with and without it.'));
  const all = S.teams.map(t => ({ t, b: R.simBefore.by[t.rosterId].title, a: R.simAfter.by[t.rosterId].title })).map(x => Object.assign(x, { d: (x.a - x.b) * 100, in: x.t === R.A || x.t === R.B })).sort((x, y) => y.in - x.in || Math.abs(y.d) - Math.abs(x.d));
  const rows = isSimple() ? all.filter(x => x.in || Math.abs(x.d) >= .5).slice(0, 6) : all, rest = all.length - rows.length;
  return el('section', el('h2', 'Title odds', el('small', 'the whole league')), rows.map(x => el('div.p-mv', mark(x.t), el('span.p-who', el('b', x.t.name), el('small', pct(x.b, 1) + ' now, ' + pct(x.a, 1) + ' after')), el('span.p-tt', diffB(x.d, 1)))),
    rest ? el('p.p-mut.p-rest', rest + (rest === 1 ? ' other team barely moves' : ' other teams barely move')) : null);
}
/** Starters who lose their place: traded away, or pushed to the bench. */
function tradeOuts(R) {
  const outs = (T, was, now, sent) => { const still = new Set(now.starters.filter(s => s.player).map(s => s.player.id)), gone = new Set(sent.map(a => a.id)); return was.starters.filter(s => s.player && !still.has(s.player.id)).map(s => ({ T, p: s.player, gone: gone.has(s.player.id) })); };
  const list = outs(R.A, R.aBefore, R.aAfter, R.aOut).concat(outs(R.B, R.bBefore, R.bAfter, R.bOut));
  return list.length ? el('section', el('h2', 'Out of the lineup'), list.map(x => el('div.p-mv', plink(x.p, face(x.p), who(x.p, (x.T.rosterId === S.myRosterId ? 'Yours, ' : x.T.name + ', ') + (x.gone ? 'traded' : 'to the bench'))), el('span.p-pts', fmt(x.p.ppg || 0, 1))))) : null;
}
/** The Detailed view's extra: every pick the deal reprices. */
function tradePicks(R) {
  const wrap = h('div.grid');
  const moved = (R.shifts || []).filter(x => Math.abs(x.delta) >= 25 || x.moved);
  // picks that change hands, and picks that stay put but are worth something different afterwards
  const traded = moved.filter(x => x.heldBefore !== x.heldAfter), kept = moved.filter(x => x.heldBefore === x.heldAfter);
  const anyPickInDeal = R.aOut.concat(R.bOut).some(a => a.kind === 'pick');
  if (moved.length) {
    const who = (t) => t ? el('span.p-tb', mark(t), el('span', t.name)) : '—';
    const pickTable = (rows, showHolder) => table([
      { k: 'label', h: 'Pick', sort: r => r.season * 10 + r.round, f: r => h('div.row', { style: { gap: '6px' } }, h('b', r.label)) },
      { k: 'holder', prio: 2, h: showHolder ? 'Ends up with' : 'Held by', sortable: false, f: r => r.heldBefore && r.heldAfter && r.heldBefore !== r.heldAfter ? h('span', who(r.heldAfter), h('span.muted.tiny', ' from ' + r.heldBefore.name)) : h('span', who(r.heldAfter || r.heldBefore)) },
      { k: 'slot', h: 'Projected slot', num: true, sort: r => r.after.slot, f: r => r.before.slot === r.after.slot ? h('span.mono', r.round + '.' + String(r.after.slot).padStart(2, '0')) : h('span.mono', h('span.muted', r.round + '.' + String(r.before.slot).padStart(2, '0') + ' → '), h('b', r.round + '.' + String(r.after.slot).padStart(2, '0'))) },
      { k: 'tier', prio: 2, h: 'Tier', sortable: false, f: r => r.before.tier === r.after.tier ? h('span.tag', r.after.tier) : h('span', h('span.tiny.muted', r.before.tier + ' → '), h('span.tag', { style: { borderColor: 'var(--s1)', color: 'var(--s1)' } }, r.after.tier)) },
      { k: 'val', h: 'Value', num: true, sort: r => r.after.value, f: r => h('span.mono', h('span.muted', kfmt(r.before.value) + ' → '), h('b', kfmt(r.after.value))) },
      { k: 'delta', h: 'Change', num: true, sort: r => r.delta, f: r => Math.abs(r.delta) < 1 ? h('span.flat.tiny', '–') : deltaTag(r.delta, 0) }
    ], rows, { sortKey: 'delta', sortDir: 1 });
    const sub = (t, n) => h('div.tiny.sec', { style: { margin: '2px 0 6px', fontWeight: 600 } }, t, n ? h('span.muted', { style: { fontWeight: 400 } }, ' · ' + n) : null);
    const repriceCard = proOnly(card(anyPickInDeal ? 'How this trade moves the draft order' : 'Side effect: picks repriced by this trade',
      anyPickInDeal ? 'a pick is worth what its slot is worth, and this trade changes where these teams finish'
        : 'no pick changes hands, but the picks both teams already own are worth something different afterwards',
      h('div', { style: { display: 'grid', gap: '14px' } },
        traded.length ? h('div', sub('Picks in this deal'), pickTable(traded, true)) : null,
        kept.length ? h('div', sub('Picks already owned, repriced', 'not part of the deal: the trade makes a team stronger or weaker, which moves where its own picks are expected to land'), pickTable(kept, false)) : null,
        h('div.tiny.muted',
          'Slots assume the usual inverse-standings order, projected from each team\'s roster after the trade, weighted toward where a roster is heading the further out the pick is. '
          + 'The headline balance above uses today\'s market prices for what is actually traded, and leaves this repricing out.'))));
    if (repriceCard) wrap.appendChild(repriceCard);
  }
  return wrap;
}

