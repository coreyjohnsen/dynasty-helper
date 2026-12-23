"use strict";
/* ================= tooltip ================= */
const TT = () => $('#tt');
/* Tooltips are written as small HTML strings. Whatever is interpolated into them should already be escaped (see
   esc() in core.js); this is the net underneath that: the string is parsed inertly, and anything outside a short
   list of formatting tags is dropped (its text kept), every attribute but class and a plain style is removed,
   and a style that could fetch something is refused. A tooltip can bold and break lines; it cannot run anything. */
const TT_TAGS = new Set(['DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'SMALL', 'SUB', 'SUP', 'BR', 'CODE']);
function safeHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html);                 // a template's content is inert: nothing in it loads or runs
  const clean = (parent) => {
    Array.from(parent.childNodes).forEach(n => {
      if (n.nodeType === 3) return;
      if (n.nodeType !== 1) { n.remove(); return; }
      if (!TT_TAGS.has(n.tagName)) { n.replaceWith(document.createTextNode(/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE)$/.test(n.tagName) ? '' : n.textContent)); return; }
      Array.from(n.attributes).forEach(a => {
        const ok = a.name === 'class' || (a.name === 'style' && !/url\(|expression|@import|javascript:|<|\\/i.test(a.value));
        if (!ok) n.removeAttribute(a.name);
      });
      clean(n);
    });
  };
  clean(tpl.content);
  return tpl.innerHTML;
}
function ttShow(evt, html) {
  const t = TT(); t.innerHTML = safeHtml(html); t.classList.add('on');
  const r = t.getBoundingClientRect();
  let x = evt.clientX + 14, y = evt.clientY + 14;
  if (x + r.width > innerWidth - 8) x = evt.clientX - r.width - 12;
  if (y + r.height > innerHeight - 8) y = evt.clientY - r.height - 12;
  t.style.left = Math.max(6, x) + 'px'; t.style.top = Math.max(6, y) + 'px';
}
function ttHide() { TT().classList.remove('on'); }
function bindTT(el, htmlFn) {
  el.addEventListener('mousemove', e => ttShow(e, typeof htmlFn === 'function' ? htmlFn(e) : htmlFn));
  el.addEventListener('mouseleave', ttHide);
  // a finger never hovers, so without these every tooltip in the app is
  // unreachable on a phone
  el.addEventListener('touchstart', e => {
    const t = e.touches[0]; if (!t) return;
    ttShow({ clientX: t.clientX, clientY: t.clientY }, typeof htmlFn === 'function' ? htmlFn(e) : htmlFn);
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    const t = e.touches[0]; if (!t) return;
    ttShow({ clientX: t.clientX, clientY: t.clientY }, typeof htmlFn === 'function' ? htmlFn(e) : htmlFn);
  }, { passive: true });
  el.addEventListener('touchend', ttHide);
  el.addEventListener('touchcancel', ttHide);
  el.addEventListener('focus', e => { const r = el.getBoundingClientRect(); ttShow({ clientX: r.left + r.width / 2, clientY: r.top }, typeof htmlFn === 'function' ? htmlFn(e) : htmlFn); });
  el.addEventListener('blur', ttHide);
  return el;
}

/* ================= shared bits ================= */
function posPill(pos) { return h('span.pill.pos-' + (pos || 'NA'), pos || '—'); }
/** A player's photo at one of the shared sizes (see face() in js/look.js). */
function playerFace(p, opts) { opts = opts || {}; return face(p, '.face' + (opts.lg ? '.lg' : opts.xs ? '.xs' : opts.sm ? '.sm' : '')); }
/** Show that a button's work has started; the page redraws when the result arrives. Only buttons call this, so
 *  it is also where a person asking for a simulation is counted (the Power page starts its own, uncounted). */
function busyBtn(b) { track('simulation-run', 'Simulation run', true); if (b) { b.disabled = true; b.textContent = 'Simulating...'; } }
function teamLogo(abbr) {
  if (!abbr || typeof abbr !== 'string') return null;
  return h('img.tlogo', {
    src: 'https://sleepercdn.com/images/team_logos/nfl/' + abbr.toLowerCase() + '.png',
    alt: abbr, title: abbr, loading: 'lazy', onerror: e => { e.target.style.display = 'none'; }
  });
}
/* Injury designations, abbreviated on a phone — "Questionable" is 85px of a
   348px card, and the full word is still on the tag's title. */
