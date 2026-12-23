"use strict";
/* ================= 15. PLAYERS =================
   Everyone the market prices, ranked, and the best of what nobody in the league
   has picked up. Two lists on one page because they answer the two questions
   people actually bring to a rankings page: where does this player sit, and who
   could I go and get for nothing. */
/* how many rows a list opens with, and how many more each press adds: fewer on a phone, where every row is a thumb of scrolling */
const plStep = () => isNarrow() ? 20 : 50, faStep = () => isNarrow() ? 10 : 15;
const PlayersUI = { sort: 'dv', q: '', sec: 'rank', moreOpen: false, pos: [], picks: true, limit: plStep(), owner: 'all', faPos: [], faLimit: faStep(), market: 'any', window: 'any' };
const RANK_POS = ['QB', 'RB', 'WR', 'TE'];

/** A draft pick as a row among the players. Once the next draft has an order it is called by its slot, "2027 1.01"; further out
 *  nobody can call that, so it is only a first or a second, priced on where that team seems to be heading. */
function pickRow({ pk, dv, holder, orig }) {
  const kind = pk.settled ? 'Slot is set' : pk.named ? 'Projected slot' : 'Likely ' + String(pk.tier).toLowerCase();
  return { pos: 'PICK', id: null, name: pk.season + ' ' + (pk.named ? pk.slotLabel : ROUND_WORD[pk.round] || pk.round + 'th'), round: pk.round, dv, _holder: holder, _note: isNarrow() && orig ? (pk.named ? 'from ' : String(pk.tier).toLowerCase() + ', from ') + orig.name : kind + (orig ? ', from ' + orig.name : '') };
}
function viewPlayers() {
  const wrap = h('div.grid');
  const ownerOf = {};
  S.teams.forEach(t => t.players.forEach(p => { ownerOf[p.id] = t; }));
  const me = S.teamById[S.myRosterId];

  /* ---- the rankings ----
     Kickers and defences are left out: the market does not price them, so a
     value ranking has nothing to say about them — they are in the waiver list,
     ranked on projection, where they belong. */
  const priced = Object.values(S.index).filter(p => RANK_POS.includes(p.pos) && ((p.dv || 0) > 0 || ownerOf[p.id]));
  priced.sort((a, b) => ((b.dv || 0) - (a.dv || 0)) || ((b.ppg || 0) - (a.ppg || 0)));
  // the rank is the player's place in the whole market, fixed, so filtering to
  // one position still says where he sits overall
  const overall = {}, posRank = {}, posCount = {};
  priced.forEach((p, i) => {
    overall[p.id] = i + 1;
    posCount[p.pos] = (posCount[p.pos] || 0) + 1;
    posRank[p.id] = posCount[p.pos];
  });

  const posOn = PlayersUI.pos.length ? PlayersUI.pos : RANK_POS;
  let players = priced.filter(p => posOn.includes(p.pos));
  if (PlayersUI.owner === 'mine') players = players.filter(p => ownerOf[p.id] && ownerOf[p.id].rosterId === S.myRosterId);
  else if (PlayersUI.owner === 'rostered') players = players.filter(p => ownerOf[p.id]);
  else if (PlayersUI.owner === 'fa') players = players.filter(p => !ownerOf[p.id]);
  // the market filters: who the price and the production disagree about, and which
  // way each player's value leans in time
  const sigs = signalMap(), tls = timelineMap();
  if (PlayersUI.market !== 'any') players = players.filter(p => sigs[p.id] && sigs[p.id].kind === PlayersUI.market);
  if (PlayersUI.window !== 'any' && isDynasty()) players = players.filter(p => tls[p.id] && tls[p.id].kind === PlayersUI.window);
  const filtered = PlayersUI.market !== 'any' || (PlayersUI.window !== 'any' && isDynasty());
  // a name search narrows the list the same way; the rank column still says where each one sits overall
  const qn = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const q = qn(PlayersUI.q);
  if (q) players = players.filter(p => qn(p.name).includes(q) || (p.team && p.team.toLowerCase() === q));

  // where the league's own draft picks fall among them — the real picks, held by
  // whoever holds them, priced where they are projected to land
  const showPicks = isDynasty() && PlayersUI.picks && PlayersUI.owner !== 'fa' && !filtered && !q;
  let picks = [];
  if (showPicks) {
    S.teams.forEach(t => (t.pickAssets || []).forEach(pk => {
      if (PlayersUI.owner === 'mine' && t.rosterId !== S.myRosterId) return;
      picks.push({ _pick: true, pk, holder: t, orig: S.teamById[pk.origRosterId], dv: pk.value || 0 });
    }));
  }

  // merge by value, players first on a tie so a pick never pushes a player down
  const merged = players.map(p => ({ _pick: false, p, dv: p.dv || 0 })).concat(picks)
    .sort((a, b) => (b.dv - a.dv) || (a._pick - b._pick));
  // the limit counts players; picks that fall inside the shown range come along
  let shownPlayers = 0; const shown = [];
  for (const r of merged) {
    if (!r._pick) { if (shownPlayers >= PlayersUI.limit) break; shownPlayers++; }
    shown.push(r);
  }

  const chips = (list, on, set) => h('div.chipwrap', [
    h('button.chip' + (!on.length ? '.on' : ''), { onclick: () => { set([]); render(); } }, 'All')
  ].concat(list.map(p => h('button.chip' + (on.includes(p) ? '.on' : ''), {
    onclick: () => { set(on.includes(p) ? on.filter(x => x !== p) : on.concat([p])); render(); }
  }, p))));

  const wk = S.phase === 'offseason' ? 0 : nextWeek(), key = { trend30: p => p.trend30 || 0, ppg: p => p.ppg || 0, week: p => wk && !onBye(p, wk) ? pw(p, wk) : 0, age: p => -(p.age || 99), fppg: p => p.fppg || 0 }[PlayersUI.sort];
  // sorted by anything but value, the list is players only: a pick has no scoring, age or trend to rank
  const list = key ? players.slice().sort((a, b) => key(b) - key(a)).slice(0, PlayersUI.limit) : shown.map(r => r._pick ? pickRow(r) : r.p);
  if (key) shownPlayers = list.length;
  const order = {}; list.filter(p => p.id).forEach(p => { order[p.id] = key ? null : overall[p.id]; });
  const total = players.length;
  // On a phone six filter groups would sit above the first player, so only the position chips stay in view and the
  // rest open from one button that says how many of them are doing something.
  const search = h('div.bsearch.plsearch', ico('finder'), h('input', {
    type: 'search', placeholder: 'Search players or an NFL team (e.g. KC)', value: PlayersUI.q, 'aria-label': 'Search players', 'data-keep': 'plsearch',
    oninput: e => { PlayersUI.q = e.target.value; PlayersUI.limit = plStep(); clearTimeout(PlayersUI._t); PlayersUI._t = setTimeout(render, 160); }
  }));
  const posFld = h('label.fld', 'Position', chips(RANK_POS, PlayersUI.pos, v => { PlayersUI.pos = v; PlayersUI.limit = plStep(); }));
  const activeFilters = (PlayersUI.owner !== 'all' ? 1 : 0) + (isDynasty() && !PlayersUI.picks ? 1 : 0) + (PlayersUI.market !== 'any' ? 1 : 0) + (isDynasty() && PlayersUI.window !== 'any' ? 1 : 0);
  const fold = isNarrow();
  const controls = h('div', { style: { display: 'grid', gap: '10px' } },
    search,
    fold ? posFld : null,
    fold ? h('button.btn.sm', { style: { justifySelf: 'start' }, 'aria-expanded': PlayersUI.moreOpen ? 'true' : 'false',
      onclick: () => { PlayersUI.moreOpen = !PlayersUI.moreOpen; render(); } },
      ico('sliders'), PlayersUI.moreOpen ? 'Hide filters' : 'More filters' + (activeFilters ? ' · ' + activeFilters + ' on' : '')) : null,
    fold && !PlayersUI.moreOpen ? null : h('div.row', { style: { gap: '14px', alignItems: 'flex-end' } },
      fold ? null : posFld,
      h('label.fld', 'Rostered',
        segmented(isNarrow()
          ? [{ k: 'all', label: 'All' }, { k: 'mine', label: 'Mine' }, { k: 'rostered', label: 'Taken' }, { k: 'fa', label: 'FA' }]
          : [{ k: 'all', label: 'Everyone' }, { k: 'mine', label: 'Mine' }, { k: 'rostered', label: 'Rostered' }, { k: 'fa', label: 'Free agents' }],
          PlayersUI.owner, v => { PlayersUI.owner = v; PlayersUI.limit = plStep(); render(); })),
      isDynasty() ? h('label.fld', 'Draft picks',
        segmented([{ k: true, label: 'Show' }, { k: false, label: 'Hide' }], PlayersUI.picks, v => { PlayersUI.picks = v; render(); })) : null),
    fold && !PlayersUI.moreOpen ? null : h('div.row', { style: { gap: '14px', alignItems: 'flex-end' } },
      h('label.fld', 'Market', segmented([{ k: 'any', label: 'Any' }, { k: 'buy', label: 'Buy low' }, { k: 'sell', label: 'Sell high' }],
        PlayersUI.market, v => { PlayersUI.market = v; PlayersUI.limit = plStep(); render(); })),
      isDynasty() ? h('label.fld', 'Timeline', segmented([{ k: 'any', label: 'Any' }, { k: 'now', label: 'Win now' }, { k: 'later', label: 'Rebuild' }],
        PlayersUI.window, v => { PlayersUI.window = v; PlayersUI.limit = plStep(); render(); })) : null,
      filtered ? h('span.tiny.muted', 'Picks are hidden while a market filter is on. They have no signal.') : null));
  const none = !total && q ? h('div.empty', 'No priced QB, RB, WR or TE matches "' + PlayersUI.q + '". Kickers and defences are in the waiver list below.') : null;

  const more = shownPlayers < total
    ? h('div.row', { style: { justifyContent: 'center', gap: '10px', marginTop: '6px' } },
      h('button.btn', { onclick: () => { PlayersUI.limit += plStep(); render(); } }, 'Show ' + Math.min(plStep(), total - shownPlayers) + ' more'),
      total - shownPlayers > plStep() ? h('button.btn', { onclick: () => { PlayersUI.limit = total; render(); } }, 'Show all ' + total) : null)
    : null;

  const top = Object.values(S.index).filter(p => RANK_POS.includes(p.pos) && (p.dv || 0) > 1500).sort((a, b) => (b.trend30 || 0) - (a.trend30 || 0));
  const wall = (l, title, up) => el('div.p-mw' + (up ? '.p-rise' : '.p-fall'), el('h2', el('i', { 'aria-hidden': 'true' }, up ? '▲' : '▼'), title), el('div', l.map(p => el('button', { type: 'button', title: `${p.name}, ${p.pos}, ${p.team || 'no team'}`, onclick: () => openMan(p) }, cutout(p), el('span', el('b', lastName(p.name)), diffB(p.trend30, 0), el('small', 'now ' + kfmt(Math.round(p.dv))))))));
  const up = top.filter(p => p.trend30 > 0).slice(0, 5), down = top.filter(p => p.trend30 < 0).slice(-5).reverse(), movers = up.length > 2 && down.length > 2 ? el('section.p-movers', wall(up, 'Rising this month', true), wall(down, 'Falling this month')) : null;
  wrap.appendChild(el('section', el('h2', isDynasty() ? 'Dynasty rankings' : 'Season rankings', el('small', shownPlayers + ' of ' + total + (showPicks && !key ? ', with this league\'s draft picks where their value puts them' : ''))),
    controls, none || h('div', { style: { marginTop: '20px' } }, manTable(list, { rank: order, owner: true, mx: Math.max(1, ...priced.slice(0, 1).map(p => p.dv || 0)), tag: marketTags, sort: { key: key ? PlayersUI.sort : 'dv', set: v => { PlayersUI.sort = v; render(); } } })), more));
  const finish = () => { const out = h('div.pro'); if (movers && !(fold && PlayersUI.sec !== 'rank')) out.append(movers); wrap.classList.add('p-pad'); out.append(wrap); return out; };

  if (!fold) {
    if (isDynasty()) wrap.appendChild(timelineCard(ownerOf));
    wrap.appendChild(waiverCard(ownerOf, me));
    return finish();
  }
  // a phone shows one list at a time: stacked, the three of them ran to a dozen screens
  const secs = [{ k: 'rank', label: 'Rankings' }, { k: 'wire', label: 'Waivers' }].concat(isDynasty() ? [{ k: 'time', label: 'Now / later' }] : []);
  if (!secs.some(x => x.k === PlayersUI.sec)) PlayersUI.sec = 'rank';
  if (PlayersUI.sec === 'wire') wrap.replaceChildren(waiverCard(ownerOf, me));
  else if (PlayersUI.sec === 'time') wrap.replaceChildren(timelineCard(ownerOf));
  wrap.prepend(segmented(secs, PlayersUI.sec, k => { PlayersUI.sec = k; render(); }));
  return finish();
}

