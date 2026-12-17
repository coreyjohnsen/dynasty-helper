"use strict";
/* ================= boot ================= */
async function boot(leagueId, onStep) {
  try {
    S.busy = true;
    hypClear();
    await loadLeague(leagueId, onStep);
    const me = LS.get('me', null);
    // you are the team you own, or one you co-own (Sleeper lists co-owners apart from the owner)
    if (me) { const t = S.teams.find(t => t.ownerId === me) || S.teams.find(t => (t.coOwners || []).includes(String(me))); if (t) S.myRosterId = t.rosterId; }
    if (!S.myRosterId) S.myRosterId = S.teams[0].rosterId;
    RosterUI.team = S.myRosterId; TradeUI.a = S.myRosterId; FinderUI.team = S.myRosterId;
    // a league that has just loaded lands on the front page; the live week is one
    // click from there, and is called out at the top of it when there is one
    if (S.view === 'roster') S.view = 'home';
    S.busy = false;
    S.sim = null;
    track('league-loaded', 'League loaded', true);
    shareApplyPending();
    render();
    // a finished season may already have a successor league; if it does, the pages that mention it can link across
    if (S.phase === 'offseason') findNextLeague().then(n => { if (n && ['home', 'week', 'sim'].includes(S.view)) render(); });
    else autoSeasonOdds();
  } catch (e) {
    S.busy = false; console.error(e);
    if (onStep) onStep('', 0);
    const app = $('#app');
    if (!S.league) {
      clear(app); app.appendChild(splash());
      const box = $('.splash .box .bd');
      box.appendChild(h('div', { style: { marginTop: '10px', padding: '9px 11px', border: '1px solid var(--critical)', borderRadius: 'var(--r-sm)', background: 'color-mix(in srgb, var(--critical) 8%, transparent)' } },
        h('b', { style: { color: 'var(--bad-text)' } }, 'Could not load'), h('div.tiny.sec', String(e.message || e)),
        h('div.tiny.muted', { style: { marginTop: '5px' } }, 'If this says "Failed to fetch", the API is unreachable from this page. Check your connection, or open this file directly in a browser rather than inside another app\'s preview pane.')));
    }
  }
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
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('service worker not registered', e)));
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
render();
if (_last && /^\d{6,25}$/.test(String(_last))) {
  const st = $('.splash .sp-status');
  const bar = $('.splash .loadbar i');
  boot(_last, (m, p) => { if (st) st.textContent = m; if (bar) bar.style.width = (p * 100) + '%'; });
}


