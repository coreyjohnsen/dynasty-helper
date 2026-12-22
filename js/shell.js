"use strict";
/* ================= app shell ================= */
/* Line icons, one 24×24 grid, drawn as strokes so they take the colour of
   whatever they sit in. Inline rather than fetched: the app is one file. */
const ICON = {
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  cup: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v3M8 20h8M9.500 17h5l.5 3h-6z"/>',
  home: '<path d="M3.5 11.2 12 4l8.5 7.2"/><path d="M5.5 9.8V19a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.8"/><path d="M10 20v-5.5h4V20"/>',
  week: '<path d="M3 12h4l2.6-7 4.8 14 2.6-7H21"/>',
  roster: '<circle cx="9" cy="8" r="3.4"/><path d="M2.8 19.5c.4-3.3 2.9-5.2 6.2-5.2s5.8 1.9 6.2 5.2"/><circle cx="17.3" cy="9" r="2.5"/><path d="M17.6 14.3c2.2.2 3.8 1.7 4.1 4.2"/>',
  players: '<path d="m12 3.4 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17.1l-5.4 3 1.1-6.1L3.2 9.8l6.1-.8z"/>',
  lineup: '<path d="M8 4.5v15M8 4.5 4.7 7.8M8 4.5l3.3 3.3"/><path d="M16 19.5v-15M16 19.5l-3.3-3.3M16 19.5l3.3-3.3"/>',
  trade: '<path d="M12 4v16M7 20h10M5.5 7.5h13"/><path d="m5.5 7.5-2.8 6.2a3.2 3.2 0 0 0 5.6 0z"/><path d="m18.5 7.5-2.8 6.2a3.2 3.2 0 0 0 5.6 0z"/>',
  finder: '<circle cx="11" cy="11" r="6.6"/><path d="m20.3 20.3-4.6-4.6"/><path d="M8.6 11h4.8M11 8.6v4.8"/>',
  trades: '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.6"/><path d="M4 4v4.6h4.6"/><path d="M12 8v4.4l3 1.8"/>',
  h2h: '<rect x="3.2" y="4.5" width="7.6" height="15" rx="2.2"/><rect x="13.2" y="4.5" width="7.6" height="15" rx="2.2"/><path d="M6 9h2M16 9h2M6 13h2M16 13h2"/>',
  power: '<path d="M7.5 4h9v5.2a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6H4.4a3 3 0 0 0 3.3 4.4M16.5 6h3.1a3 3 0 0 1-3.3 4.4"/><path d="M12 13.8V18M8.5 20.2h7"/>',
  standings: '<path d="M5.5 20V11M12 20V4.5M18.5 20v-6.5"/>',
  scout: '<circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="2.6"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  sim: '<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="4.4"/><circle cx="8.8" cy="8.8" r="1.1" fill="currentColor"/><circle cx="15.2" cy="8.8" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="8.8" cy="15.2" r="1.1" fill="currentColor"/><circle cx="15.2" cy="15.2" r="1.1" fill="currentColor"/>',
  draft: '<rect x="3.6" y="3.6" width="7.2" height="7.2" rx="1.8"/><rect x="13.2" y="3.6" width="7.2" height="7.2" rx="1.8"/><rect x="3.6" y="13.2" width="7.2" height="7.2" rx="1.8"/><rect x="13.2" y="13.2" width="7.2" height="7.2" rx="1.8"/>',
  stock: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  more: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  chevup: '<path d="m6 15 6-6 6 6"/>',
  flask: '<path d="M9.2 3.5h5.6M10 3.5v5.7L4.7 18.3A1.6 1.6 0 0 0 6.1 20.7h11.8a1.6 1.6 0 0 0 1.4-2.4L14 9.2V3.5"/><path d="M7.6 14.5h8.8"/>',
  sliders: '<path d="M4 7h8.5M17 7h3M4 17h3M11.5 17H20"/><circle cx="14.8" cy="7" r="2.2"/><circle cx="9.2" cy="17" r="2.2"/>',
  refresh: '<path d="M20 11.5A8 8 0 0 0 5.6 7.2L4 9"/><path d="M4 4.5V9h4.5"/><path d="M4 12.5a8 8 0 0 0 14.4 4.3L20 15"/><path d="M20 19.5V15h-4.5"/>',
  swap: '<path d="M4 8h14l-3.4-3.4M20 16H6l3.4 3.4"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5v4h4"/><path d="M12 7.5V12l3 2"/>',
  leagues: '<path d="m12 3.5-8.5 4.6L12 12.7l8.5-4.6z"/><path d="m3.5 12.2 8.5 4.6 8.5-4.6"/><path d="m3.5 16.2 8.5 4.6 8.5-4.6"/>',
  share: '<path d="M12 15V4M8 7.5 12 3.5l4 4"/><path d="M5 12v6.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V12"/>'
};
/* a small GitHub mark that links to the repository */
const REPO_URL = 'https://github.com/coreyjohnsen/dynasty-helper';
const GH_MARK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
function ghLink() {
  return h('a.ghlink', { href: REPO_URL, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Fantasy Lab on GitHub', title: 'View the source on GitHub', html: GH_MARK });
}
function ico(name) {
  return h('span.ic', { html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[name] || '') + '</svg>' });
}
/* the mark: a football drawn as five bars of a chart */
const MARK_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><clipPath id="flball"><path d="M2 32C14 10 50 10 62 32C50 54 14 54 2 32Z"/></clipPath></defs><g clip-path="url(#flball)" fill="currentColor"><path d="M0 0h11v64H0zM14 0h10v64H14zM27 0h10v24H27zM27 40h10v24H27zM40 0h10v64H40zM53 0h11v64H53z"/></g><path d="M27 29h10v6H27z" fill="currentColor"/></svg>';

/* Every page, in five sections. The first page of a section is where its name in the bar leads; the others are the tabs
   under it. Each has its own address, and links made before the pages were grouped still open. */
const SECTIONS = [
  { k: 'home', label: 'Week' }, { k: 'roster', label: 'Teams' }, { k: 'players', label: 'Players' }, { k: 'trade', label: 'Trade' }, { k: 'standings', label: 'League' }
];
const VIEWS = [
  { k: 'home', sec: 'home', label: 'Your Week', tab: 'Your week' },
  { k: 'week', sec: 'home', label: 'All Games', tab: 'All games' },
  { k: 'lineup', sec: 'home', label: 'Start / Sit', tab: 'Start / Sit' },
  { k: 'roster', sec: 'roster', label: 'Rosters', tab: 'Rosters' },
  { k: 'h2h', sec: 'roster', label: 'Compare Teams', tab: 'Compare' },
  { k: 'scout', sec: 'roster', label: 'Team Needs', tab: 'Team needs' },
  { k: 'players', sec: 'players', label: 'Players', tab: 'Rankings' },
  { k: 'stock', sec: 'players', label: 'Value History', tab: 'Value history' },
  { k: 'trade', sec: 'trade', label: 'Build a Trade', tab: 'Build' },
  { k: 'finder', sec: 'trade', label: 'Find Trades', tab: 'Find trades' },
  { k: 'hypo', sec: 'trade', label: 'What If', tab: 'What if' },
  { k: 'trades', sec: 'trade', label: 'Past Trades', tab: 'Past trades' },
  { k: 'standings', sec: 'standings', label: 'Standings', tab: 'Standings' },
  { k: 'power', sec: 'standings', label: 'Power Rankings', tab: 'Power rankings' },
  { k: 'sim', sec: 'standings', label: 'Simulator', tab: 'Simulator' },
  { k: 'draft', sec: 'standings', label: 'Draft Board', tab: 'Draft' },
  { k: 'history', sec: 'standings', label: 'League History', tab: 'History' },
  { k: 'myleagues', sec: 'standings', label: 'My Leagues', tab: 'My leagues' }
];
/* pages that draw their own full-width top instead of a title */
const BLEED = ['home', 'roster', 'players', 'trade', 'standings', 'player', 'h2h'];
const PAGE_KEYS = VIEWS.map(v => v.k).concat('player');
/** The section a page belongs to. A player's own page sits under Players. */
function navOf(k) { const v = VIEWS.find(x => x.k === k); return k === 'player' ? 'players' : v ? v.sec : null; }
/** The pages inside the current section. */
function subNav(k) {
  return h('div.subbar', h('nav.subnav', { 'aria-label': 'Pages in this section' }, VIEWS.filter(v => v.sec === navOf(k)).map(v =>
    h('button' + (v.k === k ? '.on' : ''), { 'aria-current': v.k === k ? 'page' : null, title: blurbFor(v.k), onclick: () => go(v.k) }, v.tab,
      v.k === 'hypo' && HYP.on ? h('span.navdot', { title: hypCount() + ' change' + (hypCount() === 1 ? '' : 's') + ' in effect' }, hypCount()) : null))));
}
function setTheme(t) {
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  LS.set('theme', t);
  applyLook(); updateThemeColor();
}
/** Keep the browser's address-bar / status-bar colour the same as the bar across the top of the app. */
function updateThemeColor() {
  if (typeof document === 'undefined') return;
  try {
    // the browser's own chrome cannot be handed an color-mix() colour, so a canvas turns whatever the stylesheet says into plain rgb
    const probe = h('i', { style: { color: 'var(--bar)', display: 'none' } }); document.body.appendChild(probe);
    const cx = document.createElement('canvas').getContext('2d'); cx.fillStyle = getComputedStyle(probe).color; probe.remove(); cx.fillRect(0, 0, 1, 1);
    const [r, g, b] = cx.getImageData(0, 0, 1, 1).data;
    let m = document.querySelector('meta[name="theme-color"]:not([media])');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.insertBefore(m, document.head.firstChild); }
    m.content = `rgb(${r}, ${g}, ${b})`;
  } catch (e) { /* the media-matched fallbacks stay */ }
}
if (typeof matchMedia === 'function') { try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyLook(); updateThemeColor(); if (S.league) render(); }); } catch (e) { } }
function currentTheme() { return LS.get('theme', 'system'); }
/* The site's own colour: your team's unless one is picked. It fills the main button and marks your team in every list.
   The keys are the ones earlier versions saved, so 'indigo' is the default. */