/** Who the market pays for this season, and who it pays for the long run. */
function timelineCard(ownerOf) {
  const tls = timelineMap();
  const rows = Object.keys(tls).map(id => ({ p: S.index[id], t: tls[id], o: ownerOf[id] || null })).filter(x => x.p);
  const scope = rows.filter(x => PlayersUI.owner === 'mine' ? x.o && x.o.rosterId === S.myRosterId
    : PlayersUI.owner === 'rostered' ? x.o : PlayersUI.owner === 'fa' ? !x.o : true);
  const rank = (a, b) => (b.t.strength - a.t.strength) || ((b.p.dvDyn || 0) - (a.p.dvDyn || 0));
  const now = scope.filter(x => x.t.kind === 'now').sort(rank).slice(0, 8);
  const later = scope.filter(x => x.t.kind === 'later').sort(rank).slice(0, 8);
  const rowEl = (x) => {
    const mineP = x.o && x.o.rosterId === S.myRosterId;
    return h('div.sigrow',
      isSimple() ? playerFace(x.p) : posPill(x.p.pos),
      h('div.sigmain',
        h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, pname(x.p, { face: false, style: { fontWeight: '640' } }), pipsOf(x.t.strength)),
        h('div.tiny.muted', `${x.p.pos}${x.p.posRank || ''} · ${x.p.team || 'FA'}${x.p.age ? ' · ' + fmt(x.p.age, 0) + ' yrs' : ''} · ${x.o ? (mineP ? 'yours' : x.o.name) : 'free agent'}`),
        h('div.tiny.sec.sigwhy', h('span', { class: x.t.kind === 'now' ? 'tlnow' : 'tllater' }, `Redraft #${x.t.redRank}`), ' · ', h('span', { class: x.t.kind === 'now' ? 'tllater' : 'tlnow' }, `Dynasty #${x.t.dynRank}`))),
      x.o ? h('button.btn.sm', { onclick: () => shopInFinder(x.p.id) }, mineP ? 'Offers' : 'Trade for') : null);
  };
  const col = (title, note, list) => h('div.sigcol',
    h('div.sigh', h('b', title), h('span.tiny.muted', note)),
    list.length ? h('div.sigrows', list.map(rowEl)) : h('div.tiny.muted.signone', 'Nobody in this view.'));
  return card('Win now vs rebuild', 'players the market prices differently for this season than for the long run',
    h('div', { style: { display: 'grid', gap: '14px' } },
      (now.length || later.length) ? h('div.sigcols',
        col('Win-now assets', 'worth more in redraft than dynasty: buy if you\'re contending, sell if you\'re rebuilding', now),
        col('Rebuild assets', 'worth more in dynasty than redraft: buy if you\'re rebuilding, sell if you\'re contending', later))
        : h('div.empty', { style: { padding: '18px' } }, S.redraftPricesMissing
          ? 'The value feed carried no redraft prices, so there is nothing to compare dynasty against.'
          : 'No player\'s redraft and dynasty prices disagree enough to call.'),
      h('div.tiny.muted', 'A player has to rank at least 40% and six places better in one price than the other. Follows the Rostered filter above.')));
}
/* a strength meter: one to three dots */
function pipsOf(s) {
  const n = s >= 0.66 ? 3 : s >= 0.45 ? 2 : 1;
  return h('span.pips', { title: 'signal strength: ' + (n === 3 ? 'strong' : n === 2 ? 'moderate' : 'mild') }, [1, 2, 3].map(i => h('i' + (i <= n ? '.on' : ''))));
}

