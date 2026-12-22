"use strict";
/* ================= the look: a night game, and a pack of cards =================
   The drawn pieces every page shares: helmets, team cards, the light towers and the field that shows win odds. All of it
   is inline SVG or plain elements, so nothing here is fetched, and all of it is decoration or a second telling of a
   number that is also written out. */

/* ---- team colours ----
   Fantasy teams have no colours of their own, so each gets a kit by its place in the league: shell, stripe, trim, mask.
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
/* the clubs' own colours, for the drawn stand-in when a player has no photo */
const CLUB_KITS = {
  ARI: ['#97233f', '#000000'], ATL: ['#a71930', '#1b1e24'], BAL: ['#241773', '#c9a45a'], BUF: ['#00338d', '#c60c30'], CAR: ['#0085ca', '#101820'], CHI: ['#0b162a', '#e64100'], CIN: ['#fb4f14', '#1b1e24'], CLE: ['#ff3c00', '#311d00'],
  DAL: ['#7f9695', '#003594'], DEN: ['#fb4f14', '#0a2343'], DET: ['#0076b6', '#b0b7bc'], GB: ['#203731', '#ffb612'], HOU: ['#03202f', '#a71930'], IND: ['#e9ecef', '#002c5f'], JAX: ['#006778', '#d7a22a'], KC: ['#e31837', '#ffb81c'],
  LAC: ['#0080c6', '#ffc20e'], LAR: ['#003594', '#ffa300'], LA: ['#003594', '#ffa300'], LV: ['#a5acaf', '#1b1e24'], MIA: ['#008e97', '#fc4c02'], MIN: ['#4f2683', '#ffc62f'], NE: ['#b0b7bc', '#c60c30'], NO: ['#d3bc8d', '#1b1e24'],
  NYG: ['#0b2265', '#a71930'], NYJ: ['#125740', '#e9ecef'], PHI: ['#004c54', '#a5acaf'], PIT: ['#1b1e24', '#ffb612'], SEA: ['#002244', '#69be28'], SF: ['#b3995d', '#aa0000'], TB: ['#d50a0a', '#34302b'], TEN: ['#0c2340', '#4b92db'], WAS: ['#5a1414', '#ffb612']
};

/* ---- the helmet ---- */
const HELMET_SHELL = 'M12 60C7 27 32 7 61 7C90 7 107 25 109 47C109.500 53 106 56 101 56L80 56C75 56 72 59 73 64L76 78C77 83 74 87 69 87L52 87C46 87 43 82 37 81C22 79 14 74 12 60Z';
const HELMET_MASK = '<path d="M101 55C112 58 117 63 116 71L113 84C112 89 108 91 103 91L83 90C78 90 75 87 74 82"/><path d="M77 69L116 71"/><path d="M99 56L97 90"/>';
let _helmetN = 0;
/** A football helmet in a kit, facing right (or left with `flip`), with a logo or a couple of letters on the side. */
function helmet(kit, o) {
  o = o || {};
  const id = 'hm' + (++_helmetN), [shell, stripe, trim, mask] = kit, line = '#0a1420';
  const el = h('span.helmet' + (o.flip ? '.flip' : '') + (o.cls ? '.' + o.cls : ''), { 'aria-hidden': 'true', html:
    `<svg viewBox="4 1 120 95"><defs><clipPath id="${id}"><path d="${HELMET_SHELL}"/></clipPath><clipPath id="${id}d"><circle cx="47" cy="47.500" r="18.500"/></clipPath></defs>`
    + `<g fill="none" stroke="${line}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">${HELMET_MASK}</g>`
    + `<path d="${HELMET_SHELL}" fill="${shell}"/><g clip-path="url(#${id})" fill="none">`
    + `<path d="M9 66C4 27 32 8 61 8C90 8 107 25 110 50" stroke="${trim}" stroke-width="21"/><path d="M9 66C4 27 32 8 61 8C90 8 107 25 110 50" stroke="${stripe}" stroke-width="13"/>`
    + `<path d="M8 58C20 76 40 76 78 70L80 95L8 95Z" fill="#000" opacity=".13"/><path d="M27 35C33 25 44 20 55 19.500" stroke="#fff" stroke-width="4" opacity=".55" stroke-linecap="round"/></g>`
    + `<path d="${HELMET_SHELL}" fill="none" stroke="${line}" stroke-width="3"/><circle cx="62" cy="74" r="4.200" fill="${line}"/>`
    + `<g class="hm-decal"></g><g fill="none" stroke="${mask}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${HELMET_MASK}</g></svg>` });
  const g = el.querySelector('.hm-decal');
  if (o.logo || o.text) {
    g.appendChild(svg('circle', { cx: 47, cy: 47.5, r: 20, fill: '#fff', stroke: line, 'stroke-width': 1.5 }));
    // the letters are written the right way round even when the helmet is turned to face left
    const inner = svg('g', o.flip ? { transform: 'translate(94 0) scale(-1 1)' } : {});
    if (o.text) { const t = svg('text', { x: 47, y: 54.5, 'text-anchor': 'middle', 'font-size': 20, fill: dark(shell) ? shell : line, class: 'hm-txt' }); t.textContent = o.text; inner.appendChild(t); }
    if (o.logo) { const im = svg('image', { href: o.logo, x: 28.5, y: 29, width: 37, height: 37, 'clip-path': `url(#${id}d)`, preserveAspectRatio: 'xMidYMid slice' }); im.addEventListener('error', () => im.remove()); inner.appendChild(im); }
    g.appendChild(inner);
  }
  return el;
}
/** Whether white reads on a #rrggbb colour. */
function dark(hex) { const n = parseInt(String(hex).slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) < 150; }
function teamInitials(t) { const w = String(t.name || t.short || '?').replace(/[^A-Za-z0-9& ]/g, '').trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase(); }
function teamHelmet(t, o) { return helmet(teamKit(t), Object.assign({ logo: t.avatar || null, text: teamInitials(t) }, o)); }

