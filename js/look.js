"use strict";
/* ================= the look =================
   The pieces every page shares: team colours, player photos, the small charts, and the one player table. Photos carry the
   names and charts carry the numbers; every chart here says the same thing in its label or title. */

/** h(), plus CSS variables: a style key that starts with -- is set as a custom property. */
function el(tag, props, ...kids) {
  const st = props && typeof props === 'object' && !props.nodeType && !Array.isArray(props) && props.style, v = {};
  if (st && typeof st === 'object') { const rest = {}; for (const k in st) (k.startsWith('--') ? v : rest)[k] = st[k]; props = Object.assign({}, props, { style: rest }); }
  const n = h(tag, props, ...kids); for (const k in v) n.style.setProperty(k, v[k]); return n;
}
function lastName(n) { const p = String(n || '').replace(/ (Jr\.|Sr\.|II|III|IV)$/, '').split(' '); return p.length > 1 ? p.slice(1).join(' ') : String(n || ''); }
function shortName(n) { const p = String(n || '').split(' '); return p.length > 1 ? p[0][0] + '. ' + lastName(n) : String(n || ''); }

/* ---- team colours ----
   Fantasy teams have no colours of their own, so each gets a pair by its place in the league: its colour and a trim.
   With twelve teams nobody shares one. */
const KITS = [
  ['#1f5fae', '#ffc72c', '#ffffff', '#ffffff'], ['#b3202c', '#ffffff', '#1b1e24', '#d9dee4'], ['#14724a', '#ffffff', '#c9d1d8', '#e9edf0'],
  ['#f07d1a', '#ffffff', '#14365f', '#ffffff'], ['#22262d', '#c6ccd3', '#ffffff', '#c6ccd3'], ['#7cc0e8', '#ffc72c', '#14365f', '#ffffff'],
  ['#6b1a35', '#ffc72c', '#ffffff', '#ffc72c'], ['#e9ecef', '#1f5fae', '#b3202c', '#6f7b88'], ['#0b7e86', '#f58634', '#ffffff', '#ffffff'],
  ['#4b2e83', '#ffc72c', '#ffffff', '#ffc72c'], ['#c9a45a', '#22262d', '#ffffff', '#22262d'], ['#14284b', '#c6ccd3', '#c4303c', '#c6ccd3'],
  ['#5d3a1c', '#f07d1a', '#ffffff', '#ffffff'], ['#6c9a3b', '#14284b', '#ffffff', '#14284b'], ['#d95d8b', '#22262d', '#ffffff', '#ffffff'], ['#8f979f', '#6b1a35', '#ffffff', '#6b1a35']
];
function teamKit(t) {
  if (!S.teams || !t) return KITS[0];
  if (S._kits === undefined || S._kitsFor !== S.teams) { S._kitsFor = S.teams; S._kits = {}; S.teams.map(x => x.rosterId).sort((a, b) => a - b).forEach((id, i) => { S._kits[id] = KITS[i % KITS.length]; }); }
  return S._kits[t.rosterId] || KITS[0];
}
/* the clubs' own colours, behind their players' photos */
const CLUB_KITS = {
  ARI: ['#97233f', '#000000'], ATL: ['#a71930', '#1b1e24'], BAL: ['#241773', '#c9a45a'], BUF: ['#00338d', '#c60c30'], CAR: ['#0085ca', '#101820'], CHI: ['#0b162a', '#e64100'], CIN: ['#fb4f14', '#1b1e24'], CLE: ['#ff3c00', '#311d00'],
  DAL: ['#7f9695', '#003594'], DEN: ['#fb4f14', '#0a2343'], DET: ['#0076b6', '#b0b7bc'], GB: ['#203731', '#ffb612'], HOU: ['#03202f', '#a71930'], IND: ['#e9ecef', '#002c5f'], JAX: ['#006778', '#d7a22a'], KC: ['#e31837', '#ffb81c'],
  LAC: ['#0080c6', '#ffc20e'], LAR: ['#003594', '#ffa300'], LA: ['#003594', '#ffa300'], LV: ['#a5acaf', '#1b1e24'], MIA: ['#008e97', '#fc4c02'], MIN: ['#4f2683', '#ffc62f'], NE: ['#b0b7bc', '#c60c30'], NO: ['#d3bc8d', '#1b1e24'],
  NYG: ['#0b2265', '#a71930'], NYJ: ['#125740', '#e9ecef'], PHI: ['#004c54', '#a5acaf'], PIT: ['#1b1e24', '#ffb612'], SEA: ['#002244', '#69be28'], SF: ['#b3995d', '#aa0000'], TB: ['#d50a0a', '#34302b'], TEN: ['#0c2340', '#4b92db'], WAS: ['#5a1414', '#ffb612']
};