const INJ_SHORT = { Questionable: 'Q', Doubtful: 'D', Out: 'OUT', IR: 'IR', PUP: 'PUP', Sus: 'SUSP', COV: 'COV', DNR: 'DNR', NA: 'NA' };
/* Everywhere except the pages that are about injuries, the tag is a single letter: O, IR, D, Q. */
const INJ_TINY = Object.assign({}, INJ_SHORT, { Out: 'O' });
/** The pages that spell a status out: a player's own page, Start / Sit and Players (and the injury report on Rosters, which asks). */
const INJ_FULL_VIEWS = ['player', 'lineup', 'players'];
function injuryTag(inj, p, opts) {
  if (!inj) return null;
  const j = p && p.inj;
  const full = opts && opts.full !== undefined ? !!opts.full : INJ_FULL_VIEWS.includes(S.view);
  let label;
  if (!full) label = INJ_TINY[inj] || String(inj).slice(0, 3).toUpperCase();
  else {
    label = isNarrow() ? (INJ_SHORT[inj] || String(inj).slice(0, 3).toUpperCase()) : inj;
    // for anyone out for a stretch, say when he is due back
    if (j && j.kind === 'long' && j.label) label += isNarrow() ? ' ' + (j.season ? 'Szn' : j.R) : ' · ' + j.label;
  }
  return h('span.tag', { title: injuryTitle(p) || inj, style: { color: 'var(--critical)', borderColor: 'var(--critical)' } }, label);
}
/** The hover text for an injury tag: what, where, back when, and how we know. */
function injuryTitle(p) {
  const j = p && p.inj; if (!j) return '';
  const bits = [p.injury + (j.body ? ', ' + j.body : '')];
  if (j.kind === 'long' && j.label) bits.push(j.season ? 'out for the season' : 'expected back ' + (j.retDate ? fmtDay(j.retDate) + ' (' + j.label + ')' : j.label));
  else if (j.text) bits.push(j.text);
  if (j.kind === 'long') bits.push(j.text);
  return bits.filter(Boolean).join(' · ');
}
/** Turn return-date estimates on or off, and re-run everything that reads them. */
function setInjuryEstimates(on) {
  LS.set('injEst', !!on);
  if (!S.teams || !S.teams.length) return;
  applyAvailability();
  S._fa = null; S._slotDemand = null; S._depth = null; S._live = null; S._wpPath = null; S.sim = null; S._short = {}; S._sig = null; S._tl = null;
  computeStrength();
}
/** One line for Settings: is the ESPN feed reachable, and how much did it tell us. */
function injFeedLine() {
  const f = S.injFeedInfo;
  const lead = INJ.enabled()
    ? 'Players who are out are projected at zero only until their estimated return, and IR-slot players due back count toward the lineup and the simulator. '
    : 'Off: anyone tagged Out or on IR is projected at zero for the rest of the season, as Sleeper\'s tag alone implies. ';
  if (!f) return lead;
  const ago = f.at ? Math.max(1, Math.round((Date.now() - f.at) / 60000)) : null;
  const when = ago === null ? '' : ago < 90 ? ago + ' min ago' : Math.round(ago / 60) + ' h ago';
  const feed = f.state === 'ok' ? `ESPN feed: ${f.listed} players listed, ${f.matched} of your ${f.flagged} flagged players matched · updated ${when}.`
    : f.state === 'stale' ? `ESPN feed unreachable, using a saved copy from ${when}.`
      : 'ESPN feed unavailable (blocked or offline). Using the injury notes and typical recovery times instead.';
  return lead + feed;
}
/** A few words for why a week's projection is reduced. */
function injuryWhy(p, wk) {
  const j = p && p.inj; if (!j) return '';
  if (j.kind === 'day') return 'listed ' + p.injury.toLowerCase();
  if (j.season) return 'out for the season';
  return wk < j.R ? 'out until ' + j.label.toLowerCase().replace('wk', 'week') : 'returning from ' + (j.body ? j.body.toLowerCase() + ' ' : '') + 'injury';
}
/** The player page's injury report: what, when he is due back, how sure we are, and the
 *  chance he plays in each of the next several weeks. */