const ACCENTS = [
  { k: 'indigo', label: 'Your team', a: null },
  { k: 'blue', label: 'Blue', a: '#1f5fae' },
  { k: 'teal', label: 'Teal', a: '#0b7e86' },
  { k: 'green', label: 'Green', a: '#14724a' },
  { k: 'orange', label: 'Orange', a: '#d9591f' },
  { k: 'rose', label: 'Red', a: '#b3202c' },
  { k: 'graphite', label: 'Grey', a: '#3b4550' }
];
function currentAccent() { const a = LS.get('accent', 'indigo'); return ACCENTS.some(x => x.k === a) ? a : 'indigo'; }
function setAccent(k) { LS.set('accent', ACCENTS.some(x => x.k === k) ? k : 'indigo'); applyLook(); }

/* One menu for everything that changes how the app looks rather than what it
   says. It survives a render so a click inside it does not close it, and one
   document-level listener closes it on the next click elsewhere. */
let settingsOpen = false;
let _settingsBound = false;
function settingsMenu() {
  if (!_settingsBound && typeof document !== 'undefined') {
    _settingsBound = true;
    document.addEventListener('click', (e) => {
      if (!settingsOpen) return;
      if (e.target.closest && e.target.closest('.menuwrap')) return;
      settingsOpen = false; render();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && settingsOpen) { settingsOpen = false; render(); } });
  }
  const group = (label, control, note) => h('div',
    h('div.mlbl', label), control, note ? h('div.mnote', note) : null);
  const panel = h('div.menupanel',
    designGroup(group),
    group('View',
      segmented([{ k: 'simple', label: 'Default' }, { k: 'full', label: 'Detailed' }], S.ui,
        m => { setUiMode(m); render(); }),
      S.ui === 'simple'
        ? 'The numbers that matter.'
        : 'Adds more columns, tables and charts to every page.'),
    group('Theme',
      segmented([{ k: 'system', label: 'Auto' }, { k: 'light', label: 'Light' }, { k: 'dark', label: 'Dark' }],
        currentTheme(), t => { setTheme(t); render(); })),
    group('Name teams by',
      segmented([{ k: 'user', label: 'Username' }, { k: 'team', label: 'Team name' }], S.names,
        m => { setNameMode(m); render(); }),
      useUsernames()
        ? 'Sleeper handles, everywhere. Team names show underneath.'
        : 'Team names, everywhere. Usernames show underneath.'),
    group('Colour',
      h('div.swatches', { role: 'radiogroup', 'aria-label': 'Colour' }, ACCENTS.map(a =>
        h('button.swatch' + (currentAccent() === a.k ? '.on' : ''), {
          title: a.label, 'aria-label': a.label, role: 'radio', 'aria-checked': currentAccent() === a.k ? 'true' : 'false',
          style: { background: a.a || (S.league && S.teamById[S.myRosterId] ? teamKit(S.teamById[S.myRosterId])[0] : '#1f5fae') },
          onclick: () => { setAccent(a.k); render(); }
        }))),
      (ACCENTS.find(a => a.k === currentAccent()) || ACCENTS[0]).label + (currentAccent() === 'indigo' ? '\'s colour marks your rows and the main buttons.' : ' marks your rows and the main buttons.')),
    S.league && S.teams && S.teams.length ? group('Your team',
      h('select', { 'aria-label': 'Your team', onchange: e => { setMyTeam(+e.target.value); settingsOpen = false; render(); } },
        S.teams.slice().sort((a, b) => a.name.localeCompare(b.name)).map(t => h('option', { value: t.rosterId, selected: t.rosterId === S.myRosterId }, t.name + (t.owner && t.owner !== t.name ? ' · ' + t.owner : '')))),
      LS.get('me', null) ? 'Every page reads from this team. Opening another league finds the same Sleeper account there.'
        : 'Pick yours: the league was opened by its ID, so the app could not tell which team you are.') : null,
    S.league && isDynasty() ? group('Player values',
      segmented([{ k: 'fc', label: 'FantasyCalc' }, { k: 'blend', label: 'Blend' }], valueSource(), v => { LS.set('valsrc', v); settingsOpen = false; reloadSameLeague(); }),
      valueSource() === 'blend'
        ? (S.dpVals ? 'An even blend of FantasyCalc and DynastyProcess dynasty values (' + (S.dpMatched || 0) + ' players matched' + (S.dpVals.at ? ', DynastyProcess as of ' + S.dpVals.at : '') + '). Picks stay FantasyCalc\'s.'
          : 'DynastyProcess could not be reached, so values are FantasyCalc\'s alone for now.')
        : 'FantasyCalc\'s dynasty values. Blend averages them with DynastyProcess\'s, a second market read.') : null,
    S.league ? group('League type',
      segmented([{ k: 'auto', label: 'Auto' }, { k: 'dynasty', label: 'Dynasty' }, { k: 'redraft', label: 'Redraft' }],
        leagueTypeChoice(), m => { setLeagueType(m); render(); }),
      (leagueTypeChoice() === 'auto' ? 'Sleeper says ' + S.detected + '. ' : 'Overriding Sleeper, which says ' + S.detected + '. ')
      + (isDynasty()
        ? 'Players are priced at dynasty value; future projections, ageing and pick capital are all in play.'
        : 'Players are priced at redraft value. No future projections, no ageing, no pick capital. Nothing carries to next year.')) : null,
    S.league ? group('Injury return dates',
      segmented([{ k: true, label: 'On' }, { k: false, label: 'Off' }], INJ.enabled(), v => { setInjuryEstimates(v); render(); }),
      injFeedLine()) : null,
    h('hr'),
    h('button.btn', { onclick: () => { settingsOpen = false; hardRefresh(); } }, ico('refresh'), 'Refresh data'),
    h('button.btn', {
      onclick: () => { settingsOpen = false; leaveLeague(); }
    }, ico('swap'), 'Change league'));
  return h('div.menuwrap',
    h('button.btn' + (settingsOpen ? '.pri' : ''), {
      title: 'Settings', 'aria-label': 'Settings', 'aria-expanded': settingsOpen ? 'true' : 'false',
      onclick: () => { settingsOpen = !settingsOpen; shareOpen = false; render(); }
    }, ico('sliders'), h('span.bl', 'Settings')),
    settingsOpen ? panel : null);
}