/** Whether white reads on a #rrggbb colour. */
function dark(hex) { const n = parseInt(String(hex).slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) < 150; }
function teamInitials(t) { const w = String(t.name || t.short || '?').replace(/[^A-Za-z0-9& ]/g, '').trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase(); }
function inkOn(c) { return dark(c) ? '#fff' : '#0d1117'; }
function clubColor(p) { return (p && CLUB_KITS[p.team] || ['#5b6775'])[0]; }
/** A club colour dark enough for white lettering. */
function clubDark(p) { const c = p && CLUB_KITS[p.team] || ['#3b4654', '#3b4654']; return dark(c[0]) ? c[0] : dark(c[1]) ? c[1] : '#2b3340'; }

/* ---- colours that can be read on the page ----
   A navy team on the dark page, or a white one on the light page, would vanish as a bar or a line. onPage() moves a colour
   toward white or black only as far as it needs to stand out by the asked-for contrast. */
function rgbOf(hex) { const n = parseInt(String(hex).slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; }
function lumOf(rgb) { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(rgb[0]) + .7152 * f(rgb[1]) + .0722 * f(rgb[2]); }
function contrastOf(a, b) { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
function darkPage() {
  const t = document.documentElement.getAttribute('data-theme');
  return t ? t === 'dark' : typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}
function onPage(hex, need) {
  const d = darkPage(), bg = d ? [15, 19, 24] : [255, 255, 255], to = d ? 255 : 0, c = rgbOf(hex); need = need || 3;
  let k = 0, m = c; while (contrastOf(m, bg) < need && k < 1) { k += .04; m = c.map(v => Math.round(v + (to - v) * k)); }
  return '#' + m.map(v => v.toString(16).padStart(2, '0')).join('');
}
/** The CSS variables a team's own pieces read: its colour, the ink on it, its trim, and the colour made readable on the page. */
function teamVars(t) { const k = teamKit(t); return { '--t': k[0], '--ti': inkOn(k[0]), '--t2': k[1], '--tr': onPage(k[0]) }; }
/** Two teams on one chart: each in its own colour, unless the two would be mistaken for each other. `near` is how close is too close: lines that
 *  cross need more than bars that sit on their own side. */
function pairColors(A, B, near) {
  const far = (a, b) => { const x = rgbOf(a), y = rgbOf(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) > (near || 60); };
  const a = onPage(teamKit(A)[0]), b = [teamKit(B)[0], teamKit(B)[1], '#8a949e', '#1f77b4'].map(c => onPage(c)).find(c => far(a, c));
  return [a, b || '#8a949e'];
}
/** Make var(--s1) and var(--s2) mean these two teams for everything inside `node`. */
function setPair(node, A, B) { const [a, b] = pairColors(A, B).map(c => onPage(c, 4.5)); node.style.setProperty('--s1', a); node.style.setProperty('--s2', b); return node; }
/** The site's own colour follows your team unless Settings says otherwise. Links need more contrast than fills. */
function applyLook() {
  const a = ACCENTS.find(x => x.k === currentAccent()), me = S.league && S.teamById && S.teamById[S.myRosterId];
  const c = a && a.a || (me ? teamKit(me)[0] : '#1f5fae'), fill = onPage(c, 2.2), root = document.documentElement.style;
  root.setProperty('--me', fill); root.setProperty('--mi', inkOn(fill)); root.setProperty('--brand', onPage(c, 5));
}

/* ---- photos ---- */
function photoUrl(p, small) {
  if (!p) return null;
  if (/^\d+$/.test(String(p.id))) return 'https://sleepercdn.com/content/nfl/players/' + (small ? 'thumb/' : '') + p.id + '.jpg';
  return p.pos === 'DEF' && p.team ? 'https://sleepercdn.com/images/team_logos/nfl/' + String(p.team).toLowerCase() + '.png' : null;
}
function photoInitials(p) {
  if (!p) return '–';
  if (p.pos === 'DEF' || p.pos === 'K') return p.pos;
  const w = String(p.name || '').replace(/[^A-Za-z ]/g, '').trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
}
/** A player's photo on the club's colour; the initials stand underneath and show if there is no photo. A draft pick shows its round. */
function face(p, cls) {
  if (p && p.pos === 'PICK') return el('span.p-face.p-pf' + (cls || ''), { 'aria-hidden': 'true' }, el('i', p.round ? 'R' + p.round : 'Pk'));
  const c = clubColor(p), url = photoUrl(p, true), b = el('span.p-face' + (p && p.pos === 'DEF' ? '.p-def' : '') + (cls || ''), { 'aria-hidden': 'true', style: { '--c': c, '--ci': inkOn(c) } }, el('i', photoInitials(p)));
  if (url) b.appendChild(h('img', { src: url, alt: '', loading: 'lazy', draggable: 'false', onload: e => e.target.previousSibling && e.target.previousSibling.remove(), onerror: e => e.target.remove() }));
  return b;
}
/** The cut-out photo on its own, for the big coloured panels. One that will not load is replaced by the small square. */
function cutout(p, cls, spare) {
  const url = photoUrl(p); if (!url) return spare ? face(p) : null;
  return h('img.p-cut' + (p.pos === 'DEF' ? '.p-logo' : '') + (cls || ''), { src: url, alt: p.name, draggable: 'false', onerror: e => { if (spare) e.target.replaceWith(face(p)); else e.target.remove(); } });
}
function cutGroup(list, cls) { return el('div.p-grp' + (cls || ''), { 'aria-hidden': 'true' }, list.map((p, i) => cutout(p, '.p-g' + i))); }
/** A roster's best-known names, for the panels: skill players first, by value (by scoring when nothing is priced). */
function stars(t, n) { return t.players.filter(p => p && POS4.includes(p.pos)).sort((a, b) => (b.dv || 0) - (a.dv || 0) || (b.ppg || 0) - (a.ppg || 0)).slice(0, n || 7); }
/** A team's badge: its Sleeper picture, or its initials in its colours. */
function mark(t, cls) {
  const box = () => el('span.p-mark' + (cls || ''), { style: teamVars(t), 'aria-hidden': 'true' }, teamInitials(t));
  return t.avatar ? h('img.p-mark' + (cls || ''), { src: t.avatar, alt: '', loading: 'lazy', onerror: e => e.target.replaceWith(box()) }) : box();
}
/** The same badge at a size worth looking at: Sleeper's full picture, not its thumbnail. */
function bigMark(t, cls) { return mark(t.avatar ? Object.assign({}, t, { avatar: t.avatar.replace('/avatars/thumbs/', '/avatars/') }) : t, '.p-big' + (cls || '')); }
function toTeam(t) { RosterUI.team = t.rosterId; goView('roster'); }
function teamBtn(t, ...kids) { return el('button.p-tb', { type: 'button', title: t.name + ' · ' + t.owner, onclick: e => { e.stopPropagation(); toTeam(t); } }, mark(t), el('span', t.name), ...kids); }
/** A player you can press: photo, name, and one line under it. */
function plink(p, ...kids) { return el('button.p-pl', { type: 'button', title: p.name, onclick: e => { e.stopPropagation(); openMan(p); } }, ...kids); }
function who(p, sub, full) { return el('span.p-who', el('b', full ? p.name : shortName(p.name)), el('small', sub)); }
/** The strip of teams across the top of Teams and Trade. */
function teamSwitch(label, list, cur, pick) {
  const nav = el('nav.p-sw', { 'aria-label': label }, list.map(x => el('button', { type: 'button', 'aria-pressed': String(x === cur), title: x.name + ' · ' + x.owner, onclick: () => pick(x) }, mark(x), el('span', x.name))));
  // keep the chosen team in view when the strip is wider than the screen
  requestAnimationFrame(() => { const b = nav.querySelector('[aria-pressed=true]'); if (b && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, b.offsetLeft - nav.clientWidth / 2 + b.offsetWidth / 2); });
  return nav;
}
function recordOf(t) { return `${t.wins}-${t.losses}${t.ties ? '-' + t.ties : ''}`; }
/** Standings order: wins, then points. Before any game it is the projection. */
function tableOrder() { return S.teams.slice().sort(S.gamesPlayed ? (a, b) => (b.wins + b.ties / 2) - (a.wins + a.ties / 2) || b.fpts - a.fpts : (a, b) => a.powerRank - b.powerRank); }
function oddsOf(t) { return S.sim && S.sim.by && S.sim.by[t.rosterId] || null; }

/* ---- small charts ---- */
function diffB(v, d) { const x = +(+v || 0).toFixed(d || 0); return el('b.p-d' + (x > 0 ? '.p-up' : x < 0 ? '.p-dn' : ''), x === 0 ? '0' : sgn(x, d || 0)); }
/** The last few scores as bars, with the usual week as a line across them. */
function logBars(p, n) {
  const avg = p.ppgHealthy || p.ppg || 0, L = playerGameLog(p.id).filter(x => x.state === 'final' && x.pts !== null).slice(-(n || 8));
  if (!L.length) return el('span.p-mut', '–');
  const m = Math.max(12, avg, ...L.map(x => x.pts)), W = 100 / L.length, said = 'Last ' + L.length + ' scores: ' + L.map(x => fmt(x.pts, 0)).join(', ');
  return el('span.p-bars', { role: 'img', 'aria-label': said, title: said, html: '<svg viewBox="0 0 100 40" preserveAspectRatio="none">'
    + L.map((x, i) => { const t = clamp(x.pts / m * 40, .8, 40); return `<rect x="${i * W + W * .14}" y="${40 - t}" width="${W * .72}" height="${t}" class="${x.pts >= avg ? 'hi' : 'lo'}"/>`; }).join('') + `<path d="M0 ${40 - avg / m * 40}H100"/></svg>` });
}
/** The next few games: who, and how much better or worse than a usual week. */
function nextUp(p, n) {
  const all = Object.values(p.wk || {}).map(x => x.p).filter(x => x > 0), usual = all.length ? mean(all) : 0, out = [];
  for (let w = nextWeek(), i = 0; i < n && w <= Math.max(S.regEnd, S.poEnd || 0); w++, i++) {
    // a hurt player has no projection either, which is not the same as a week off
    const g = (p.wk || {})[w], off = onBye(p, w), out0 = !off && p.inj && availability(p, w) < .1, bye = off || out0 || !g, r = !bye && usual > 3 ? g.p / usual - 1 : 0;
    out.push(el('span.p-nx' + (bye ? '.p-bye' : r > .05 ? '.p-good' : r < -.05 ? '.p-bad' : ''), { title: bye ? 'Week ' + w + ': ' + (out0 ? 'out injured' : 'bye') : `Week ${w}: ${g.o ? (g.h ? 'home to ' : 'at ') + g.o + ', ' : ''}${fmt(g.p, 1)} expected` },
      el('i', out0 ? 'out' : bye ? 'bye' : g.o ? (g.h ? '' : '@') + g.o : '–'), el('b', bye ? '' : fmt(g.p, 0))));
  }
  return el('span.p-nxs', out);
}
/** Two sides of one thing as one bar: odds, or what each gives. */
function splitBar(a, b, A, B) { const [x, y] = pairColors(A, B, 45); return el('span.p-bal', { 'aria-hidden': 'true' }, el('i', { style: { flex: String(Math.max(a, .001)), background: x } }), el('i', { style: { flex: String(Math.max(b, .001)), background: y } })); }
/** Where one team stands among all of them on one measure. */
function strip(vals, mine) {
  const a = Math.min(...vals), z = Math.max(...vals), x = v => 3 + (v - a) / (z - a || 1) * 94;
  return el('span.p-strip', { 'aria-hidden': 'true' }, vals.map(v => el('i', { style: { left: x(v) + '%' } })), el('b', { style: { left: x(mine) + '%' } }));
}

/* ---- the one player table ----
   `sort` = {key, set}: headings become buttons. `fit` is the compact one, for a column half a page wide. `tag` adds words after a name (starts, taxi, in). */
function manTable(list, o) {
  o = o || {};
  const mx = o.mx || Math.max(1, ...list.map(p => p.dv || 0)), wk = S.phase === 'offseason' ? 0 : nextWeek(), left = wk && wk <= Math.max(S.regEnd, S.poEnd || 0), played = S.lastWeek > 0, more = !isSimple();
  const later = more && isDynasty() && !o.fit, share = more && o.total && !o.fit;
  const th = (k, l, c, tip) => el('th' + (c || ''), Object.assign({ scope: 'col', title: tip || null }, o.sort && k ? { 'aria-sort': o.sort.key === k ? 'descending' : 'none' } : null), o.sort && k ? el('button.thb', { type: 'button', onclick: () => o.sort.set(k) }, l) : l);
  const hurt = p => p.injury ? el('em.p-inj', { title: injuryTitle(p) || p.injury }, isNarrow() ? INJ_SHORT[p.injury] || p.injury : p.injury) : null;
  const worth = (p, pick) => { const bar = el('span.p-wb', el('i', { style: { width: (p.dv || 0) / mx * 100 + '%', background: pick ? 'var(--ink)' : onPage(clubColor(p), 1.6) } })), v = el('b', p.dv ? kfmt(Math.round(p.dv)) : '–'); return el('td.p-wd', o.fit ? [v, bar] : [bar, v]); };
  const row = (p, i) => {
    const T = o.owner ? p._holder || ownerOfPlayer(p.id) : null, pick = p.pos === 'PICK';
    return el('tr' + (T && T.rosterId === S.myRosterId ? '.p-me' : ''), pick ? null : { onclick: () => openMan(p) },
      el('td.p-nm', (pick ? (...k) => el('span.p-pl', ...k) : (...k) => plink(p, ...k))(o.rank ? el('i.p-rk', o.rank === true ? String(i + 1) : p.id && o.rank[p.id] ? String(o.rank[p.id]) : pick ? '' : String(i + 1)) : null, face(p),
        el('span.p-who', el('b', p.name), el('small', pick ? p._note || 'Draft pick' : `${p.pos}${p.posRank || ''}, ${p.team || 'no team'}`, hurt(p), o.tag ? o.tag(p) : null)))),
      worth(p, pick),
      el('td.p-k30', p.trend30 ? diffB(p.trend30, 0) : el('span.p-mut', pick ? '' : '0')), el('td', el('b', pick ? '' : fmt(p.ppg || 0, 1))),
      left ? el('td.p-kw', pick ? '' : onBye(p, wk) ? 'bye' : fmt(pw(p, wk), 1)) : null, played ? el('td.p-gl', pick ? null : logBars(p)) : null, left ? el('td.p-nxh', pick ? null : nextUp(p, 4)) : null,
      el('td.p-ag', p.age ? String(Math.floor(p.age)) : ''), later ? el('td', p.fppg ? fmt(p.fppg, 1) : '') : null, share ? el('td', pct((p.dv || 0) / o.total, 1)) : null,
      o.owner ? el('td.p-ow', T ? el('span.p-tb', mark(T), el('span', T.name)) : el('span.p-fa', 'Free')) : null);
  };
  return el('div.p-tw' + (o.fit ? '.p-fit' : ''), el('table.p-mt', el('thead', el('tr', el('th.p-nm', { scope: 'col' }, o.head || 'Player'), th('dv', 'Worth', '.p-wd', 'Trade value today'), th('trend30', '30 days', '.p-k30', 'Change in value over the last 30 days'), th('ppg', 'A week', '.p-kp', 'Projected points in a usual week, in this league\'s scoring'),
    left ? th('week', 'Week ' + wk, '.p-kw', 'Projected points in week ' + wk) : null, played ? th(null, 'Scores so far', '.p-gl') : null, left ? th(null, 'Next up', '.p-nxh') : null, th('age', 'Age', '.p-ag'),
    later ? th('fppg', 'In 2-3 yrs', '', 'Age-adjusted projection two to three seasons out') : null, share ? th(null, 'Of team') : null, o.owner ? th(null, 'Team', '.p-ow') : null)), el('tbody', list.map(row))));
}