function injuryCard(p) {
  const j = p.inj; if (!j) return null;
  const cw = injCurrentWeek(), on = INJ.enabled();
  const weeks = []; for (let k = cw; k <= Math.min(Math.max(S.regEnd + 3, S.poEnd || 0), cw + 7); k++) weeks.push(k);
  const fact = (k, v, sub) => h('div.ifact', h('div.k', k), h('div.v', v), sub ? h('div.tiny.muted', sub) : null);
  const back = j.kind === 'day' ? (j.pNow >= 0.8 ? 'Likely plays' : 'Likely sits') : j.season ? 'Out for the season' : j.label + (j.retDate ? ' · ' + fmtDay(j.retDate) : '');
  const missed = gamesMissed(p);
  const feed = j.feed;
  const words = [feed && (feed.long || feed.short), j.note].filter((x, i, a) => x && a.indexOf(x) === i);
  const strip = h('div.availstrip', { role: 'img', 'aria-label': 'Chance of playing each week' }, weeks.map(k => {
    const a = availability(p, k), bye = onBye(p, k);
    return h('div.availcell' + (bye ? '.bye' : ''), { title: 'Week ' + k + (bye ? ': bye' : ': ' + Math.round(a * 100) + '% likely to play') },
      h('span.tiny.mono.muted', 'Wk ' + k),
      h('span.availbar', h('i', { style: { height: bye ? '0%' : Math.round(a * 100) + '%' } })),
      h('span.tiny.mono', bye ? 'bye' : Math.round(a * 100) + '%'));
  }));
  return card('Injury report',
    on ? 'return estimates feed his projection, lineups and the simulator' : 'estimates are switched off in Settings: projections use the status tag only',
    h('div', { style: { display: 'grid', gap: '14px', gridTemplateColumns: 'minmax(0,1fr)' } },
      h('div.ifacts',
        fact('Status', injuryTag(p.injury, p) || p.injury, j.body ? j.body + (feed && feed.side ? ' (' + feed.side.toLowerCase() + ')' : '') : 'body part not listed'),
        fact('Expected back', back, j.text),
        j.kind === 'long' && !j.season ? fact('Games missed', fmt(missed, 1), 'regular season, expected') : j.kind === 'long' ? fact('Games missed', 'Rest of season', null) : null,
        fact('Source', j.espn && j.retDate ? 'ESPN' : j.src === 'note' ? 'Injury notes' : j.src === 'tag' ? 'Sleeper tag' : 'Estimate',
          j.espn ? 'ESPN lists him' : 'ESPN has no return date for him')),
      weeks.length ? h('div', h('div.tiny.muted', { style: { marginBottom: '6px' } }, 'Chance he plays'), strip) : null,
      words.length ? h('div.inotes', words.map(w => h('div.tiny', '"' + String(w).slice(0, 360) + '"'))) : null));
}
function fmtDay(iso) { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00'); return isFinite(d) ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : iso; }
/** A team in a table: badge, name, and the other of its two names underneath. Press it for the roster, unless `link` is false. */
function teamCell(t, opts) {
  opts = opts || {};
  const sub = opts.sub === false ? null : (opts.sub || (isNarrow() ? null : t.owner)), kids = [mark(t), h('span.tm-n', h('span.nm', t.name), sub ? h('small', sub) : null)];
  return opts.link === false ? h('span.tm', { title: t.name + ' · ' + t.owner }, kids) : h('button.tm', { type: 'button', title: t.name + ' · ' + t.owner, onclick: e => { e.stopPropagation(); toTeam(t); } }, kids);
}
/** A change: a signed number, green up and red down. One that rounds away at the precision shown is a plain 0. */
function deltaTag(v, d, unit) {
  const dec = d === undefined ? 1 : d, x = +(+v || 0).toFixed(dec);
  return h('b.dl.' + (x > 0 ? 'up' : x < 0 ? 'down' : 'flat'), (x === 0 ? '0' : sgn(x, dec)) + (unit || ''));
}
function kpi(label, value, sub, tip) {
  // a team or player name is longer than a number, so it is set smaller and may take a second line
  const words = typeof value === 'string' && /[A-Za-z]{4}| v /.test(value);
  const e = h('div.kpi', h('div.lbl', label), h('div.val' + (words ? '.words' : ''), value), sub ? h('div.sub', sub) : null);
  if (tip) { e.tabIndex = 0; bindTT(e, tip); }
  return e;
}
function card(title, note, body, actions) {
  return h('div.card',
    (title || actions) ? h('div.hd', h('h3', title), note ? h('span.note', note) : null,
      h('span', { style: { flex: '1' } }), actions || null) : null,
    h('div.bd', body));
}
/** A card about one direction: its heading sits on green for gains and red for losses. */
function toned(way, title, note, body) { const c = card(title, note, body); c.classList.add('tone-' + way); return c; }
/* On a phone a page's secondary cards start as their heading, one tap from open; anywhere wider the card is left alone.
   `key` remembers the choice until the page is reloaded. */
const FOLDS = {};
function foldOnPhone(key, el) {
  if (!el || !isNarrow()) return el;
  const open = !!FOLDS[key], hd = el.querySelector('.hd'), title = hd && hd.querySelector('h3');
  if (!hd) return el;
  el.classList.add('fold'); el.classList.toggle('folded', !open);
  hd.appendChild(h('button.btn.sm.foldb', { type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-label': (open ? 'Hide ' : 'Show ') + (title ? title.textContent : ''),
    onclick: () => { FOLDS[key] = !open; render(); } }, open ? 'Hide' : 'Show', ico('chev')));
  return el;
}
function segmented(options, current, onPick) {
  return h('div.seg', options.map(o =>
    h('button', { class: (o.k === current ? 'on' : ''), 'aria-pressed': o.k === current ? 'true' : 'false', onclick: () => onPick(o.k) }, o.label)));
}
/* Wraps anything that scrolls sideways so the overflow is visible rather than
   looking like a truncated column. The class is toggled from a measurement, so
   nothing shows when the content already fits. */
function scrollBox(inner, opts) {
  opts = opts || {};
  const box = h('div.scroll-x', inner);
  const wrap = h('div.sx' + (opts.hint === false ? '' : '.hintable'), box);
  if (opts.hint !== false) wrap.appendChild(h('div.sx-hint', opts.hint || 'scroll →'));
  const sync = () => {
    const room = box.scrollWidth - box.clientWidth;
    wrap.classList.toggle('canscroll', room > 6);
    wrap.classList.toggle('more', room - box.scrollLeft > 6);
  };
  box.addEventListener('scroll', sync, { passive: true });
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sync); else setTimeout(sync, 0);
  setTimeout(sync, 120);
  wrap._syncScroll = sync;
  return wrap;
}