let _lastView = null;
let _lastTracked = null;
function go(view) { S.view = view; render(); window.scrollTo(0, 0); }

function render() {
  if (_lastView !== S.view) shutMan();
  applyLook();
  const leaveY = window.scrollY || 0, focusAt = focusMark();
  // Redrawing the page you are already on (opening a row, a filter, "show more") should leave you where you were: on a phone
  // the browser drops the scroll to the top the moment the page is emptied. A change of page, or a deliberate scrollTo(0, 0) after the
  // render, still goes to the top.
  const keepY = _lastView === S.view ? (window.scrollY || 0) : 0;
  const app = $('#app');
  clear(app);
  // one count per page visited (the start screen counts too, so visits that never load a league show up)
  const seen = S.league ? S.view : 'start';
  if (seen !== _lastTracked) {
    _lastTracked = seen;
    const pv = VIEWS.find(v => v.k === seen);
    track('/' + seen, pv ? pv.label : seen === 'player' ? 'Player' : 'Start');
  }
  document.title = pageTitle();
  if (!S.league) { shareForget(); return app.appendChild(splash()); }
  const here = navOf(S.view);
  const secs = (cls) => SECTIONS.map(x => h('button' + cls, { 'aria-current': here === x.k ? (S.view === x.k ? 'page' : 'true') : null, onclick: () => { if (x.k === 'roster' && S.myRosterId) RosterUI.team = S.myRosterId; go(x.k); } }, x.label));
  const cfg = S.cfg;
  const fmtStr = `${cfg.superflex ? 'Superflex' : '1QB'} · ${cfg.actualTeams} teams · ${cfg.ppr === 1 ? 'PPR' : cfg.ppr === 0.5 ? 'Half-PPR' : 'Standard'}`;
  const top = h('header.topbar',
    h('button.brand', { type: 'button', title: S.league.name + ' · ' + fmtStr + ' · ' + S.season, onclick: () => go('home') },
      h('span.mark', { html: MARK_SVG }), h('span', h('b', S.league.name), h('small', phaseLine() + ' · ' + S.season))),
    h('nav.topnav', { 'aria-label': 'Sections' }, secs('')),
    h('div.tools',
      navigator.onLine === false ? h('span.live.idle', { title: 'No connection: showing the league as this browser last saw it' }, h('i'), 'Offline') : null,
      demoOn() ? h('span.tag.demotag', { title: 'Invented managers and results, real players at today\'s prices' }, 'Demo') : null,
      statusPill(), shareMenu(), settingsMenu()));
  const entering = _lastView !== S.view; _lastView = S.view;
  const content = h('main.content' + (BLEED.includes(S.view) ? '.bleed' : '') + (entering ? '.enter' : ''));
  const V = {
    home: viewHome, week: viewWeek, players: viewPlayers, roster: viewRoster, lineup: viewLineup, trade: viewTrade, finder: viewFinder, trades: viewTrades,
    h2h: viewH2H, power: viewPower, standings: viewStandings, scout: viewScout, sim: viewSim,
    draft: viewDraft, stock: viewStock, hypo: viewHypo, player: viewPlayer, history: viewHistory, myleagues: viewMyLeagues
  }[S.view];
  try {
    const pv = VIEWS.find(v => v.k === S.view);
    if (pv && !BLEED.includes(S.view)) content.appendChild(h('div.pagehead', h('h2', pv.label)));
    const hbar = hypBanner(S.view);
    if (hbar) content.appendChild(hbar);
    content.appendChild(V());
  }
  catch (e) { console.error(e); content.classList.remove('bleed'); content.appendChild(card('Something broke in this view', null, h('div', h('p.sec', String(e && e.message || e)), h('pre.tiny.muted', { style: { whiteSpace: 'pre-wrap' } }, String(e && e.stack || ''))))); }
  app.appendChild(h('div.shell', top, subNav(S.view), content,
    h('footer.foot',
      h('span', { title: 'Values from ' + valueSourceName() }, 'Values: ' + (usingBlend() ? 'FantasyCalc and DynastyProcess' : 'FantasyCalc') + ', ' + whenWord(S.valuesAt)),
      h('span', (demoOn() ? 'Demo league, made up' : 'League: Sleeper') + ', ' + whenWord(S.loadedAt)), h('span', fmtStr), ghLink())));
  app.appendChild(h('nav.tabbar', { 'aria-label': 'Sections' }, secs('.tab')));
  shareSyncUrl(leaveY);
  if (keepY > 0) window.scrollTo(0, keepY);
  focusBack(focusAt);
}
/* ---- keeping your place on the keyboard ----
   Every click redraws the page, which throws away the element that had focus. Before a redraw this notes which control it
   was (its own key, or its words and its place in the page); afterwards the same control in the new page gets it back. */