/** The best of what nobody in the league has rostered. Ranked on market value by
 *  default, because that is what "most valuable" means — but the column worth
 *  sorting on for a waiver claim is the last one: how much a player would add
 *  to your own best lineup this week, which is zero for anyone who would sit. */
function waiverCard(ownerOf, me) {
  const fa = freeAgents().filter(p => (p.dv || 0) > 0 || (p.ppg || 0) > 0);
  const present = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].filter(pos => fa.some(p => p.pos === pos));
  const on = PlayersUI.faPos.length ? PlayersUI.faPos : present;
  const pool = fa.filter(p => on.includes(p.pos))
    .sort((a, b) => ((b.dv || 0) - (a.dv || 0)) || ((b.ppg || 0) - (a.ppg || 0)));
  const shown = pool.slice(0, PlayersUI.faLimit);
  // what each would add to your own optimal lineup, only for the rows on screen
  const adds = {};
  if (me) shown.forEach(p => { adds[p.id] = marginalAdd(me.players, me.taxi, me.ir, p, 'ppg'); });

  const chips = h('div.chipwrap', [
    h('button.chip' + (!PlayersUI.faPos.length ? '.on' : ''), { onclick: () => { PlayersUI.faPos = []; PlayersUI.faLimit = faStep(); render(); } }, 'All')
  ].concat(present.map(pos => h('button.chip' + (PlayersUI.faPos.includes(pos) ? '.on' : ''), {
    onclick: () => {
      PlayersUI.faPos = PlayersUI.faPos.includes(pos) ? PlayersUI.faPos.filter(x => x !== pos) : PlayersUI.faPos.concat([pos]);
      PlayersUI.faLimit = faStep(); render();
    }
  }, pos))));

  if (!pool.length) return card('On the waiver wire', null, h('div', { style: { display: 'grid', gap: '10px' } }, chips,
    h('div.empty', 'Nobody the market prices is unrostered in this league at ' + (PlayersUI.faPos.join(', ') || 'any position') + '.')));

  // the most helpful pickup need not be among the most valuable: a kicker or a one-week starter can be
  const helpers = me ? pool.slice().sort((a, b) => (b.ppg || 0) - (a.ppg || 0)).slice(0, 40) : [];
  helpers.forEach(p => { if (adds[p.id] === undefined) adds[p.id] = marginalAdd(me.players, me.taxi, me.ir, p, 'ppg'); });
  const best = me ? helpers.concat(shown).sort((a, b) => (adds[b.id] || 0) - (adds[a.id] || 0))[0] : null;
  const fb = faabState(me);
  const bids = {};
  if (fb && fb.mine) shown.concat(best || []).forEach(p => bids[p.id] = faabBid(p, adds[p.id] || 0, fb));
  const tbl = table([
    {
      k: 'name', h: 'Player', sort: r => r.name, f: r => isNarrow()
        ? h('div', { style: { minWidth: 0 } },
          h('div.row', { style: { gap: '6px', minWidth: 0, flexWrap: 'nowrap' } }, pname(r, { style: { fontWeight: 580 } }), injuryTag(r.injury, r)),
          h('div.tiny.muted', { style: { marginTop: '1px' } }, r.pos + (r.team ? ' · ' + r.team : '') + ' · ' + fmt(r.ppg || 0, 1) + '/wk'))
        : h('div.row', { style: { gap: '7px', minWidth: 0, flexWrap: 'nowrap' } }, pname(r, { style: { fontWeight: 580 } }), injuryTag(r.injury, r))
    },
    { k: 'pos', h: 'Pos', prio: isNarrow() ? 2 : 0, sort: r => r.pos, f: r => posPill(r.pos) },
    { k: 'team', prio: 2, h: 'NFL', sort: r => r.team || '', f: r => isSimple() && r.team ? h('span.row', { style: { gap: '5px' } }, teamLogo(r.team), h('span.tiny', r.team)) : h('span.tiny', r.team || '—') },
    { k: 'age', prio: 2, h: 'Age', num: true, sort: r => r.age || 0, f: r => r.age ? fmt(r.age, 1) : '—' },
    { k: 'dv', h: 'Value', num: true, sort: r => r.dv || 0, f: r => h('b.mono', kfmt(Math.round(r.dv || 0))) },
    { k: 'ppg', h: 'Proj/wk', num: true, prio: isNarrow() ? 2 : 0, sort: r => r.ppg || 0, f: r => h('span.mono', fmt(r.ppg || 0, 1)) },
    {
      k: 'add', h: me ? (isNarrow() ? 'Adds' : 'Adds to you') : 'Adds', num: true, sort: r => adds[r.id] || 0,
      tip: 'Points per week this player would add to your own best starting lineup, right now. Zero means a seat on your bench.',
      f: r => (adds[r.id] || 0) > 0.05 ? h('b.mono.up', '+' + fmt(adds[r.id], 1)) : h('span.tiny.muted', 'bench')
    },
    fb && fb.mine ? {
      k: 'bid', h: isNarrow() ? 'Bid' : 'Suggested bid', num: true, sort: r => bids[r.id] ? bids[r.id].mid : 0,
      tip: 'A rule of thumb, not a market read: what this player adds to your lineup over the weeks left, plus (in dynasty) long-term worth, as a share of the budget you have left. Raise it for a player other teams clearly need.',
      f: r => { const b = bids[r.id]; return b && b.mid > 0 ? h('span.mono', { title: b.why }, '$' + b.lo + (b.hi > b.lo ? '–' + b.hi : '')) : h('span.tiny.muted', '$0'); }
    } : null,
    { k: 'trend', prio: 2, h: '30d', num: true, sort: r => r.trend30 || 0, f: r => r.trend30 ? deltaTag(r.trend30, 0) : h('span.flat.tiny', '–') }
  ], shown, { sortKey: 'dv', sortDir: -1 });

  const wire = card('On the waiver wire',
    pool.length + ' available, most valuable first · ' + (S.projInfo && S.projInfo.full ? 'projections are Sleeper\'s, scored for this league, as for rostered players' : 'projections are estimated from market rank'),
    h('div', { style: { display: 'grid', gap: '12px' } },
      chips,
      fb ? faabLine(fb) : null,
      best && (adds[best.id] || 0) > 0.05
        ? h('div.wirebest',
          isSimple() ? playerFace(best, { lg: true }) : posPill(best.pos),
          h('div', { style: { minWidth: 0 } },
            h('div.tiny.muted', 'The one that helps you most'),
            h('div', h('b', pname(best, { face: false })), h('span.tiny.muted', ' · ' + best.pos + (best.team ? ' · ' + best.team : ''))),
            h('div.tiny.sec', '+' + fmt(adds[best.id], 1) + ' pts/wk to your best lineup, worth ' + kfmt(Math.round(best.dv || 0))
              + (bids[best.id] && bids[best.id].mid > 0 ? ' · suggested bid $' + bids[best.id].lo + (bids[best.id].hi > bids[best.id].lo ? '–' + bids[best.id].hi : '') : ''))))
        : null,
      tbl,
      pool.length > shown.length
        ? h('div.row', { style: { justifyContent: 'center' } },
          h('button.btn', { onclick: () => { PlayersUI.faLimit += faStep(); render(); } }, 'Show ' + Math.min(faStep(), pool.length - shown.length) + ' more'))
        : null));
  wire.id = 'wire';
  return wire;
}