/* sortable table */
/* Every table on the site. A row that belongs to a team is drawn in that team's colour and yours is tinted; a column with
   `bar: r => 0..1` puts a bar in that colour beside the number (`div` lets it run both ways from a middle line, -1..1),
   `barColor` overrides the colour, `phoneBar` keeps the bar on a phone, and `rank` sets a place number in the heading face. */
function rowTeam(r) {
  for (const x of [r.t, r.T, r.team, r]) if (x && typeof x === 'object' && x.rosterId !== undefined && x.players) return x;
  return r.oid ? S.teams.find(t => t.ownerId === r.oid) || null : null;
}
function rowColor(r) {
  const t = rowTeam(r), p = t && !r.pl ? null : r.p && r.p.pos ? r.p : r.pl || (r.pos && r.name ? r : null);
  return p ? onPage(clubColor(p)) : t ? onPage(teamKit(t)[0]) : 'var(--ink)';
}
function barBit(v, div) {
  const w = clamp(Math.abs(v || 0), 0, 1) * (div ? 50 : 100);
  return el('span.tb-b' + (div ? '.div' : ''), { 'aria-hidden': 'true' }, el('i' + (div ? v >= 0 ? '.pos' : '.neg' : ''), { style: div ? { width: w + '%', left: v >= 0 ? '50%' : (50 - w) + '%' } : { width: w + '%' } }));
}
function table(allCols, rows, opts) {
  opts = opts || {};
  // a column marked prio 2 or higher is secondary: worth having on a desktop,
  // not worth pushing the first three columns off a phone screen for
  // a null in the list is a column a view decided not to draw at all — a live-only
  // status, a dynasty-only projection — so it is dropped before anything else
  const kept = allCols.filter(Boolean);
  /* `prio: 2` marks a secondary column: worth having on a desktop, not worth
     pushing the first three off a phone. The calmer Default view reuses those
     marks — but a handful of those columns are the whole reason someone opens
     the page, so `keepSimple` holds them there while a phone still drops them. */
  const cols = isNarrow() ? kept.filter(c => !(c.prio >= 2))
    : isSimple() ? kept.filter(c => !(c.prio >= 2) || c.keepSimple)
      : kept;
  const st = { key: opts.sortKey || null, dir: opts.sortDir || -1 };
  if (st.key && !cols.some(c => c.k === st.key)) {
    const kept = cols.find(c => c.num) || cols[cols.length - 1];
    if (kept) st.key = kept.k;
  }
  const wrap = h('div.scroll-x');
  // the heading is a real button, so it can be reached and pressed from the keyboard; sorting redraws only this table
  const sortBy = (c) => {
    const had = wrap.contains(document.activeElement);
    st.dir = st.key === c.k ? -st.dir : (c.num === true ? -1 : 1); st.key = c.k; render();
    if (had) { const b = $$('.thb', wrap).find(x => x.dataset.k === c.k); if (b) b.focus({ preventScroll: true }); }
  };
  const render = () => {
    clear(wrap);
    let data = rows.slice();
    if (st.key) {
      const c = cols.find(c => c.k === st.key);
      data.sort((a, b) => {
        const va = c.sort ? c.sort(a) : a[st.key], vb = c.sort ? c.sort(b) : b[st.key];
        if (va === null || va === undefined) return 1; if (vb === null || vb === undefined) return -1;
        return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * st.dir;
      });
    }
    const tb = h('table.tbl',
      h('thead', h('tr', cols.map(c => h('th', {
        class: (c.num ? 'num ' : '') + (c.sortable === false ? '' : 'sortable') + (c.bar ? ' wide' : ''),
        title: c.tip || '', scope: 'col',
        'aria-sort': c.sortable === false || st.key !== c.k ? null : st.dir < 0 ? 'descending' : 'ascending',
        onclick: c.sortable === false ? null : () => sortBy(c)
      }, c.sortable === false ? c.h : h('button.thb', { type: 'button', 'data-k': c.k }, c.h, st.key === c.k ? h('span', { 'aria-hidden': 'true' }, st.dir < 0 ? ' ↓' : ' ↑') : ''))))),
      h('tbody', data.map((r, i) => {
        const T = rowTeam(r), cls = [opts.rowClass ? opts.rowClass(r) : '', T && T.rosterId === S.myRosterId ? 'mineline' : ''].filter(Boolean).join(' ');
        return el('tr', { onclick: opts.onRow ? () => opts.onRow(r) : null, class: cls || null, style: Object.assign({ '--tr': rowColor(r) }, opts.onRow ? { cursor: 'pointer' } : null) },
          cols.map(c => {
            const v = c.f ? c.f(r, i) : r[c.k], b = c.bar && (c.phoneBar || !isNarrow()) ? c.bar(r) : null;
            return b === null || b === undefined ? h('td', { class: (c.num ? 'num' : '') + (c.rank ? ' rk' : '') + (c.bar ? ' wide' : '') }, v)
              : el('td.num.wide', el('span.tb-w', { style: c.barColor ? { '--tr': c.barColor(r) } : null }, barBit(b, c.div), h('b.tb-v', v)));
          }));
      })));
    wrap.appendChild(tb);
    if (outer._syncScroll) outer._syncScroll();
  };
  const outer = h('div.sx.hintable', wrap, h('div.sx-hint', 'scroll →'));
  const sync = () => {
    const room = wrap.scrollWidth - wrap.clientWidth;
    outer.classList.toggle('canscroll', room > 6);
    outer.classList.toggle('more', room - wrap.scrollLeft > 6);
  };
  wrap.addEventListener('scroll', sync, { passive: true });
  outer._syncScroll = sync;
  render();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sync); else setTimeout(sync, 0);
  setTimeout(sync, 120);
  return outer;
}