/** A player with no photo: shoulders and a helmet in his club's colours. It sits under the photo, which covers it when it loads. */
function playerArt(p) {
  const c = CLUB_KITS[p.team] || ['#8b96a3', '#3b4654'], kit = [c[0], c[1], '#ffffff', dark(c[1]) ? '#e9edf0' : c[1]];
  const jersey = dark(c[0]) ? c[0] : c[1], ink = dark(jersey) ? '#fff' : '#0a1420';
  return h('div.plart', { 'aria-hidden': 'true' },
    h('div.plart-pads', { html: `<svg viewBox="0 0 200 90" preserveAspectRatio="xMidYMax meet"><path d="M10 92C10 52 34 30 72 24L128 24C166 30 190 52 190 92Z" fill="${jersey}" stroke="#0a1420" stroke-width="4"/><path d="M27 92C27 70 32 56 42 44M173 92C173 70 168 56 158 44" fill="none" stroke="${kit[1] === jersey ? '#fff' : kit[1]}" stroke-width="8"/><path d="M74 24C82 40 118 40 126 24" fill="#0a1420" opacity=".35"/><text x="100" y="80" text-anchor="middle" font-size="34" fill="${ink}" class="hm-txt">${esc(p.pos || '')}</text></svg>` }),
    helmet(kit));
}

/* ---- a team as a trading card ---- */
function teamTradingCard(t, o) {
  o = o || {};
  const kit = teamKit(t), rec = `${t.wins}-${t.losses}${t.ties ? '-' + t.ties : ''}`;
  const el = h('div.tcd' + (o.flip ? '.r' : '') + (o.cls ? '.' + o.cls : ''), {
    tabindex: 0, role: 'button', 'aria-label': t.name + ', ' + rec + ': open the roster',
    onclick: () => { RosterUI.team = t.rosterId; goView('roster'); },
    onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); RosterUI.team = t.rosterId; goView('roster'); } }
  },
    h('div.tcd-in',
      h('div.tcd-art', teamHelmet(t, { flip: o.flip }), o.badge ? h('span.tcd-badge', o.badge) : null),
      h('div.tcd-name', { title: t.name + ' · ' + t.owner }, t.name),
      h('div.tcd-meta', o.meta || (S.gamesPlayed ? rec + ' · ' + ord(t.powerRank) + ' in power' : ord(t.powerRank) + ' in power'))));
  el.style.setProperty('--kit', kit[0]); el.style.setProperty('--kit2', kit[1]); el.style.setProperty('--kitink', dark(kit[0]) ? '#fff' : '#0a1420');
  return el;
}

/* ---- the field ----
   Win odds as a ball on a field: the left team drives left to right, so the further right the ball, the surer the left team
   is of winning. The two percentages are written beside it wherever it is used. */
const BALL_SVG = '<svg viewBox="0 0 40 26" aria-hidden="true"><path d="M2 13C8 3 32 3 38 13C32 23 8 23 2 13Z" fill="#8a4a22" stroke="#2c1408" stroke-width="1.800"/><path d="M8.500 7.200V18.800M31.500 7.200V18.800" stroke="#fff" stroke-width="2.200"/><path d="M13.500 13H26.500M16.500 10.400V15.600M20 10.400V15.600M23.500 10.400V15.600" stroke="#fff" stroke-width="1.700" stroke-linecap="round"/></svg>';
function oddsField(p, a, b, o) {
  o = o || {};
  const el = h('div.fieldodds' + (o.cls ? '.' + o.cls : ''), { role: 'img', 'aria-label': pct(p, 0) + ' to ' + pct(1 - p, 0) },
    h('i.ez.l'), h('div.turf', h('i.gain', { style: { width: (p * 100) + '%' } }), h('i.ball', { style: { left: clamp(p * 100, 2, 98) + '%' }, html: BALL_SVG })), h('i.ez.r'));
  el.style.setProperty('--ca', a); el.style.setProperty('--cb', b);
  return el;
}
function kitOdds(p, A, B, o) { return oddsField(p, teamKit(A)[0], teamKit(B)[0], o); }

/* ---- the stadium: sky, two banks of lights and the grass, behind whatever stands on it ---- */
const LIGHTS_SVG = (() => {
  let lamps = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) lamps += `<circle cx="${20 + c * 20}" cy="${18 + r * 18}" r="7.200" fill="#fff8df"/><circle cx="${20 + c * 20}" cy="${18 + r * 18}" r="4" fill="#fff"/>`;
  return `<svg viewBox="0 0 120 240" aria-hidden="true"><path d="M54 62L50 240H70L66 62Z" fill="#0a1522"/><path d="M50 118H70M51 158H69M50 198H70" stroke="#22364d" stroke-width="3"/><rect x="6" y="4" width="108" height="64" rx="7" fill="#0a1522" stroke="#2c435c" stroke-width="2.500"/>${lamps}</svg>`;
})();
function stadium(o) {
  o = o || {};
  return h('div.stadium', { 'aria-hidden': 'true' }, h('i.beam.l'), h('i.beam.r'), h('div.tower.l', { html: LIGHTS_SVG }), h('div.tower.r', { html: LIGHTS_SVG }), o.grass === false ? null : h('div.grass'));
}
