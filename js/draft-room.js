"use strict";
/* ================= draft room =================
   A rookie draft that has not finished yet: who is on the clock, the best players still on
   the board, where your picks fall, and what each pick would be if everyone simply took
   the best value left. While Sleeper says the draft is live the page checks for new picks
   every 15 seconds, for as long as you stay on it. */
const DraftRoom = { timer: null, draftId: null, lastPick: 0, fresh: null };

/** Every pick of a draft in order: round, slot, the roster it started with and the one that holds it now. */
function draftPickOrder(d) {
  const st = d.settings || {};
  const teams = st.teams || S.teams.length, rounds = st.rounds || draftRounds();
  // whose slot is whose: Sleeper's own map, else its user order, else the order worked out from results
  let slotRoster = {};
  if (d.slot_to_roster_id && Object.keys(d.slot_to_roster_id).length) {
    Object.keys(d.slot_to_roster_id).forEach(s => { const r = d.slot_to_roster_id[s]; if (r !== null && r !== undefined) slotRoster[+s] = +r; });
  } else if (d.draft_order && Object.keys(d.draft_order).length) {
    const rosterOfUser = {}; S.teams.forEach(t => rosterOfUser[t.ownerId] = t.rosterId);
    Object.keys(d.draft_order).forEach(u => { if (rosterOfUser[u] !== undefined) slotRoster[+d.draft_order[u]] = rosterOfUser[u]; });
  } else if (S.draftNext && String(S.draftNext.season) === String(d.season)) {
    S.draftNext.order.forEach((rid, i) => slotRoster[i + 1] = rid);
  }
  const known = Object.keys(slotRoster).length >= Math.min(teams, S.teams.length);
  const traded = {};
  (S.tradedPicks || []).forEach(tp => { if (String(tp.season) === String(d.season)) traded[tp.round + '|' + tp.roster_id] = tp.owner_id; });
  const snake = d.type !== 'linear' && d.type !== 'auction';
  const rr = st.reversal_round || 0;   // a third-round reversal flips the direction from that round on
  const out = [];
  let no = 0;
  for (let r = 1; r <= rounds; r++) {
    let rev = snake && r % 2 === 0;
    if (snake && rr && r >= rr) rev = !rev;
    for (let i = 1; i <= teams; i++) {
      const slot = rev ? teams + 1 - i : i;
      const orig = slotRoster[slot] !== undefined ? slotRoster[slot] : null;
      const holder = orig === null ? null : (traded[r + '|' + orig] !== undefined ? traded[r + '|' + orig] : orig);
      out.push({ no: ++no, round: r, slot, orig, holder });
    }
  }
  return { picks: out, known, teams, rounds };
}

/** The players a rookie draft chooses from: this year's rookies nobody has rostered or picked, best value first. */
function rookiePool(pickedIds) {
  const rostered = new Set(); S.teams.forEach(t => t.players.forEach(p => rostered.add(p.id)));
  const pool = [];
  for (const id in S.players) {
    const m = S.players[id];
    if (m.y !== 0 || !POS4.includes(m.p) || rostered.has(id) || pickedIds.has(id)) continue;
    const p = ensurePlayer(id);
    pool.push(p);
  }
  // priced first by value; the market does not price everyone, so the rest follow Sleeper's own search rank
  pool.sort((a, b) => ((b.dv || 0) - (a.dv || 0)) || ((S.players[a.id].r || 9999) - (S.players[b.id].r || 9999)));
  return pool;
}

function stopDraftPolling() { if (DraftRoom.timer) { clearInterval(DraftRoom.timer); DraftRoom.timer = null; DraftRoom.draftId = null; } }
function startDraftPolling(id) {
  if (DraftRoom.timer && DraftRoom.draftId === id) return;
  stopDraftPolling();
  DraftRoom.draftId = id;
  DraftRoom.timer = setInterval(async () => {
    if (S.view !== 'draft' || document.hidden) { if (S.view !== 'draft') stopDraftPolling(); return; }
    try {
      const [meta, picks] = await Promise.all([sl('/draft/' + id), sl('/draft/' + id + '/picks')]);
      const before = (S.draftPicks[id] || []).length;
      if (meta) S.draftMeta[id] = meta;
      if (picks) S.draftPicks[id] = picks;
      const changed = (picks || []).length !== before || (meta && meta.status !== 'drafting');
      if (changed) { DraftRoom.fresh = Date.now(); const ae = document.activeElement; if (!(ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName))) render(); }
      if (meta && meta.status === 'complete') stopDraftPolling();
    } catch (e) { /* a missed check is retried on the next tick */ }
  }, 15000);
}