const FOCUSABLE = 'button,a[href],input,select,textarea,summary,[tabindex]';
function focusName(e) { return e.tagName + '|' + (e.getAttribute('aria-label') || (e.tagName === 'SELECT' || e.tagName === 'INPUT' ? e.placeholder || '' : e.textContent || '').trim().slice(0, 60)); }
function focusMark() {
  const e = document.activeElement, app = $('#app');
  if (!e || e === document.body || !app || !app.contains(e)) return null;
  const path = []; for (let n = e; n && n !== app; n = n.parentElement) path.unshift(Array.prototype.indexOf.call(n.parentElement.children, n));
  const same = $$(FOCUSABLE, app).filter(x => focusName(x) === focusName(e));
  let sel = null; try { sel = [e.selectionStart, e.selectionEnd]; } catch (er) { }
  return { keep: e.dataset && e.dataset.keep, name: focusName(e), nth: same.indexOf(e), path, tag: e.tagName, sel, view: S.view };
}
function focusBack(m) {
  if (!m || document.activeElement !== document.body) return;       // something already took focus on purpose
  const app = $('#app'); let el = null;
  if (m.keep) el = $$('[data-keep]', app).find(x => x.dataset.keep === m.keep) || null;
  if (!el && !m.keep) {
    const same = $$(FOCUSABLE, app).filter(x => focusName(x) === m.name);
    el = same[Math.min(m.nth, same.length - 1)] || null;
    // the words changed ("Show more" became "Show less"): whatever now stands in the same spot
    if (!el && m.view === S.view) {
      let n = app; for (const i of m.path) { if (!n.children[i]) break; n = n.children[i]; }
      if (n !== app) el = n.matches(FOCUSABLE) ? n : n.querySelector(FOCUSABLE);
    }
  }
  if (!el || el.disabled) return;
  el.focus({ preventScroll: true });
  if (m.sel && m.sel[0] !== null && el.setSelectionRange) { try { el.setSelectionRange(m.sel[0], m.sel[1]); } catch (e) { } }
}
/** What the browser tab says: the page, then the league. */
function pageTitle() {
  if (!S.league) return 'Fantasy Lab';
  const v = VIEWS.find(x => x.k === S.view), p = S.view === 'player' && S.index[PlayerUI.id];
  return [p ? p.name : v ? v.label : null, S.league.name, 'Fantasy Lab'].filter(Boolean).join(' · ');
}
/* Charts are sized for the viewport they were drawn in, so a rotation or a
   resize across the phone/desktop boundary needs a redraw — but only then,
   because re-rendering on every resize tick would fight the user. */