/* ================= charts ================= */
/** One bar a row, longest first. An item with `t` is a team: its badge, its name and its colour. */
function barList(items, opts) {
  opts = opts || {};
  const max = opts.max || Math.max(...items.map(i => Math.abs(i.v)), 1e-9);
  return h('div.bl', items.map(it => barLine(it, barBit(it.v / max), it.vl !== undefined ? it.vl : fmt(it.v, opts.dec === undefined ? 1 : opts.dec))));
}
function barLine(it, bar, val) {
  const row = el('div.bl-r' + (it.t && it.t.rosterId === S.myRosterId ? '.mineline' : ''), { style: { '--tr': it.t ? onPage(teamKit(it.t)[0]) : it.color || 'var(--ink)' } }, it.t ? teamBtn(it.t) : h('span.bl-n', it.label), bar, h('b.bl-v', val));
  if (it.tip) { row.tabIndex = 0; bindTT(row, it.tip); }
  return row;
}

/** One whole cut into parts, drawn in shades of the row's colour: segs are { v, k, tip } with k from 1 (strongest) to 0 (none of it). */
function oddsBar(segs) {
  const tot = Math.max(0.0001, sum(segs.map(s => s.v)));
  return h('span.ob', segs.filter(s => s.v > 0).map(s => { const b = el('i', { tabindex: 0, style: { flex: String(s.v / tot), '--k': s.k * 100 + '%' } }); if (s.tip) bindTT(b, s.tip); return b; }));
}

