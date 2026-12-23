"use strict";
/* ================= home: what to do, and what changed =================
   Two lists beside your game. The first turns the week into at most three things to act on: the lineup, the wire and
   one trade. The second says what is different since this browser last had the league open. */

/* ---------- the lineup ---------- */
/** What is set for `wk` against the best that can still be set. Players whose games have kicked off stay where they are.
 *  A star is not benched over a small gap (starHeld in lineup.js), as on Start / Sit.
 *  { set, best, gain, swaps: [{ in, out, slot }] }, or null when Sleeper has no lineup to compare with. */
function lineupAdvice(T, wk) {
  const slots = (S.cfg.rosterPositions || []).filter(x => !['BN', 'IR', 'TAXI'].includes(x));
  const roster = S.rosters.find(r => r.roster_id === T.rosterId) || {};
  const m = (S.matchups[wk] || []).find(x => x.roster_id === T.rosterId);
  const ids = m && Array.isArray(m.starters) && m.starters.length ? m.starters : roster.starters;
  if (!Array.isArray(ids) || ids.length !== slots.length) return null;
  const live = wk === S.liveWeek;
  const open = p => !live || ['upcoming', 'bye'].includes(livePlayerState(p, wk));
  const val = p => onBye(p, wk) ? 0 : pw(p, wk);
  const byId = {}; T.players.forEach(p => { byId[p.id] = p; });
  const now = slots.map((slot, i) => ({ slot, player: byId[String(ids[i])] || null }));
  const free = now.filter(x => !x.player || open(x.player));
  const started = new Set(now.filter(x => x.player).map(x => x.player.id));
  const pool = free.filter(x => x.player).map(x => x.player).concat(activePlayers(T).filter(p => !started.has(p.id) && open(p)));
  const best = optimalLineup(pool, starHeld(val, starRanks(wk)), free.map(x => x.slot));
  const total = (list) => sum(list.map(x => x.player ? val(x.player) : 0));
  const inBest = new Set(best.filter(x => x.player).map(x => x.player.id));
  const outs = free.filter(x => !x.player || !inBest.has(x.player.id)).map(x => x.player);
  const ins = best.filter(x => x.player && !started.has(x.player.id) && val(x.player) > 0.05).sort((a, b) => val(b.player) - val(a.player));
  // pair each arrival with whoever makes way, someone at his own position first
  const swaps = ins.map(x => {
    let i = outs.findIndex(o => o && o.pos === x.player.pos); if (i < 0) i = outs.findIndex(o => o === null); if (i < 0) i = 0;
    return { in: x.player, out: outs.splice(i, 1)[0] || null, slot: x.slot };
  });
  return { set: total(free), best: total(best), gain: total(best) - total(free), swaps, open: free.length };
}

/* ---------- the wire ---------- */
/** The free agent who helps most: one who fills a hole this week, otherwise the biggest lasting upgrade. */
function pickupAdvice(T, wk) {
  const hole = weekLineup(T, wk).find(x => x.fa);
  const cand = freeAgents().filter(p => p.team && (p.ppg || 0) > 0).slice(0, 60)
    .map(p => ({ p, add: marginalAdd(T.players, T.taxi, T.ir, p, 'ppg') })).sort((a, b) => b.add - a.add)[0];
  const lasting = cand && cand.add > 0.3 ? cand : null;
  if (!hole && !lasting) return null;
  const p = hole ? hole.player : lasting.p, add = hole ? marginalAdd(T.players, T.taxi, T.ir, p, 'ppg') : lasting.add;
  const fb = faabState(T), bid = fb && fb.mine ? faabBid(p, add, fb) : null;
  return { p, add, hole: hole || null, bid: bid && bid.mid > 0 ? bid : null };
}