/** The cards shown above the board for a draft that is still to come or under way. */
function draftRoom(d, made) {
  const cards = [];
  const live = d.status === 'drafting', paused = d.status === 'paused';
  if (live) startDraftPolling(d.draft_id); else stopDraftPolling();
  const order = draftPickOrder(d);
  const pickedIds = new Set(made.map(p => String(p.player_id)));
  const pool = rookiePool(pickedIds);
  const madeNo = new Set(made.map(p => p.pick_no));
  const left = order.picks.filter(p => !madeNo.has(p.no));
  const next = left[0] || null;
  const team = (rid) => rid !== null && rid !== undefined ? S.teamById[rid] : null;
  const mine = (pk) => pk.holder === S.myRosterId;

  /* "If everyone takes the best value left": a plain walk down the remaining picks. A team leans toward a position it is
     short at when two players are close in value, because that is what real drafts do. */
  const holes = {}; S.teams.forEach(t => { try { holes[t.rosterId] = new Set(scoutTeam(t).holes.map(x => x.pos)); } catch (e) { holes[t.rosterId] = new Set(); } });
  const avail = pool.slice(0, 80), taken = new Set(), mock = {};
  left.forEach(pk => {
    const need = holes[pk.holder] || new Set();
    let best = null, bestScore = -1;
    for (const p of avail) {
      if (taken.has(p.id)) continue;
      const sc = (p.dv || 0) * (need.has(p.pos) ? 1.12 : 1);
      if (sc > bestScore) { bestScore = sc; best = p; }
      if (bestScore > 0 && (p.dv || 0) * 1.12 < bestScore) break;   // the pool is sorted, nothing further down can win
    }
    if (best) { taken.add(best.id); mock[pk.no] = best; }
  });

  // ---- the headline ----
  const myLeft = left.filter(mine);
  const status = live ? 'Live' : paused ? 'Paused' : 'Not started';
  const head = h('div', { style: { display: 'grid', gap: '10px' } },
    h('div.row', { style: { gap: '10px', alignItems: 'center' } },
      h('span.tag', { style: live ? { color: 'var(--good-text)', borderColor: 'var(--good-text)' } : null }, status),
      next && order.known ? h('span', h('b', live || paused ? 'On the clock: ' : 'First pick: '), pkLabel(next), ' · ', team(next.holder) ? team(next.holder).name : '?',
        mine(next) ? h('b', { style: { color: 'var(--brand)' } }, ' (you)') : null) : null,
      live ? h('span.tiny.muted', 'checks for new picks every 15 seconds' + (DraftRoom.fresh ? ' · last change ' + new Date(DraftRoom.fresh).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '')) : null),
    !order.known ? h('div.tiny.sec', 'Sleeper has not set the draft order yet, so picks are listed by round only. The order fills in once the commissioner sets it.') : null,
    myLeft.length ? h('div.tiny.sec', 'Your picks left: ', myLeft.map((pk, i) => [i ? ', ' : '', h('b', pkLabel(pk)),
      pk.orig !== pk.holder && team(pk.orig) ? ' (from ' + team(pk.orig).short + ')' : ''])) : h('div.tiny.sec', 'You have no picks left in this draft.'),
    myLeft.length && next && order.known ? (() => {
      const first = myLeft[0], away = first.no - next.no;
      const likely = pool.filter(p => {
        // who is still there at your next pick if everyone before it takes the best value left
        for (const pk of left) { if (pk.no >= first.no) break; if (mock[pk.no] && mock[pk.no].id === p.id) return false; }
        return true;
      }).slice(0, 5);
      return h('div', { style: { padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)', background: 'var(--surface-2)' } },
        h('div', h('b', away === 0 ? 'You are on the clock.' : 'Your next pick is ' + pkLabel(first) + ', ' + away + ' pick' + (away === 1 ? '' : 's') + ' away.')),
        h('div.tiny.sec', { style: { marginTop: '4px' } }, away === 0 ? 'Best value on the board: ' : 'If everyone before you takes the best value left, these should still be there: ',
          likely.map((p, i) => [i ? ', ' : '', pname(p, { face: false, style: { fontWeight: 600 } }), ' ', h('span.muted', p.pos + ' · ' + kfmt(Math.round(p.dv || 0)))])));
    })() : null);
  cards.push(card((live ? 'Draft room' : 'Upcoming draft') + ': ' + d.season + ' rookie draft', live ? 'the board updates on its own while you are on this page' : 'the order, the picks and the rookie class as Sleeper has them today', head));

  // ---- the best players left ----
  if (!pool.length) {
    cards.push(card('Best available', null, h('div.empty', 'No unrostered rookies yet. Sleeper adds each year\'s rookie class after the NFL draft (late April), and the board fills in then.')));
  } else {
    const takenBy = {}; Object.keys(mock).forEach(no => takenBy[mock[no].id] = +no);
    const rows = pool.slice(0, 30);
    const cols = [
      { k: 'rk', h: '#', num: true, sort: r => rows.indexOf(r), f: r => h('span.mono.muted', rows.indexOf(r) + 1) },
      { k: 'name', h: 'Player', sort: r => r.name, f: r => h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, posPill(r.pos), pname(r), injuryTag(r.injury, r)) },
      { k: 'team', prio: 2, h: 'NFL', sort: r => r.team || '', f: r => h('span.tiny', r.team || '—') },
      { k: 'age', prio: 2, h: 'Age', num: true, sort: r => r.age || 0, f: r => r.age ? fmt(r.age, 1) : '—' },
      { k: 'dv', h: 'Value', num: true, sort: r => r.dv || 0, f: r => h('b.mono', r.dv ? kfmt(Math.round(r.dv)) : '—') },
      order.known ? { k: 'goes', h: 'Likely goes', num: true, sort: r => takenBy[r.id] || 999,
        f: r => { const no = takenBy[r.id]; if (!no) return h('span.tiny.muted', 'later'); const pk = order.picks[no - 1]; const t = team(pk.holder);
          return h('span.tiny', { style: mine(pk) ? { fontWeight: 700, color: 'var(--brand)' } : null }, pkLabel(pk) + (t ? ' · ' + (mine(pk) ? 'you' : t.short) : '')); } } : null
    ];
    cards.push(card('Best available', 'rookies nobody has drafted or rostered, by trade value · "likely goes" assumes each team takes the best value left, leaning to a position it is short at',
      table(cols, rows, { sortKey: 'dv', sortDir: -1 })));
  }

  // ---- every pick still to come ----
  if (order.known && left.length && pool.length) {
    const rows = left.slice(0, order.teams * 2);
    const cols = [
      { k: 'pk', h: 'Pick', sort: r => r.no, f: r => h('span.mono', pkLabel(r)) },
      { k: 'team', h: 'Team', sort: r => team(r.holder) ? team(r.holder).name : '', f: r => { const t = team(r.holder);
        return h('span', { style: mine(r) ? { fontWeight: 700, color: 'var(--brand)' } : null }, t ? t.name : '?', r.orig !== r.holder && team(r.orig) ? h('span.tiny.muted', ' via ' + team(r.orig).short) : null); } },
      { k: 'need', prio: 2, h: 'Short at', sort: r => [...(holes[r.holder] || [])].join(), f: r => h('span.tiny', [...(holes[r.holder] || [])].join(', ') || '—') },
      { k: 'mock', h: 'Best value left', sort: r => mock[r.no] ? mock[r.no].dv : 0, f: r => mock[r.no] ? h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, posPill(mock[r.no].pos), pname(mock[r.no])) : '—' }
    ];
    cards.push(card('The next ' + rows.length + ' picks', 'a value mock, not a prediction: who would go if each team took the best value left',
      table(cols, rows, { sortKey: 'pk', sortDir: 1, rowClass: r => mine(r) ? 'mineline' : '' })));
  }
  return cards;
}
function pkLabel(pk) { return pk.round + '.' + String(pk.slot).padStart(2, '0'); }