/* line chart with crosshair — series: [{name,color,points:[{x,y,label}]}] */
/** A chart drawn `W` wide is stretched to fill its card; this squeezes its words and dots back so only the plot stretches. */
function keepShape(g, W) {
  if (typeof ResizeObserver !== 'function') return;
  let was = 0;
  new ResizeObserver(() => {
    const w = g.clientWidth || g.getBoundingClientRect().width, k = w ? W / w : 1;
    if (Math.abs(k - was) < 0.005) return;
    was = k;
    $$('text,circle', g).forEach(e => {
      const x = +(e.getAttribute('x') || e.getAttribute('cx') || 0);
      e.setAttribute('transform', `translate(${(x * (1 - k)).toFixed(2)} 0) scale(${k.toFixed(4)} 1)`);
    });
  }).observe(g);
}
function lineChart(series, opts) {
  opts = opts || {};
  const narrow = isNarrow();
  const W = opts.w || chartW(760, 400), H = opts.h || 230;
  const m = Object.assign(narrow ? { t: 10, r: 9, b: 24, l: 36 } : { t: 12, r: 14, b: 26, l: 46 }, opts.margin || {});
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const all = [].concat(...series.map(s => s.points));
  if (!all.length) return h('div.empty', 'No data yet');
  const xs = all.map(p => p.x), ys = all.map(p => p.y);
  let y0 = opts.y0 !== undefined ? opts.y0 : Math.min(...ys), y1 = opts.y1 !== undefined ? opts.y1 : Math.max(...ys);
  if (y1 === y0) { y1 = y0 + 1; }
  // a line that has barely moved should look like it: `minSpan` is the least the axis may cover
  if (opts.minSpan && y1 - y0 < opts.minSpan) { const mid = (y0 + y1) / 2; y0 = mid - opts.minSpan / 2; y1 = mid + opts.minSpan / 2; }
  if (opts.y0 === undefined || opts.y1 === undefined) { const padY = (y1 - y0) * 0.10; y0 -= padY; y1 += padY; }
  if (opts.zero) y0 = Math.min(0, y0);
  // padding a series that bottoms out near zero pushes the axis negative, which
  // is nonsense for a quantity that cannot go below zero
  if (opts.floorAtZero && y0 < 0 && Math.min(...ys) >= 0) y0 = 0;
  const x0 = opts.x0 !== undefined ? opts.x0 : Math.min(...xs);
  const x1 = opts.x1 !== undefined ? opts.x1 : Math.max(...xs);
  const X = v => m.l + (x1 === x0 ? iw / 2 : (v - x0) / (x1 - x0) * iw);
  const Y = v => m.t + ih - (v - y0) / (y1 - y0) * ih;
  const g = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': opts.aria || 'line chart' });
  g.style.height = H + 'px';
  keepShape(g, W);
  /* The drawing stretches to fill its container, which is right when the
     container is narrower than the layout and wrong when it is wider: a 760-wide
     chart pulled across a 2000px monitor stretches every tick label with it. A
     chart may name the widest it is willing to be drawn. */
  if (opts.maxW) { g.style.maxWidth = opts.maxW + 'px'; g.style.display = 'block'; g.style.marginInline = 'auto'; }
  const ticks = opts.yTicks || (narrow ? 3 : 4);
  // if rounding makes two gridlines read the same, use the longer form, and if that repeats too say it once
  const tickVals = Array.from({ length: ticks + 1 }, (_, i) => y0 + (y1 - y0) * i / ticks);
  const label = (f) => tickVals.map(v => f ? f(v) : fmt(v, 0)), repeats = (a) => new Set(a).size < a.length;
  let tickText = label(opts.yFmt); if (opts.yFine && repeats(tickText)) tickText = label(opts.yFine);
  tickVals.forEach((v, i) => {
    const y = Y(v);
    g.appendChild(svg('line', { class: 'gl', x1: m.l, x2: W - m.r, y1: y, y2: y }));
    if (i && tickText[i] === tickText[i - 1]) return;
    const tx = svg('text', { class: 'ax', x: m.l - 7, y: y + 3.5, 'text-anchor': 'end' });
    tx.textContent = tickText[i]; g.appendChild(tx);
  });
  g.appendChild(svg('line', { class: 'axline', x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih }));
  // a reference line at a meaningful y — the coin-flip mark on a win-probability chart
  if (opts.yRule !== undefined && opts.yRule >= y0 && opts.yRule <= y1) {
    g.appendChild(svg('line', { class: 'axline', x1: m.l, x2: W - m.r, y1: Y(opts.yRule), y2: Y(opts.yRule), opacity: .75 }));
  }
  if (opts.xTickValues && opts.xTickValues.length) {
    // ticks at meaningful moments rather than evenly spaced ones
    let lastPx = -1e9;
    opts.xTickValues.forEach((t, i) => {
      if (t.x < x0 - 1e-9 || t.x > x1 + 1e-9) return;
      const px = X(t.x);
      // two labels on top of each other are worse than one label
      if (px - lastPx < (narrow ? 52 : 46)) return;
      lastPx = px;
      if (t.rule !== false) g.appendChild(svg('line', { class: 'gl', x1: px, x2: px, y1: m.t, y2: m.t + ih, 'stroke-dasharray': '2 4' }));
      const tx = svg('text', {
        class: 'ax', x: px, y: H - 8,
        'text-anchor': i === 0 ? 'start' : (i === opts.xTickValues.length - 1 && px > W - m.r - 30) ? 'end' : 'middle'
      });
      tx.textContent = t.label; g.appendChild(tx);
    });
  } else {
    const xt = opts.xTicks || (narrow ? 3 : 6);
    for (let i = 0; i <= xt; i++) {
      const v = x0 + (x1 - x0) * i / xt;
      const tx = svg('text', { class: 'ax', x: X(v), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === xt ? 'end' : 'middle' });
      tx.textContent = opts.xFmt ? opts.xFmt(v) : fmt(v, 0); g.appendChild(tx);
    }
  }
  series.forEach(s => {
    const pts = s.points.slice().sort((a, b) => a.x - b.x);
    if (s.area) {
      const d = 'M' + X(pts[0].x) + ',' + (m.t + ih) + pts.map(p => 'L' + X(p.x) + ',' + Y(p.y)).join('') + 'L' + X(pts[pts.length - 1].x) + ',' + (m.t + ih) + 'Z';
      g.appendChild(svg('path', { d, fill: s.color, opacity: .16, stroke: 'none' }));
    }
    const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p.x) + ',' + Y(p.y)).join('');
    g.appendChild(svg('path', {
      d, fill: 'none', stroke: s.color, 'stroke-width': (s.width || 2) + (s.width === 1 ? 0 : .6),
      opacity: s.opacity === undefined ? 1 : s.opacity, 'stroke-dasharray': s.dash || null,
      'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke'
    }));
    if (opts.dots !== false && pts.length <= 30) pts.forEach(p => g.appendChild(svg('circle', { cx: X(p.x), cy: Y(p.y), r: 3.2, fill: s.color, stroke: 'var(--surface-1)', 'stroke-width': 2 })));
    if (s.endLabel === true && pts.length) {
      const last = pts[pts.length - 1];
      const t = svg('text', { class: 'ax', x: X(last.x) + 6, y: Y(last.y) + 3.5, fill: 'var(--text-secondary)', 'font-weight': 600 });
      t.textContent = s.name; if (opts.endLabels) g.appendChild(t);
    }
  });
  const cross = svg('line', { class: 'axline', x1: 0, x2: 0, y1: m.t, y2: m.t + ih, opacity: 0, stroke: 'var(--axis)' });
  g.appendChild(cross);
  const hit = svg('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' });
  g.appendChild(hit);
  const probe = (clientX, e) => {
    const bb = g.getBoundingClientRect();
    const px = (clientX - bb.left) / bb.width * W;
    const xv = x0 + (px - m.l) / iw * (x1 - x0);
    let near = null;
    series.forEach(s => s.points.forEach(p => { if (!near || Math.abs(p.x - xv) < Math.abs(near.x - xv)) near = p; }));
    if (!near) return;
    cross.setAttribute('x1', X(near.x)); cross.setAttribute('x2', X(near.x)); cross.setAttribute('opacity', .55);
    const cap = opts.maxTip || 12;
    let hits = series.map(s => ({ s, p: s.points.find(p => p.x === near.x) })).filter(x => x.p);
    // a series marked `tip: false` speaks only where no other series has a point
    if (hits.some(x => x.s.tip !== false)) hits = hits.filter(x => x.s.tip !== false);
    hits.sort((a, b) => b.p.y - a.p.y);
    const rows = hits.slice(0, cap).map(({ s, p }) =>
      `<div><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${s.color};margin-right:6px"></i>${s.name}: <b>${opts.yFmt ? opts.yFmt(p.y) : fmt(p.y, 1)}</b></div>`
    ).join('') + (hits.length > cap ? `<div class="k">+${hits.length - cap} more</div>` : '');
    ttShow(e, `<div class="k">${esc(near.label || (opts.xFmt ? opts.xFmt(near.x) : near.x))}</div>${rows}`);
  };
  hit.addEventListener('mousemove', e => probe(e.clientX, e));
  hit.addEventListener('mouseleave', () => { cross.setAttribute('opacity', 0); ttHide(); });
  // dragging a finger along the plot moves the crosshair, the way it would a cursor
  const touch = e => { const t = e.touches[0]; if (t) probe(t.clientX, { clientX: t.clientX, clientY: t.clientY }); };
  hit.addEventListener('touchstart', touch, { passive: true });
  hit.addEventListener('touchmove', touch, { passive: true });
  const endTouch = () => { cross.setAttribute('opacity', 0); ttHide(); };
  hit.addEventListener('touchend', endTouch);
  hit.addEventListener('touchcancel', endTouch);
  return g;
}

