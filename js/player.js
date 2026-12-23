"use strict";
/* ================= clickable player name ================= */
function openPlayer(id, back) {
  PlayerUI.id = String(id);
  PlayerUI.back = back || S.view;
  S.view = 'player';
  render(); window.scrollTo(0, 0);
}
/** A player's name as a link that opens the side panel, with the photo beside it unless `face: false` says the row has one. */
function pname(p, opts) {
  opts = opts || {};
  if (!p || p.pos === 'PICK' || !p.id) return h('span', (p && (p.name || p.label)) || '—');
  const open = e => { e.stopPropagation(); openMan(p); };
  const link = h('span.plink', { tabindex: 0, role: 'button', style: opts.style || null, onclick: open,
    onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } } }, p.name);
  if (opts.face === false) return opts.mirror ? h('span.pnf.mir', link) : link;
  // mirrored puts the photo on the outside, so two of these facing each other read as a pair
  return h('span.pnf' + (opts.mirror ? '.mir' : ''), playerFace(p, { sm: true }), link);
}

/* ================= one player, beside the page =================
   What most clicks on a name want: the season so far, what is next, the price, and a way to an offer. It opens over the
   page, so closing it leaves you where you were; the full page behind "Full profile" has the rest. */
const MAN = { open: null };
function shutMan() {
  const o = MAN.open; if (!o) return; MAN.open = null; o.dl.remove(); o.bk.remove(); document.removeEventListener('keydown', o.keys);
  if (o.was && o.was.isConnected) o.was.focus({ preventScroll: true });
}
/** The player `p`'s facts, for the panel and the top of the full page. */
function manFacts(p) {
  const wk = S.phase === 'offseason' ? 0 : nextWeek(), peers = Object.values(S.index).filter(x => x.pos === p.pos && x.ppg > 0).sort((a, b) => b.ppg - a.ppg), rank = peers.indexOf(p) + 1;
  const out = [[p.dv ? kfmt(Math.round(p.dv)) : '–', 'worth' + (p.rank ? ', ' + ord(p.rank) + ' overall' : ''), p.trend30 ? el('span', { title: 'Change in 30 days' }, diffB(p.trend30, 0), el('small', ' in 30 days')) : null],
    [fmt(p.ppg || 0, 1), 'points a week', rank ? ord(rank) + ' ' + p.pos : null]];
  if (wk && p.pos !== 'PICK') {
    const d = onBye(p, wk) ? null : ssDist(p, wk);
    out.push([!d ? 'Bye' : d.zero ? 'Out' : `${fmt(Math.max(0, d.m - d.sd * .84), 0)}–${fmt(d.m + d.sd * .84, 0)}`, 'likely in week ' + wk, null]);
  }
  const done = playerGameLog(p.id).filter(x => x.state === 'final' && x.pts !== null), exp = w => ((p.wk || {})[w] || {}).p;
  const rated = done.filter(x => exp(x.week) > 0);
  if (rated.length) out.push([`${rated.filter(x => x.pts >= exp(x.week)).length} of ${rated.length}`, 'weeks beat projection', null]);
  else if (isDynasty()) out.push([fmt(p.fppg || 0, 1), 'a week in 2-3 years', null]);
  return out;
}
function factGrid(cls, facts) { return el(cls, facts.map(([a, b, x]) => el('div', el('b', a), el('span', b), x ? el('i', x) : null))); }
/** Every week of the season as one bar: scores so far, projections after. */
function seasonBars(p) {
  const wk = S.phase === 'offseason' ? 99 : nextWeek(), logs = {}, hi = S.poEnd || S.regEnd, wks = []; for (let w = 1; w <= hi; w++) wks.push(w);
  playerGameLog(p.id).forEach(x => logs[x.week] = x);
  const val = w => logs[w] && logs[w].state === 'final' && logs[w].pts !== null && !onBye(p, w) ? logs[w].pts : null, pr = w => onBye(p, w) ? null : w >= wk ? pw(p, w) : ((p.wk || {})[w] || {}).p;
  const m = Math.max(15, ...wks.map(w => Math.max(val(w) || 0, pr(w) || 0)));
  return el('div.p-sn', wks.map(w => {
    const v = val(w), q = pr(w), g = (p.wk || {})[w];
    return el('div' + (w === wk ? '.p-now' : ''), { title: `Week ${w}` + (g && g.o ? `, ${g.h ? 'home to' : 'at'} ${g.o}` : '') + (v !== null ? `: scored ${fmt(v, 1)}` : '') + (q ? `, ${fmt(q, 1)} expected` : '') },
      el('span.p-sb', v !== null ? el('i' + (v >= (q || 0) ? '.p-hi' : ''), { style: { height: Math.max(0, v) / m * 100 + '%' } }) : q ? el('i.p-est', { style: { height: q / m * 100 + '%' } }) : null, v !== null && q ? el('u', { style: { bottom: q / m * 100 + '%' } }) : null),
      el('b', v !== null ? fmt(v, 0) : q ? fmt(q, 0) : ''), el('small', onBye(p, w) ? 'bye' : g && g.o ? g.o : String(w)));
  }));
}
function manLine(p) { return [p.pos, p.team || 'no team', p.age ? Math.floor(p.age) : null].filter(Boolean).join(', '); }
function openMan(p) {
  if (!p || p.pos === 'PICK') return;
  const was = MAN.open ? MAN.open.was : document.activeElement; shutMan();
  const T = ownerOfPlayer(p.id), mine = T && T.rosterId === S.myRosterId, me = S.teamById[S.myRosterId];
  const near = Object.values(S.index).filter(x => x !== p && x.pos === p.pos && x.dv && /^\d+$/.test(String(x.id))).sort((a, b) => Math.abs(a.dv - (p.dv || 0)) - Math.abs(b.dv - (p.dv || 0))).slice(0, 4).sort((a, b) => b.dv - a.dv);
  const offer = () => {
    const a = assetsOf(T).find(x => x.id === p.id), other = S.teamById[TradeUI.b] && TradeUI.b !== me.rosterId ? S.teamById[TradeUI.b] : S.teams.find(x => x !== me);
    TradeUI.a = me.rosterId; TradeUI.b = mine ? other.rosterId : T.rosterId; TradeUI.aOut = mine ? [a] : priceFor(p); TradeUI.bOut = mine ? [] : [a]; TradeUI.result = null; TradeUI.sig = null;
    shutMan(); goView('trade');
  };
  const dl = el('aside.p-man', { role: 'dialog', 'aria-modal': 'true', 'aria-label': p.name },
    el('div.p-m-h', { style: { '--c': clubDark(p) } }, cutout(p), el('div', el('small', p.pos === 'DEF' ? 'Defence' : p.name.split(' ')[0]), el('h1', p.pos === 'DEF' ? p.name : lastName(p.name)), el('p', manLine(p))), el('button.p-x', { type: 'button', 'aria-label': 'Close', onclick: shutMan }, '×')),
    factGrid('div.p-m-f', manFacts(p)),
    p.injury ? el('section.p-hurt', el('b', p.injury), ' ' + (injuryTitle(p) || '').replace(p.injury, '').replace(/^[ ,·]+/, '')) : null,
    el('section', el('h2', 'Season', el('small', S.lastWeek ? 'bars are scores, red lines were expected' : 'projected points')), seasonBars(p)),
    near.length > 1 ? el('section', el('h2', 'Priced like'), el('div.p-nr', near.map(x => el('button', { type: 'button', onclick: () => openMan(x) }, face(x), el('b', lastName(x.name)), el('small', kfmt(Math.round(x.dv))))))) : null,
    el('div.p-m-a', T ? el('span.p-tb', mark(T), el('span', mine ? 'On your team' : T.name)) : el('span', 'Free agent'),
      el('span.p-m-b', el('button.btn', { type: 'button', onclick: () => { shutMan(); openPlayer(p.id); } }, 'Full profile'),
        T && me ? el('button.btn.pri', { type: 'button', onclick: offer }, mine ? 'Offer in a trade' : 'Build an offer') : null)));
  const bk = el('div.p-bk', { onclick: shutMan });
  const keys = e => {
    if (e.key === 'Escape') { shutMan(); return; }
    if (e.key !== 'Tab') return;
    const f = $$('button', dl), a = f[0], z = f[f.length - 1], at = document.activeElement;     // the panel keeps the keyboard until it is closed
    if (e.shiftKey ? at === a : at === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
  };
  document.body.append(bk, dl); document.addEventListener('keydown', keys); MAN.open = { dl, bk, was, keys, id: p.id };
  $('.p-x', dl).focus({ preventScroll: true });
}
/** The closest-priced bundle of up to three of your pieces for a player, keeping your lineup as strong as it can. */
function priceFor(p) {
  const T = ownerOfPlayer(p.id), me = S.teamById[S.myRosterId], want = assetsOf(T).find(a => a.id === p.id), mine = assetsOf(me).filter(a => a.dv > 350).sort((a, b) => b.dv - a.dv).slice(0, 24), out = [];
  if (!want || !want.dv) return [];
  for (let i = 0; i < mine.length; i++) { out.push([mine[i]]); for (let j = i + 1; j < mine.length; j++) { out.push([mine[i], mine[j]]); for (let k = j + 1; k < mine.length; k++) out.push([mine[i], mine[j], mine[k]]); } }
  const near = out.map(l => ({ l, v: sum(l.map(a => a.dv)) })).filter(x => x.v > want.dv * .97 && x.v < want.dv * 1.12), step = Math.ceil(near.length / 40); let top = null;
  near.filter((x, i) => i % step === 0).forEach(x => { try { const r = tradeEval(me, T, x.l, [want], 0), g = r.aAfter.now - r.aBefore.now; if (!top || g > top.g) top = { l: x.l, g }; } catch (e) { } });
  return top ? top.l : [];
}

/* ================= 9. PLAYER PAGE ================= */
const PlayerUI = { id: null, back: 'roster', range: 90 };
/** Where he was drafted: "2023 · Rd 1 · #5", a rookie with no record yet, or undrafted. */
function draftLine(p) { return p.draft && p.draft.round ? `${p.draft.year}, round ${p.draft.round}, pick ${p.draft.pick}` : p.exp === 0 ? 'Rookie' : p.exp > 0 && p.pos !== 'DEF' ? 'Undrafted' : null; }
/** One piece of a deal in a list. */
function dealItem(a, o) { return assetCard(a, Object.assign({ compact: true }, o)); }

function viewPlayer() {
  const out = h('div.pro'), wrap = h('div.grid.p-pad');
  const p = S.index[PlayerUI.id];
  if (!p) return out.appendChild(h('div.p-pad', h('div.empty', 'That player is no longer listed.'))), out;
  const owner = ownerOfPlayer(p.id);
  const log = playerGameLog(p.id, { stats: true });
  // weeks he sat on no roster have no matchup score; fetch his raw stats for them and redraw when they arrive
  const blank = log.filter(g => !g.rostered && !g.fromStats && g.state === 'final').map(g => g.week).filter(w => !WSTATS.state[w]);
  if (blank.length && S.lastWeek) {
    const pid = p.id;
    Promise.all(blank.map(loadWeekStats)).then(() => { if (S.view === 'player' && PlayerUI.id === pid) render(); });
  }
  // a game still being played is real but not a result, so it stays out of the
  // season averages until it is over
  const played = log.filter(g => g.pts !== null && (g.rostered || g.fromStats) && g.state === 'final');
  const startedGames = played.filter(g => g.started);
  const posPeers = Object.values(S.index).filter(x => x.pos === p.pos && (x.dv || 0) > 0).sort((a, b) => b.dv - a.dv);
  const myIdx = posPeers.findIndex(x => x.id === p.id);
  const backLabel = (VIEWS.find(v => v.k === PlayerUI.back) || {}).label || 'Back';

  const role = !owner ? null : owner.taxi.has(p.id) ? 'taxi squad' : owner.ir.has(p.id) ? 'injured reserve' : owner.starterIds.has(p.id) ? 'starter' : 'bench', c = clubDark(p);
  const bio = [p.exp > 0 ? ord(p.exp + 1) + ' season' : null, p.college || null, draftLine(p)].filter(Boolean).join(' · ');
  out.appendChild(el('section.p-hero.p-one.p-player', { style: { '--t': c, '--ti': '#fff' } }, cutout(p),
    el('div.p-h-txt', el('button.p-back', { type: 'button', onclick: () => goView(PlayerUI.back || 'players') }, '← ' + backLabel),
      el('h1', p.name), el('p', manLine(p), p.injury ? el('b.p-hinj', p.injury) : null), el('small', bio)),
    el('div.p-h-act', owner ? el('button.p-tb', { type: 'button', onclick: () => toTeam(owner) }, mark(owner), el('span', owner.name + ', ' + role)) : el('b', 'Free agent'))));
  out.appendChild(factGrid('section.p-facts', manFacts(p).concat(isDynasty() ? [[fmt(p.fppg || 0, 1), 'a week in 2-3 years', null], [p.rv ? kfmt(Math.round(p.rv)) : '–', 'worth this season only', null]] : [[p.dvDyn ? kfmt(Math.round(p.dvDyn)) : '–', 'worth in dynasty', null]]).slice(0, 6)));
  out.appendChild(wrap);

  // ---- what the market is saying about him ----
  const sgp = signalMap()[p.id], tlp = timelineMap()[p.id];
  if (sgp || tlp) {
    const line = (tag, text) => h('div.row', { style: { gap: '10px', alignItems: 'flex-start', flexWrap: 'nowrap' } },
      h('span.sigtag.' + tag.k, { style: { marginTop: '2px' } }, tag.label), h('div.sec', { style: { fontSize: '13px', lineHeight: '1.45' } }, text));
    wrap.appendChild(card('Market read', 'where his price and his production disagree, and which way his value leans',
      h('div', { style: { display: 'grid', gap: '9px' } },
        sgp ? line({ k: sgp.kind, label: sgp.kind === 'buy' ? 'Buy low' : 'Sell high' },
          sgp.reasons.join('. ') + '.' + (sgp.games ? ` (${sgp.games} game${sgp.games > 1 ? 's' : ''} played)` : '')) : null,
        tlp ? line({ k: tlp.kind, label: TL_LABEL[tlp.kind] }, timelineWhy(tlp)) : null)));
  }

  const injCard = injuryCard(p);
  if (injCard) wrap.appendChild(injCard);

  // ---- weekly production ----
  const bars = [];
  log.forEach(g => {
    const vsProj = g.proj !== undefined && g.pts !== null ? ` · projected ${fmt(g.proj, 1)}` : '';
    bars.push({
      x: g.week, v: g.rostered || g.fromStats ? g.pts : null, kind: g.state === 'live' ? 'live' : 'actual',
      note: g.fromStats ? 'On no roster in this league, scored from his raw stats with this league\'s settings'
        : !g.rostered ? (WSTATS.state[g.week] === 'fail' ? 'Not rostered in this league, and his stats could not be loaded' + (WSTATS.err[g.week] ? ' (' + WSTATS.err[g.week] + ')' : '') : blank.includes(g.week) ? 'Not rostered in this league. Loading his stats...' : 'Not rostered in this league. No stats listed for him this week')
        : g.state === 'live' ? `In progress${g.quarter ? ' (' + g.quarter + ')' : ''}, ${fmt(g.pts || 0, 1)} so far${vsProj}`
          : (g.started ? 'Started' : 'On the bench') + (g.week === S.liveWeek ? ' · final' + vsProj : '')
    });
  });
  const logged = new Set(log.map(g => g.week));
  for (let w = S.lastWeek + 1; w <= S.regEnd; w++) {
    if (logged.has(w)) continue;
    if (p.wk) {
      const r = p.wk[w];
      // No line for a week is two different things. If his team is off, it is a
      // bye. If his team is playing, nobody expects him on the field — which is
      // nothing projected, not a bye, and the chart has to say so.
      if (r) {
        const a = availability(p, w);
        if (p.inj && a < 0.05) bars.push({ x: w, v: 0, kind: 'proj', mark: 'OUT', note: 'Projected ' + (r.h ? 'vs ' : 'at ') + (r.o || '—') + ' if healthy: ' + injuryWhy(p, w) });
        else bars.push({ x: w, v: Math.round(r.p * a * 10) / 10, kind: 'proj', note: 'Projected ' + (r.h ? 'vs ' : 'at ') + (r.o || '—') + (a < 0.995 ? ' · ' + Math.round(a * 100) + '% likely to play (' + injuryWhy(p, w) + ')' : '') });
      }
      else if (onBye(p, w)) bars.push({ x: w, v: null, kind: 'proj', bye: true, note: 'Bye week' });
      else bars.push({
        x: w, v: 0, kind: 'proj', mark: 'OUT',
        note: 'Nothing projected: not expected to play' + (p.injury ? ' (' + p.injury + ')' : '')
      });
    } else {
      const a = availability(p, w);
      bars.push({
        x: w, v: Math.round(pw(p, w) * 10) / 10, kind: 'proj', mark: p.inj && a < 0.05 ? 'OUT' : undefined,
        note: 'Projection, not a result' + (p.inj && a < 0.995 ? ' · ' + (a < 0.05 ? 'not expected to play' : Math.round(a * 100) + '% likely to play') + ' (' + injuryWhy(p, w) + ')' : '')
      });
    }
  }
  const logTable = table([
    { k: 'week', h: 'Week', num: true, f: r => r.x },
    {
      k: 'kind', h: 'Type', f: r => r.kind === 'proj' ? h('span.tag', 'projected')
        : r.kind === 'live' ? h('span.tag', { style: { borderColor: 'var(--s4)', color: 'var(--s4)' } }, 'in progress')
          : h('span.tag', { style: { borderColor: 'var(--s1)', color: 'var(--s1)' } }, 'actual')
    },
    { k: 'v', h: 'Points', num: true, f: r => r.v === null ? '—' : h('b.mono', fmt(r.v, 1)) },
    { k: 'note', h: 'Note', f: r => h('span.tiny.muted', r.note || '') }
  ], bars, {});
  const byeList = (p.byeWeeks || []).filter(w => w <= S.regEnd);
  const wt = withTable(h('div.p-inline.p-sn-l', seasonBars(p),
    h('div.legend', h('span', h('i', { style: { background: 'var(--ink)' } }), 'Beat his projection'), h('span', h('i', { style: { background: 'var(--dim)' } }), 'Fell short'),
      h('span', h('i', { style: { background: 'var(--dn)', height: '3px', verticalAlign: '3px' } }), 'What was expected'), h('span', h('i', { style: { background: 'none', boxShadow: 'inset 0 0 0 2px var(--dim)' } }), 'Still to come'),
      played.length ? h('span.tiny.muted', `${fmt(mean(played.map(g => g.pts)), 1)} avg · ${fmt(Math.max(...played.map(g => g.pts)), 1)} best`
        + (startedGames.length ? ` · started ${startedGames.length} of ${played.length}` : '')) : h('span.tiny.muted', 'No games played yet this season'))), logTable);
  wrap.appendChild(card('Weekly scoring',
    (S.lastWeek ? `weeks 1–${S.lastWeek} actual, the rest projected` : 'all projected: the season has not started')
    + (p.wk ? ' · Sleeper weekly projections, scored with this league\'s settings' : ' · no weekly projection published, so this is a flat estimate')
    + (byeList.length ? ' · bye week ' + byeList.join(', ') : ''),
    wt.body, wt.btn));

  // ---- value history ----
  ensureSharedHistory();
  PlayerUI.range = valueRange(PlayerUI.range);
  const series = playerSeries(p.id, PlayerUI.range);
  if (series.length > 1) {
    wrap.appendChild(card('Value over time', valueNote(series), h('div', valueChart(series, p.name, { h: 220 })),
      valueRanges().length > 1 ? segmented(valueRanges(), PlayerUI.range, r => { PlayerUI.range = r; render(); }) : null));
  }

  // ---- where his value is heading ----
  const outlook = isDynasty() ? playerOutlookCard(p) : null;
  if (outlook) wrap.appendChild(outlook);

  // ---- comparables ----
  const lo = Math.max(0, myIdx - 4), peers = posPeers.slice(lo, lo + 9);
  wrap.appendChild(card('Priced around ' + lastName(p.name), 'nearest ' + p.pos + 's by ' + valueWord() + ' value', manTable(peers, { owner: true })));
  return out;
}