/* ---------- one trade ---------- */
/** The Trade Finder's first idea, worked out once in the background after Home is drawn. */
function tradeIdea(T) {
  const key = S.leagueId + '|' + T.rosterId + '|' + HYP.ver + '|' + (isDynasty() ? 'd' : 'r');
  if (S._idea && S._idea.key === key) return S._idea;
  const slot = S._idea = { key, state: 'busy', r: null };
  setTimeout(() => {
    if (S._idea !== slot || !S.league) return;
    // a rebuild may be right to sell its best player, but that is not something to put on a list for this week
    try { slot.r = findTrades(T, isDynasty() ? windowToMode(T.window) : 'any', 0.14, {}).list.find(r => r.myAfter.now - r.myBase.now > -2) || null; } catch (e) { console.error(e); }
    slot.state = 'done';
    if (S.view === 'home') renderQuietly();
  }, 60);
  return slot;
}
/** Redraw unless someone is in the middle of typing or choosing. */
function renderQuietly() {
  const a = document.activeElement;
  if (settingsOpen || shareOpen || !!MAN.open || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return false;
  render(); return true;
}

/** One line of advice: the faces it is about, what to do, why, and what it is worth. The whole line opens the page for it. */
function todoRow(faces, title, sub, gain, onclick) {
  const kids = [faces.length ? el('span.p-fs', faces) : el('span.todo-ic', ico('check')), el('span.p-who', el('b', title), sub ? el('small', sub) : null), gain ? el('b.p-gain', gain) : null];
  return onclick ? el('button.p-mv', { type: 'button', onclick }, kids) : el('div.p-mv', kids);
}
function todoCard(me) {
  if (!me || !['regular', 'playoffs'].includes(S.phase)) return null;
  const wk = nextWeek(), rows = [], val = p => onBye(p, wk) ? 0 : pw(p, wk);
  // a hypothetical roster is not the one Sleeper has a lineup for
  starsLoad(wk);
  const lu = HYP.on ? null : lineupAdvice(me, wk), toLineup = () => { LineupUI.team = me.rosterId; LineupUI.week = wk; goView('lineup'); };
  if (lu && lu.gain >= 0.3 && lu.swaps.length) lu.swaps.slice(0, 3).forEach(s => rows.push(todoRow([s.out ? face(s.out, '.p-off') : null, face(s.in)].filter(Boolean), 'Start ' + shortName(s.in.name),
    s.out ? lastName(s.out.name) + (onBye(s.out, wk) ? ' is on bye' : val(s.out) < .5 && s.out.injury ? (/^[A-Z]+$/.test(s.out.injury) ? ' is on ' + s.out.injury : ' is ' + String(s.out.injury).toLowerCase()) : ' is expected to score ' + fmt(val(s.out), 1)) : `Your ${SLOT_LABEL[s.slot] || s.slot} spot is empty`, '+' + fmt(val(s.in) - (s.out ? val(s.out) : 0), 1), toLineup)));
  else if (lu) rows.push(todoRow([], lu.open ? 'Your lineup is set' : 'Your lineup is locked in', lu.open ? 'No swap would add points' : 'Every starter has kicked off', null, lu.open ? toLineup : null));
  const pu = pickupAdvice(me, wk);
  if (pu) rows.push(todoRow([face(pu.p)], 'Add ' + shortName(pu.p.name), (pu.hole ? 'Fills in for ' + pickupReason(pu.hole.replaced, wk) + ', about ' + fmt(pu.hole.faProj, 1) + ' points' : 'Best free agent for you') + (pu.bid ? ', bid $' + pu.bid.lo + (pu.bid.hi > pu.bid.lo ? '–' + pu.bid.hi : '') : ''),
    '+' + fmt(pu.hole ? pu.hole.faProj : pu.add, 1), () => { PlayersUI.sec = 'wire'; goView('players'); const w = $('#wire'); if (w && !isNarrow()) w.scrollIntoView({ block: 'start' }); }));
  const deadline = +(S.league.settings || {}).trade_deadline || 0;
  if (!deadline || deadline >= wk) {
    const idea = tradeIdea(me), r = idea.r;
    if (idea.state === 'busy') rows.push(el('div.p-mv.p-mut', 'Looking for a trade...'));
    else if (r) {
      const names = a => a.map(x => x.kind === 'pick' ? x.name : lastName(x.name)).join(' and '), up = r.myAfter.now - r.myBase.now, faces = r.get.filter(a => a.kind === 'player').slice(0, 2).map(a => face(a.ref));
      rows.push(todoRow(faces.length ? faces : [face({ pos: 'PICK', round: r.get[0].ref.round })], 'Trade for ' + names(r.get), 'Costs ' + names(r.give) + (up < .05 && isDynasty() && r.myAfter.future > r.myBase.future ? ', for later years' : ''), Math.abs(up) >= .05 ? sgn(up, 1) : null, () => {
        TradeUI.a = me.rosterId; TradeUI.b = r.partner.rosterId; TradeUI.aOut = r.give.slice(); TradeUI.bOut = r.get.slice(); TradeUI.result = null; TradeUI.sig = null;
        goView('trade'); tradeRunAsync();
      }));
    }
  }
  return el('section.todos', el('h2', 'Your moves', el('small', HYP.on ? 'with your what-if changes' : 'points a week')), rows);
}

/* ---------- since your last visit ---------- */
const VISIT_GAP = 4 * 3600 * 1000;          // reopening the page within this long is the same visit
function visitKey() { return 'visit:' + S.leagueId; }
/** What is worth remembering about today: your players, their prices and their injury tags. */
function visitNow(me) {
  const p = {}; me.players.forEach(x => { p[x.id] = [Math.round(x.dv || 0), x.injury && x.injury !== 'NA' ? x.injury : 0]; });
  return { t: Date.now(), team: me.rosterId, cur: isDynasty() ? (usingBlend() ? 'dp' : 'fc') : 'rd', p };
}
/** Called once a league has loaded. Keeps two copies: how things stood when the last visit ended, and how they stand now. */
function noteVisit() {
  const me = S.teamById[S.myRosterId]; S.since = null; if (!me) return;
  const now = visitNow(me), rec = LS.get(visitKey(), null);
  let base = null;
  if (rec && rec.last && rec.last.team === me.rosterId) base = now.t - rec.last.t > VISIT_GAP ? rec.last : rec.base || null;
  if (base && base.team !== me.rosterId) base = null;
  LS.set(visitKey(), { base, last: now });
  S.since = base;
}
/** The differences between then and now, or null when there is nothing to say. */
function sinceChanges(base, me) {
  const same = base.cur === (isDynasty() ? (usingBlend() ? 'dp' : 'fc') : 'rd');
  const moves = [], injuries = []; let was = 0, is = 0;
  me.players.forEach(p => {
    const b = base.p[p.id]; if (!b) return;
    const v = Math.round(p.dv || 0); was += b[0]; is += v;
    if (same && Math.abs(v - b[0]) >= Math.max(75, b[0] * 0.03)) moves.push({ p, d: v - b[0] });
    const inj = p.injury && p.injury !== 'NA' ? p.injury : 0;
    if (inj !== b[1]) injuries.push({ p, now: inj, was: b[1] });
  });
  moves.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const trades = parseTrades().filter(t => t.when && t.when.getTime() > base.t);
  if (!moves.length && !injuries.length && !trades.length) return null;
  return { moves, injuries, trades, total: same ? is - was : null };
}
function sinceCard(me) {
  if (!me || !S.since || HYP.on) return null;
  const c = sinceChanges(S.since, me); if (!c) return null;
  const days = Math.round((Date.now() - S.since.t) / 864e5);
  const box = (title, kids) => kids.length ? el('div.since-c', el('h3', title), kids) : null, line = (p, right) => el('div.p-dc', plink(p, face(p), who(p, p.pos + (p.team ? ', ' + p.team : ''))), right);
  return el('section.since', el('h2', 'Since your last visit', el('small', days < 1 ? 'earlier today' : days === 1 ? 'yesterday' : days + ' days ago')),
    box('Value' + (c.total ? ', ' + sgn(c.total, 0) + ' in all' : ''), c.moves.slice(0, 5).map(x => line(x.p, diffB(x.d, 0)))),
    box('Injuries', c.injuries.slice(0, 5).map(x => line(x.p, el('span', { class: x.now ? 'p-dn' : 'p-up' }, x.now ? (x.was ? x.was + ' → ' : '') + x.now : 'Healthy again')))),
    box('Trades in the league', c.trades.slice(0, 3).map(t => el('p.since-t', t.sides.map((s, i) => [i ? '. ' : null, el('b', s.team ? s.team.name : '?'), ' got ' + (s.got.map(a => a.name).join(', ') || 'nothing')])))
      .concat(c.trades.length ? [el('button.btn.sm', { type: 'button', onclick: () => goView('trades') }, c.trades.length > 3 ? 'See all ' + c.trades.length : 'See the grades')] : [])),
    el('button.btn.sm', { type: 'button', onclick: () => { LS.set(visitKey(), { base: null, last: visitNow(me) }); S.since = null; render(); } }, 'Got it'));
}
