"use strict";
/* ================= boot ================= */
let _bootRun = 0;
async function boot(leagueId, onStep) {
  const run = ++_bootRun;                  // a newer load wins: an older one that is still going must not draw over it
  try {
    S.busy = true;
    hypClear();
    await loadLeague(leagueId, onStep);
    if (run !== _bootRun) return;
    const me = demoOn() ? 'demo-1' : LS.get('me', null);
    // you are the team you own, or one you co-own (Sleeper lists co-owners apart from the owner)
    if (me) { const t = S.teams.find(t => t.ownerId === me) || S.teams.find(t => (t.coOwners || []).includes(String(me))); if (t) S.myRosterId = t.rosterId; }
    if (!S.myRosterId) S.myRosterId = S.teams[0].rosterId;
    RosterUI.team = S.myRosterId; TradeUI.a = S.myRosterId; FinderUI.team = S.myRosterId;
    // a league that has just loaded lands on the front page; the live week is one
    // click from there, and is called out at the top of it when there is one
    if (S.view === 'roster') S.view = 'home';
    S.busy = false;
    S.sim = null;
    noteVisit();
    track('league-loaded', 'League loaded', true);
    shareApplyPending();
    render();
    // a finished season may already have a successor league; if it does, the pages that mention it can link across
    if (S.phase === 'offseason') findNextLeague().then(n => { if (n && ['home', 'week', 'sim'].includes(S.view)) render(); });
    else autoSeasonOdds();
  } catch (e) {
    if (run !== _bootRun) return;
    S.busy = false; console.error(e);
    // whatever loaded before the failure is half a league, so it is put away and the start screen says what went wrong
    S.league = null; S.sim = null;
    render();
    const box = $('.splash .box .bd');
    if (box) box.appendChild(loadError(e, leagueId));
  }
}
/** What to say, and what to press, when a league did not load. */
function loadError(e, leagueId) {
  const msg = String(e && e.message || e), down = /Failed to fetch|NetworkError|Load failed|HTTP 5|HTTP 429|no values came back/i.test(msg);
  const who = /fantasycalc/i.test(msg) ? 'FantasyCalc, where the trade values come from,' : /sleeper/i.test(msg) ? 'Sleeper' : 'One of the data sources';
  return h('div.loaderr', { role: 'alert' },
    h('b', 'Could not load the league'),
    h('div.tiny.sec', navigator.onLine === false ? 'You appear to be offline.' : down ? who + ' did not answer. This is usually over in a few minutes.' : msg),
    down ? h('div.tiny.muted', msg) : null,
    h('button.btn.sm', { onclick: () => bootWithProgress(leagueId) }, ico('refresh'), 'Try again'));
}
/** Load a league from the start screen, showing how far along it is. */
function bootWithProgress(id) {
  S.league = null; S._sched = null; S.sim = null;
  render();
  const st = $('.splash .sp-status'), bar = $('.splash .loadbar i'), btn = $('.splash .btn.pri');
  if (btn) btn.disabled = true;
  return boot(id, (m, p) => { if (st) st.textContent = m; if (bar) bar.style.width = (p * 100) + '%'; });
}
/* The season odds feed Home, Power Rankings, This Week and the Simulator. Run them once, in the background, as soon as
   the league is on screen, so nobody has to press a button to see them. The pages that show odds redraw when they land,
   unless someone is typing in a box (a redraw would not lose the text, but it would be jarring mid-word). */
const ODDS_VIEWS = ['home', 'week', 'power', 'standings', 'sim'];
function autoSeasonOdds() {
  const lid = S.leagueId;
  setTimeout(() => {
    if (S.leagueId !== lid || S.sim || S._simRun || S.phase === 'offseason') return;
    const startView = S.view;
    runSeasonSim(S.simN, () => {
      if (S.leagueId !== lid || S.view === startView || !ODDS_VIEWS.includes(S.view)) return;   // runSeasonSim redraws its own page
      const ae = document.activeElement;
      if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
      render();
    });
    if (S.view === 'home') render();   // "simulating…" in place of "run the simulator"
  }, 350);
}
/* Offline copies: a service worker keeps the last good answer to every league read and serves it only when the
   network does not answer (sw.js). Not on file://, where browsers do not allow one. */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('../sw.js').catch(e => console.warn('service worker not registered', e)));
}
window.addEventListener('online', () => { if (S.league) render(); });
window.addEventListener('offline', () => { if (S.league) render(); });
setTheme(currentTheme());
setAccent(currentAccent());
setUiMode(LS.get('ui', 'simple'));   // a first visit should meet the calmer view
setNameMode(LS.get('names', 'user')); // people know each other by handle, not by team name
watchViewport();
const _link = shareParse(location.hash);
if (_link) { SHARE.pending = _link; track('share-link-opened', 'Share link opened', true); }
const _last = _link ? _link.league : LS.get('last', null);
window.addEventListener('popstate', shareFollow);
window.addEventListener('hashchange', shareFollow);
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';   // each page is drawn after the browser would have scrolled it
if (_last && /^\d{6,25}$/.test(String(_last))) bootWithProgress(String(_last));
else render();