let _wasNarrow = null;
function watchViewport() {
  _wasNarrow = isNarrow();
  let t = null;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const now = isNarrow();
      if (now !== _wasNarrow) { _wasNarrow = now; if (S.league) render(); }
    }, 220);
  });
}
/** Make a team "you": every page's default, and the Sleeper account carried into other leagues. */
function setMyTeam(rid) {
  const t = S.teamById[rid]; if (!t) return;
  S.myRosterId = rid;
  if (t.ownerId && !demoOn()) LS.set('me', String(t.ownerId));
  RosterUI.team = rid; TradeUI.a = rid; TradeUI.aOut = []; TradeUI.result = null; FinderUI.team = rid; FinderUI.results = null;
  if (typeof LineupUI !== 'undefined') LineupUI.team = rid;
  if (typeof H2HUI !== 'undefined') { H2HUI.a = rid; H2HUI.res = null; }
  if (typeof ScoutUI !== 'undefined') ScoutUI.team = rid;
  if (typeof MyLgUI !== 'undefined') MyLgUI.data = null;
  if (typeof HistUI !== 'undefined') HistUI.who = null;
}
/** Back to the start screen, as a page of its own so Back returns to the league. */
function leaveLeague() {
  hypExit();
  S.league = null; S._sched = null; _bootRun++;
  render();
  try { history.pushState(null, '', location.pathname + location.search); } catch (e) { }
}
/** Load the same league again from the network caches, for a setting that changes how it is built. */
async function reloadSameLeague() {
  await bootWithProgress(S.leagueId);
}
/** Everything again from the source: league, values, projections, players, injuries, schedule. Saved copies stay as the fallback. */
async function hardRefresh() {
  _freshAfter = Date.now();
  await bootWithProgress(S.leagueId);
  if (S.league) shareToast(NET.savedAt ? 'No connection: still showing saved data' : 'Data refreshed');
}
/** "2:14 PM" today, "Dec 3" before that. */
function whenWord(t) {
  if (!t) return 'not yet';
  const d = new Date(t), today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/* ================= splash / league picker ================= */
/** Sleeper's league statuses are API tags (`in_season`); this is how they read to a person. */
const LEAGUE_STATUS = { pre_draft: 'Pre-Draft', drafting: 'Drafting', in_season: 'In Season', complete: 'Complete' };
function leagueStatusWord(s) {
  if (!s) return '';
  return LEAGUE_STATUS[s] || String(s).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
function leagueTypeWord(l) { const t = l && l.settings ? l.settings.type : undefined; return t === 2 ? 'Dynasty' : t === 1 ? 'Keeper' : 'Redraft'; }
function splash() {
  DEMO.on = false;                         // whatever is looked up from here is a real league
  const box = h('div.box');
  const status = h('div.tiny.muted.sp-status', { style: { minHeight: '18px' } });
  const bar = h('div.loadbar', h('i'));
  const inp = h('input', { style: { width: '100%' }, value: LS.get('last', '') });
  /* The season to look a username up in. Sleeper starts next year's leagues after the playoffs, so for a while the
     calendar year and the season people are actually playing disagree; Sleeper's own state says which is which. */
  const seasonSel = h('select');
  const fillSeasons = (cur, prev) => {
    clear(seasonSel);
    [cur, prev].filter((y, i, a) => y && a.indexOf(y) === i).forEach(y => seasonSel.appendChild(h('option', { value: y }, y)));
  };
  fillSeasons(String(new Date().getFullYear()), String(new Date().getFullYear() - 1));
  sl('/state/nfl').then(st => {
    if (!st) return;
    const cur = String(st.league_season || st.season || '');
    const prev = String(st.previous_season || (cur ? +cur - 1 : ''));
    if (cur) fillSeasons(cur, prev);
  }).catch(() => { });
  const list = h('div', { style: { display: 'grid', gap: '6px', marginTop: '10px' } });
  const go = h('button.btn.pri', { style: { width: '100%', minHeight: '42px', fontSize: '14px' } }, 'Load league');

  const setStatus = (msg, p) => { status.textContent = msg; $('i', bar).style.width = (p * 100) + '%'; };

  async function submit() {
    const v = inp.value.trim(); if (!v) return;
    go.disabled = true; clear(list); status.innerHTML = '';
    try {
      if (/^\d{6,25}$/.test(v)) { LS.set('last', v); await boot(v, setStatus); return; }
      setStatus('Looking up ' + v + '...', .2);
      const u = await sl('/user/' + encodeURIComponent(v));
      if (!u) throw new Error('No Sleeper user named "' + v + '".');
      // in the off-season the newest year may have no leagues yet; the one before it is where the league still is
      let lgs = null, usedSeason = seasonSel.value;
      const tryOrder = [seasonSel.value].concat($$('option', seasonSel).map(o => o.value).filter(y => y !== seasonSel.value));
      for (const y of tryOrder) {
        const got = await sl(`/user/${u.user_id}/leagues/nfl/${y}`);
        if (got && got.length) { lgs = got; usedSeason = y; break; }
      }
      if (!lgs || !lgs.length) throw new Error('No ' + seasonSel.value + ' NFL leagues found for ' + v + '.');
      S.me = u.user_id; LS.set('me', u.user_id);
      setStatus('Pick a league', 0);
      clear(list).appendChild(h('div.tiny.muted', { style: { marginTop: '4px' } }, lgs.length + ' league' + (lgs.length > 1 ? 's' : '') + ' for ' + (u.display_name || v) + (usedSeason !== seasonSel.value ? ' (' + usedSeason + ' season)' : '')));
      lgs.forEach(l => list.appendChild(h('button.btn.lgpick', {
        onclick: async () => { LS.set('last', l.league_id); go.disabled = true; clear(list); await boot(l.league_id, setStatus); }
      },
        h('div', { style: { fontWeight: '620' } }, l.name),
        h('div.tiny.muted', `${l.total_rosters} teams · ${leagueTypeWord(l)} · ${leagueStatusWord(l.status)}`))));
      go.disabled = false;
    } catch (e) {
      go.disabled = false;
      clear(status).appendChild(h('span', { style: { color: 'var(--bad-text)', fontWeight: '600' } }, String(e.message || e)));
      $('i', bar).style.width = '0';
    }
  }
  go.addEventListener('click', submit);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });

  box.appendChild(card(null, null, h('div', { style: { display: 'grid', gap: '16px' } },
    h('div', h('h2.sp-title', 'Load your league'),
      h('div.tiny.muted', 'Public Sleeper data. No sign-in needed.')),
    h('div', { style: { display: 'grid', gap: '12px' } },
      h('label.fld', 'Sleeper username or league ID', inp),
      h('label.fld', 'Season (only used for username lookup)', seasonSel)),
    go, bar, status, list,
    h('div.sp-demo', h('span.tiny.muted', 'No league to hand?'),
      h('button.btn.sm', { type: 'button', onclick: () => { track('demo-opened', 'Demo league opened', true); bootWithProgress(DEMO_ID); } }, ico('flask'), 'Try the demo league')),
    h('div.tiny.muted', { style: { borderTop: '1px solid var(--border)', paddingTop: '14px', lineHeight: '1.55' } },
      'The league ID is the long number in your league URL: sleeper.com/leagues/', h('b', '1234567890123456789'), '/team. Your league data stays in this browser. The site only counts anonymous page visits. ', designLink())
  )));
  // five well-known faces, each on a club's colour; one that will not load leaves the colour
  const faces = [['4984', 'BUF'], ['7564', 'CIN'], ['9509', 'ATL'], ['6794', 'MIN'], ['4034', 'SF']];
  return h('div.splash',
    h('div.sp-art',
      h('div.sp-logo', h('span.mark', { html: MARK_SVG }), h('b', 'Fantasy Lab')),
      h('h1', 'Win your fantasy league'),
      h('p', 'Live win odds, trades priced for both sides, and thousands of simulated seasons for any Sleeper league.'),
      h('div.sp-faces', { 'aria-hidden': 'true' }, faces.map(([id, team]) => el('span', { style: { '--c': clubColor({ team }) } }, cutout({ id, name: '', team }))))),
    h('div.sp-form', box, ghLink()));
}

