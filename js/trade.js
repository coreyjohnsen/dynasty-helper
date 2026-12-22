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
const TradeUI = { a: null, b: null, aOut: [], bOut: [], result: null, sig: null, running: false, tab: 'a', st: { q: '', pos: 'all', limit: 30 }, st2: { q: '', pos: 'all', limit: 30 } };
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
function assetMeta(a) {
  if (a.kind === 'faab') return 'Waiver budget';
  const sl = a.ref ? a.ref.slotLabel : a.slotLabel, tier = a.ref ? a.ref.tier : null;
  return a.kind === 'pick'
    ? (sl ? `Draft pick · projects ${sl}` + (tier ? ' (' + tier + ')' : '') : 'Draft pick')
    : [a.ref.team || 'FA', a.ref.age ? fmt(a.ref.age, 0) + ' yrs' : null, a.ref.ppg ? fmt(a.ref.ppg, 1) + ' pts/wk' : null].filter(Boolean).join(' · ');
}
function assetFace(a) {
  return a.kind === 'pick' || a.kind === 'faab' ? h('div.pickface', ico('draft')) : (isSimple() && a.ref ? playerFace(a.ref, { lg: true }) : null);
}
/** A chosen asset, large enough to read: face, name, position, where he plays, value. */
function assetCard(a, o) {
  o = o || {};
  return h('div.dealitem' + (o.compact ? '.compact' : ''),
    assetFace(a),
    h('div.dealmain',
      h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, a.kind === 'faab' ? h('span.pill.pos-NA', 'FAAB') : posPill(a.pos), h('span.dealnm', a.name), a.kind === 'player' && a.ref ? injuryTag(a.ref.injury, a.ref) : null, o.extra || null),
      h('div.tiny.muted.dealmeta', o.meta || assetMeta(a))),
    h('span.dealval.mono', o.value !== undefined ? o.value : kfmt(Math.round(a.dv))),
    o.action ? o.action : (o.onRemove ? h('button.dealx', { title: 'Remove', 'aria-label': 'Remove ' + a.name, onclick: o.onRemove }, ico('close')) : null));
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
        h('span.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, posPill(a.pos), h('span.bnm', a.name), a.kind === 'player' ? injuryTag(a.ref.injury, a.ref) : null),
        h('span.tiny.muted.bmeta', o.meta ? o.meta(a) : assetMeta(a))),
      h('span.bval.mono', o.val ? o.val(a) : kfmt(Math.round(a.dv))),
      h('span.badd', ico(inDeal ? 'check' : 'plus')));
  };
  const fill = (q) => {
    const ms = matches(q), shown = ms.slice(0, st.limit);
    clear(list); clear(more);
    if (!ms.length) list.appendChild(h('div.empty', { style: { gridColumn: '1/-1', padding: '28px' } }, 'Nothing matches.'));
    shown.forEach(a => list.appendChild(item(a)));
    if (ms.length > shown.length) more.appendChild(h('button.btn', { onclick: () => { st.limit += step; fill(st.q); } },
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

/** One team's starting lineup after a deal, slot by slot: who starts, who is new, and who they replace. */
function lineupAfter(T, which, before, after, incoming, outgoing) {
  const outIds = new Set(outgoing.filter(a => a.kind === 'player').map(a => a.id));
  const inIds = new Set(incoming.filter(a => a.kind === 'player').map(a => a.id));
  const startedAfter = new Set(after.filter(s => s.player).map(s => s.player.id));
  const startedBefore = new Set(before.filter(s => s.player).map(s => s.player.id));
  const tot = (lu) => sum(lu.map(s => s.player ? s.player.ppg || 0 : 0));
  const tb = tot(before), ta = tot(after);
  // a starter sliding from RB1 to RB2 has not changed anything; only a new face in the lineup has
  const rows = after.map(s => {
    const p = s.player, fresh = p && !startedBefore.has(p.id), arrived = fresh && inIds.has(p.id);
    // the same row the roster page draws its lineup with: tier tint, headshot, injury, NFL team
    return h('div.lnrow.lurow' + (fresh ? '.chg' : ''),
      h('span.tag', { style: { textAlign: 'center' } }, SLOT_LABEL[s.slot] || s.slot),
      p ? h('div.row', { style: { gap: '7px', minWidth: 0, flexWrap: 'nowrap' } },
        isSimple() ? playerFace(p) : posPill(p.pos),
        h('div.lumain',
          h('div.row', { style: { gap: '6px', flexWrap: 'nowrap', minWidth: 0 } },
            pname(p, { face: false, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: '540' } }),
            injuryTag(p.injury, p),
            p.team ? (isSimple() ? teamLogo(p.team) : h('span.tiny.muted', p.team)) : null),
          isSimple() && (SLOT_ELIG[s.slot] || [s.slot]).length > 1 ? h('div.tiny.muted', p.pos + (p.age ? ' · ' + fmt(p.age, 0) + ' yrs' : '')) : null),
        fresh ? h('span.tag.lunew' + (arrived ? '' : '.bench'), arrived ? 'NEW' : isNarrow() ? 'from BN' : 'from bench') : null)
        : h('span.muted.tiny', 'empty'),
      h('span.mono.tiny.sec', p ? fmt(p.ppg || 0, 1) : '—'));
  });
  // starters who lose their place: traded away, or pushed to the bench by someone new
  const benched = before.filter(s => s.player && !startedAfter.has(s.player.id)).map(s => s.player);
  return h('div.lucmp.' + which,
    h('div.lucmp-hd', teamCell(T), h('span', { style: { flex: 1 } }),
      h('span.tiny.muted.mono', fmt(tb, 1) + ' → '), h('b.mono', fmt(ta, 1)), deltaTag(ta - tb, 1)),
    h('div.lurows', rows),
    benched.length ? h('div.luout',
      h('span.tiny.muted', 'Out of the lineup'),
      benched.map(p => h('span.luoutp',
        isSimple() ? playerFace(p, { xs: true }) : posPill(p.pos),
        pname(p, { face: false }),
        h('span.tiny.muted', outIds.has(p.id) ? 'traded' : 'to the bench')))) : null);
}
/** The two lineups side by side. */
function lineupsCard(A, B, lu, aOut, bOut) {
  return card('Projected starting lineups after the trade', 'best lineup from each roster, by projected points a week · highlighted: starters who were not starting before',
    h('div.lucmps', lineupAfter(A, 'a', lu.a.before, lu.a.after, bOut, aOut), lineupAfter(B, 'b', lu.b.before, lu.b.after, aOut, bOut)));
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
      el('label.p-t-who', el('span.sr', 'Team ' + w.toUpperCase()), el('select', { onchange: e => setTeam(w, +e.target.value) }, teams.map(x => el('option', { value: x.rosterId, selected: x === T }, send(x))))),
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
      picks.map(a => h('button.chip', { onclick: () => setOut(sw, outOf(sw).concat([a])) }, posPill(a.pos), a.name, h('span.tiny.muted', kfmt(Math.round(a.dv)))))));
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
  if (R) body.append(tradeChanges(R));
  if (fresh) body.append(tradeResult(R));

  /* ---- the rosters to choose from: side by side, one at a time on a phone ---- */
  const list = (w) => {
    const T = T_OF[w], st = w === 'a' ? TradeUI.st : TradeUI.st2;
    return assetBrowser({
      id: w === 'a' || isNarrow() ? 'tbrowse' : 'tbrowse2', color: w, st, cols: 2,
      meta: a => a.kind === 'player' && a.ref ? [a.pos, a.ref.ppg ? fmt(a.ref.ppg, 1) + ' a week' : null, a.ref.age ? Math.floor(a.ref.age) : null].filter(Boolean).join(', ') : assetMeta(a),
      title: isNarrow() ? 'Add to the deal' : T.name, tabs: isNarrow() ? ['a', 'b'].map(x => ({ k: x, color: x, label: who(T_OF[x]) === 'You' ? 'Your roster' : T_OF[x].name, n: outOf(x).length })) : null, tab: w,
      onTab: k => { TradeUI.tab = k; render(); }, assets: assetsOf(T).sort((x, y) => y.dv - x.dv), chosen: new Set(outOf(w).map(a => a.id)), placeholder: 'Search ' + (who(T) === 'You' ? 'your roster' : T.name),
      onToggle: (a, inDeal) => setOut(w, inDeal ? outOf(w).filter(x => x.id !== a.id) : outOf(w).concat([a])), onChange: () => render()
    });
  };
  wrap.append(setPair(el('div.p-lists', isNarrow() ? list(TradeUI.tab === 'b' ? 'b' : 'a') : [list('a'), list('b')]), A, B));
  return wrap;
}
/** What the deal does to both teams at once: now, after, and the change, with odds once the seasons have been played out. */
function tradeChanges(R) {
  const { A, B, aAfter, bAfter, aBefore, bBefore } = R, n = isNarrow(), show = (v, d) => d === 'p' ? pct(v, 0) : d ? fmt(v, d) : kfmt(Math.round(v));
  const cells = (b, a, d, low) => { const x = d === 'p' ? (a - b) * 100 : a - b, k = d === 'p' ? 1 : d; return [el('td.p-was', show(b, d)), el('td', el('b', show(a, d))), el('td', el('b.p-d' + (Math.abs(x) < (k ? .05 : .5) ? '' : (low ? x < 0 : x > 0) ? '.p-up' : '.p-dn'), Math.abs(x) < (k ? .05 : .5) ? '0' : sgn(k ? x : Math.round(x), k)))]; };
  const row = (label, f, d, low) => el('tr', el('th', { scope: 'row' }, label), cells(f(aBefore), f(aAfter), d, low), cells(f(bBefore), f(bAfter), d, low));
  const odds = (label, k) => R.simAfter ? el('tr', el('th', { scope: 'row' }, label), cells(R.simBefore.by[A.rosterId][k], R.simAfter.by[A.rosterId][k], 'p'), cells(R.simBefore.by[B.rosterId][k], R.simAfter.by[B.rosterId][k], 'p')) : null;
  const nm = T => T.rosterId === S.myRosterId ? 'You' : T.name;
  return setPair(el('section', el('h2', 'What changes'), el('div.p-tw', el('table.p-ch', el('thead', el('tr', el('td'), n ? [el('th', { colspan: 2 }, nm(A)), el('th', { colspan: 2 }, nm(B))] : [el('th', { colspan: 3 }, nm(A)), el('th', { colspan: 3 }, nm(B))]),
    el('tr.p-s', el('td'), ['now', 'after', 'change', 'now', 'after', 'change'].map(x => el('th' + (x === 'now' ? '.p-was' : ''), { scope: 'col' }, x)))),
    el('tbody', row('Points a week', x => x.now, 1), odds('Make the playoffs', 'playoff'), odds('Win the title', 'title'), POS4.map(p => row(p + ' starters', x => x.posNow[p], 1)), row('Player value', x => sum(x.players.map(p => p.dv || 0)), 0),
      isDynasty() ? [row('Draft picks', x => x.pickCapital, 0), row('In 2-3 years', x => x.future, 1), row('Average age', x => x.age || 0, 1, true)] : null))),
    lineupsCard(A, B, { a: { before: aBefore.starters, after: aAfter.starters }, b: { before: bBefore.starters, after: bAfter.starters } }, R.aOut, R.bOut)), A, B);
}
function tradeResult(R) {
  const { A, B, aAfter, bAfter, aBefore, bBefore } = R;
  const wrap = h('div.grid', { id: 'tresult' });

  // positional impact
  const posRows = [];
  POS4.forEach(pos => {
    posRows.push({ pos, team: A.name, before: aBefore.posNow[pos], after: aAfter.posNow[pos], rank: R.posRankAfter[pos][A.rosterId], was: A.posNow[pos + 'Rank'] });
    posRows.push({ pos, team: B.name, before: bBefore.posNow[pos], after: bAfter.posNow[pos], rank: R.posRankAfter[pos][B.rosterId], was: B.posNow[pos + 'Rank'] });
  });
  const posCard = proOnly(card('Positional rankings after the trade', 'starting-lineup output per position, and where that ranks in the league',
    table([
      { k: 'pos', h: 'Pos', f: r => posPill(r.pos) },
      { k: 'team', h: 'Team' },
      { k: 'before', h: 'Before', num: true, f: r => fmt(r.before, 1) },
      { k: 'after', h: 'After', num: true, f: r => h('b.mono', fmt(r.after, 1)) },
      { k: 'chg', h: 'Change', num: true, sort: r => r.after - r.before, f: r => deltaTag(r.after - r.before, 1) },
      { k: 'rank', prio: 2, h: 'League rank', num: true, f: r => r.was !== r.rank ? h('span', h('span.muted', ord(r.was) + ' → '), h('b', ord(r.rank))) : ord(r.rank) }
    ], posRows, { sortKey: 'chg', sortDir: -1 })));
  if (posCard) wrap.appendChild(posCard);

  const moved = (R.shifts || []).filter(x => Math.abs(x.delta) >= 25 || x.moved);
  // picks that change hands, and picks that stay put but are worth something different afterwards
  const traded = moved.filter(x => x.heldBefore !== x.heldAfter), kept = moved.filter(x => x.heldBefore === x.heldAfter);
  const anyPickInDeal = R.aOut.concat(R.bOut).some(a => a.kind === 'pick');
  if (moved.length) {
    const who = (t) => t ? t.short : '—';
    const pickTable = (rows, showHolder) => table([
      { k: 'label', h: 'Pick', sort: r => r.season * 10 + r.round, f: r => h('div.row', { style: { gap: '6px' } }, posPill('PICK'), h('b', r.label)) },
      { k: 'holder', prio: 2, h: showHolder ? 'Ends up with' : 'Held by', sortable: false, f: r => r.heldBefore && r.heldAfter && r.heldBefore !== r.heldAfter ? h('span', h('span.muted', who(r.heldBefore) + ' → '), h('b', who(r.heldAfter))) : h('span', who(r.heldAfter || r.heldBefore)) },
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

  if (R.simAfter) {
    const rows = S.teams.map(t => ({ t, b: R.simBefore.by[t.rosterId], a: R.simAfter.by[t.rosterId] }))
      .sort((x, y) => y.a.title - x.a.title);
    wrap.appendChild(card('League-wide contender shake-up', 'how everyone\'s championship odds move: third parties shift too',
      divBar(rows.map(r => ({
        label: r.t.name, v: (r.a.title - r.b.title) * 100, vl: sgn((r.a.title - r.b.title) * 100, 1) + 'pp',
        tip: `<div class="k">${esc(r.t.name)}</div>Title odds <b>${pct(r.b.title, 1)}</b> → <b>${pct(r.a.title, 1)}</b><br>Playoffs <b>${pct(r.b.playoff, 0)}</b> → <b>${pct(r.a.playoff, 0)}</b>`
      })), { dec: 1, labelW: '170px' })));
  }
  return wrap;
}