/** How often each outcome came up, as columns that fill the card. The likeliest is in full colour with its share on top. */
function histogram(bins, opts) {
  opts = opts || {};
  const max = Math.max(...bins.map(b => b.v), 0.0001), every = bins.length <= 16 ? 1 : Math.ceil(bins.length / (isNarrow() ? 6 : 12)), ri = opts.rule === undefined ? -1 : bins.findIndex(b => b.x >= opts.rule), top = bins.reduce((a, b) => b.v > a.v ? b : a, bins[0]);
  return el('div.hs', { role: 'img', 'aria-label': (opts.aria || 'distribution') + ': most often ' + top.label, style: { '--hh': (opts.h || 170) + 'px', '--tr': opts.color || 'var(--me)' } }, bins.map((b, i) => {
    const c = el('div' + (b === top ? '.hi' : '') + (i === ri ? '.rule' : ''), { style: b.color ? { '--tr': b.color } : null }, el('span', b === top || (bins.length <= 16 && b.v >= .03) ? h('b', pct(b.v, 0)) : null, el('i', { style: { '--v': b.v / max } })), h('small', i % every ? '' : b.x));
    bindTT(c, `<div class="k">${esc(b.label)}</div><b>${pct(b.v, 1)}</b>`); return c;
  }));
}