/* ---------- free-agent budget (FAAB) ----------
   Sleeper says a league bids for waivers when `waiver_type` is 2, with `waiver_budget` per team for
   the season and each roster's `waiver_budget_used`. */
function faabState(me) {
  const st = S.league && S.league.settings || {};
  if (st.waiver_type !== 2) return null;
  const budget = st.waiver_budget || 100;
  const left = S.teams.map(t => ({ t, left: Math.max(0, budget - (t.waiver || 0)) })).sort((a, b) => b.left - a.left);
  const mine = me ? left.find(x => x.t.rosterId === me.rosterId) : null;
  const weeksLeft = S.phase === 'offseason' ? 0 : Math.max(0, (S.horizon || S.regEnd) - (S.lastPlayed || 0));
  return { budget, left, mine, weeksLeft, total: Math.max(1, (S.horizon || S.regEnd)) };
}
/** A bid as a share of what you have left: the points he adds over the weeks still to play, and in dynasty his long-term price. */
function faabBid(p, addPerWeek, fb) {
  const have = fb.mine ? fb.mine.left : 0;
  if (!have) return { lo: 0, hi: 0, mid: 0, why: 'no budget left' };
  const seasonPts = addPerWeek * fb.weeksLeft;
  const nowShare = clamp(seasonPts / 60, 0, 1) * 0.35;            // about 60 points over the rest of the season is a big pickup
  const futShare = isDynasty() ? clamp((p.dv || 0) / 3000, 0, 1) * 0.25 : 0;
  const share = Math.min(0.6, nowShare + futShare);
  const mid = Math.round(have * share);
  return {
    mid, lo: Math.max(mid > 0 ? 1 : 0, Math.round(mid * 0.7)), hi: Math.min(have, Math.round(mid * 1.3)),
    why: (seasonPts > 0 ? '+' + fmt(seasonPts, 0) + ' pts over ' + fb.weeksLeft + ' weeks' : 'would sit on your bench') + (isDynasty() ? ' · worth ' + kfmt(Math.round(p.dv || 0)) + ' long term' : '')
  };
}
function faabLine(fb) {
  const rich = fb.left[0];
  return h('div.tiny.sec', { style: { lineHeight: 1.5 } },
    fb.mine ? [h('b', 'Your budget: $' + fb.mine.left), ' of $' + fb.budget + ' left'] : 'Budget: $' + fb.budget + ' a team',
    rich ? [' · most left: ', h('b', rich.t.name), ' $' + rich.left] : null,
    ' · league average $' + Math.round(sum(fb.left.map(x => x.left)) / Math.max(1, fb.left.length)),
    fb.weeksLeft ? ' · ' + fb.weeksLeft + ' week' + (fb.weeksLeft === 1 ? '' : 's') + ' left to use it' : '');
}