/** A colour at strength t (0 to 1) over the page, with whichever ink reads on it. */
function shade(hex, t) {
  const bg = darkPage() ? [15, 19, 24] : [255, 255, 255], m = rgbOf(hex).map((v, i) => Math.round(bg[i] + (v - bg[i]) * t));
  return { background: 'rgb(' + m.join(',') + ')', color: contrastOf(m, [13, 17, 23]) > contrastOf(m, [255, 255, 255]) ? '#0d1117' : '#fff' };
}
function heatHex() { const v = getComputedStyle(document.documentElement).getPropertyValue('--me').trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : '#1f5fae'; }
/** Teams down the side, columns across, darker for more. Built like the grid of scores on Standings. */
function heat(rows, cols, get, opts) {
  opts = opts || {};
  const vals = [].concat(...rows.map(r => cols.map(c => get(r, c)))), mn = Math.min(...vals), mx = Math.max(...vals), hex = heatHex();
  return h('div.p-tw', h('table.p-hm.ht', h('thead', h('tr', h('th.p-nm', { scope: 'col' }, 'Team'), cols.map(c => h('th', { scope: 'col' }, c)))), h('tbody', rows.map(r => h('tr', { class: r.rosterId === S.myRosterId ? 'p-me' : null }, h('td.p-nm', teamBtn(r)), cols.map(c => {
    const v = get(r, c), td = h('td', { tabindex: 0, style: shade(hex, .06 + (mx === mn ? .5 : (v - mn) / (mx - mn)) * .94) }, opts.fmt ? opts.fmt(v, r, c) : fmt(v, 0));
    bindTT(td, () => opts.tip ? opts.tip(r, c, v) : `<div class="k">${esc(r.name)} · ${esc(c)}</div><b>${fmt(v, 1)}</b>`); return td;
  }))))));
}
function seqLegend(lo, hi, label) {
  const hex = heatHex();
  return h('div.legend', h('span', label + ':'), h('span', lo), h('span.ht-k', [0, .25, .5, .75, 1].map(t => h('i', { style: { background: shade(hex, .06 + t * .94).background } }))), h('span', hi));
}
/** A colour for each team on one line chart: its own, or its trim where two would be mistaken for each other. */
function lineColors(teams) {
  const out = [], far = c => out.every(o => { const a = rgbOf(c), b = rgbOf(o); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 75; });
  teams.forEach(t => { const k = teamKit(t), all = [k[0], k[1], '#2fbd84', '#d95d8b', '#8a949e', '#7a5cd6'].map(c => onPage(c)); out.push(all.find(far) || all[0]); });
  return out;
}
/** The key under a line chart of teams: line colour, badge, name. */
function teamLegend(teams, colors, more) {
  return h('div.legend.tl', teams.map((t, i) => h('span', h('i', { style: { background: colors[i] } }), mark(t), t.name)), more ? h('span.muted', h('i', { style: { background: 'var(--dim)', opacity: .5 } }), more + ' more') : null);
}

/** Bars either side of a middle line: green to the right, red to the left. */
/** The number at the end of a diverging bar: what rounds to nothing is a plain grey 0. */
function divVal(it, dec) {
  const x = +it.v.toFixed(dec);
  return h('span', { class: x > 0 ? 'up' : x < 0 ? 'down' : 'flat' }, x === 0 ? '0' : it.vl !== undefined ? it.vl : sgn(x, dec));
}
function divBar(items, opts) {
  opts = opts || {};
  const max = Math.max(...items.map(i => Math.abs(i.v)), 0.0001);
  return h('div.bl', items.map(it => barLine(it, barBit(it.v / max, true), divVal(it, opts.dec || 0))));
}

function sparkline(pts, opts) {
  opts = opts || {};
  const W = opts.w || 90, H = opts.h || 24;
  if (pts.length < 2) return h('span.muted.tiny', '—');
  const ys = pts.map(p => p.v), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = i => i / (pts.length - 1) * (W - 2) + 1;
  const Y = v => H - 2 - (y1 === y0 ? .5 : (v - y0) / (y1 - y0)) * (H - 4);
  const up = ys[ys.length - 1] >= ys[0];
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, style: 'display:block' });
  g.appendChild(svg('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + X(i) + ',' + Y(p.v)).join(''), fill: 'none', stroke: up ? 'var(--good)' : 'var(--critical)', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
  g.appendChild(svg('circle', { cx: X(pts.length - 1), cy: Y(ys[ys.length - 1]), r: 2.2, fill: up ? 'var(--good)' : 'var(--critical)' }));
  return g;
}

/* toggle between a chart and its table twin */
function withTable(chartEl, tableEl, note) {
  let showing = 'chart';
  const body = h('div', chartEl);
  const btn = h('button.btn.sm', { onclick: () => { showing = showing === 'chart' ? 'table' : 'chart'; clear(body).appendChild(showing === 'chart' ? chartEl : tableEl); btn.textContent = showing === 'chart' ? 'Table view' : 'Chart view'; } }, 'Table view');
  return { body, btn, note };
}
