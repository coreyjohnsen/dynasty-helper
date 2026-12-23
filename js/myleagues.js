"use strict";
/* ================= my leagues =================
   Every Sleeper league the person you are playing as is in this season, side by side:
   how each one is going, and which players they hold in more than one of them. One
   request per league (its rosters), made only when the page is opened. Values are
   this league's format, so a player's price is the same yardstick in every row. */
const MyLgUI = { data: null, loading: false, err: null, for: null };

async function loadMyLeagues() {
  if (MyLgUI.loading) return;
  const uid = myLeaguesUser(); if (!uid) { MyLgUI.err = 'No Sleeper account is attached to your team.'; return; }
  const key = S.leagueId + '|' + uid;
  MyLgUI.loading = true; MyLgUI.err = null; MyLgUI.for = key;
  try {
    const leagues = (await sl('/user/' + uid + '/leagues/nfl/' + S.season)) || [];
    const rows = await Promise.all(leagues.map(async lg => {
      try {
        const rosters = lg.league_id === S.leagueId ? S.rosters : ((await sl('/league/' + lg.league_id + '/rosters')) || []);
        const mine = rosters.find(r => String(r.owner_id) === uid) || rosters.find(r => (r.co_owners || []).map(String).includes(uid));
        if (!mine) return null;
        const st = mine.settings || {};
        const pf = (r) => ((r.settings || {}).fpts || 0) + ((r.settings || {}).fpts_decimal || 0) / 100;
        const winsOf = (r) => ((r.settings || {}).wins || 0) + 0.5 * ((r.settings || {}).ties || 0);
        const standing = rosters.slice().sort((a, b) => (winsOf(b) - winsOf(a)) || (pf(b) - pf(a))).indexOf(mine) + 1;
        const rp = lg.roster_positions || [];
        return {
          id: lg.league_id, name: lg.name, avatar: lg.avatar ? 'https://sleepercdn.com/avatars/thumbs/' + lg.avatar : null,
          teams: lg.total_rosters || rosters.length, dynasty: (lg.settings || {}).type === 2, keeper: (lg.settings || {}).type === 1,
          sf: rp.includes('SUPER_FLEX') || rp.filter(p => p === 'QB').length > 1, status: lg.status,
          w: st.wins || 0, l: st.losses || 0, t: st.ties || 0, pf: pf(mine), standing,
          players: (mine.players || []).map(String), current: lg.league_id === S.leagueId
        };
      } catch (e) { return null; }
    }));
    if (MyLgUI.for !== key) return;
    MyLgUI.data = rows.filter(Boolean);
  } catch (e) { console.error(e); MyLgUI.err = String(e.message || e); }
  finally { MyLgUI.loading = false; if (S.view === 'myleagues') render(); }
}

/** Whose leagues these are: the Sleeper account you looked up on the start screen, which stays the same from league
 *  to league; failing that, whoever owns the team picked as yours here. Never the other way round, so opening another
 *  league cannot swap the person. */
function myLeaguesUser() {
  const saved = LS.get('me', null);
  if (saved && !demoOn()) return String(saved);
  const me = S.teamById[S.myRosterId];
  return me && me.ownerId ? String(me.ownerId) : null;
}
/** Load another league in place of this one, from the start screen's progress bar. */
function switchLeague(id) {
  // carry the person across, so the next league finds the same account's team (owned or co-owned)
  const uid = myLeaguesUser(); if (uid) LS.set('me', uid);
  LS.set('last', id);
  S.view = 'home'; S.league = null; S._sched = null; S.sim = null;
  try { hypExit(); } catch (e) { }
  render();
  const st = $('.splash .sp-status'), bar = $('.splash .loadbar i');
  boot(id, (m, p) => { if (st) st.textContent = m; if (bar) bar.style.width = (p * 100) + '%'; });
}

function viewMyLeagues() {
  const wrap = h('div.grid');
  const key = S.leagueId + '|' + (myLeaguesUser() || '');
  if (MyLgUI.for !== key) MyLgUI.data = null;
  if (!MyLgUI.data) {
    if (!MyLgUI.loading && !MyLgUI.err) setTimeout(loadMyLeagues, 0);
    wrap.appendChild(card('My leagues', null, MyLgUI.err
      ? h('div.empty', 'Could not list your leagues: ' + MyLgUI.err)
      : h('div.empty', { style: { padding: '30px 18px' } }, h('span.spin'), h('div', { style: { marginTop: '10px' } }, 'Reading your ' + S.season + ' leagues...'))));
    return wrap;
  }
  const L = MyLgUI.data;
  const fmtOf = (r) => [r.dynasty ? 'Dynasty' : r.keeper ? 'Keeper' : 'Redraft', r.sf ? 'Superflex' : '1QB', r.teams + ' teams'].join(' · ');
  const tot = L.reduce((a, r) => ({ w: a.w + r.w, l: a.l + r.l, t: a.t + r.t }), { w: 0, l: 0, t: 0 });

  // ---- exposure: every player you hold, by how many of your leagues he is in ----
  const count = {};
  L.forEach(r => r.players.forEach(id => { (count[id] = count[id] || []).push(r); }));
  const expo = Object.keys(count).map(id => ({ p: ensurePlayer(id), in: count[id] }))
    .filter(x => x.p && x.p.pos !== 'NA')
    .sort((a, b) => (b.in.length - a.in.length) || ((b.p.dv || 0) - (a.p.dv || 0)));
  const multi = expo.filter(x => x.in.length > 1);
  const top = expo.slice().sort((a, b) => ((b.p.dv || 0) * b.in.length) - ((a.p.dv || 0) * a.in.length))[0];

  wrap.appendChild(h('div.grid', { style: { gridTemplateColumns: 'repeat(auto-fit,minmax(min(160px,100%),1fr))' } },
    kpi('Leagues', String(L.length), S.season + ' season on Sleeper'),
    kpi('Combined record', `${tot.w}-${tot.l}${tot.t ? '-' + tot.t : ''}`, tot.w + tot.l + tot.t ? pct((tot.w + 0.5 * tot.t) / (tot.w + tot.l + tot.t), 0) + ' of games won' : 'no games yet'),
    kpi('Players held twice or more', String(multi.length), 'of ' + expo.length + ' you roster in all'),
    top ? kpi('Biggest stake', top.p.name, top.in.length + ' of ' + L.length + ' leagues · ' + kfmt(Math.round((top.p.dv || 0) * top.in.length)) + ' combined') : null));

  wrap.appendChild(card('Your leagues', 'your standing in each one, by record then points',
    table([
      { k: 'name', h: 'League', sort: r => r.name, f: r => h('div', { style: { minWidth: 0 } },
        h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, h('b', r.name), r.current ? h('span.tag', 'open now') : null), h('div.tiny.muted', fmtOf(r))) },
      { k: 'rec', h: 'Record', num: true, sort: r => r.w - r.l, f: r => h('span.mono', `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`) },
      { k: 'st', h: 'Standing', num: true, sort: r => -r.standing, f: r => h('span', ord(r.standing), h('span.tiny.muted', ' of ' + r.teams)) },
      { k: 'pf', prio: 2, h: 'Points', num: true, sort: r => r.pf, f: r => fmt(r.pf, 1) },
      { k: 'go', h: '', f: r => r.current ? null : h('button.btn.sm', { onclick: () => switchLeague(r.id) }, 'Open') }
    ], L, { sortKey: 'st', sortDir: -1 })));

  wrap.appendChild(card('Exposure', 'players on your roster in more than one league · values are this league\'s format, ' + (isDynasty() ? 'dynasty' : 'redraft') + ' prices',
    multi.length ? table([
      { k: 'p', h: 'Player', sort: r => r.p.name, f: r => h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, posPill(r.p.pos), pname(r.p), injuryTag(r.p.injury, r.p)) },
      { k: 'n', h: 'Leagues', num: true, sort: r => r.in.length, f: r => h('b', r.in.length + ' of ' + L.length) },
      { k: 'share', prio: 2, h: 'Share', num: true, sort: r => r.in.length / L.length, f: r => pct(r.in.length / L.length, 0) },
      { k: 'dv', h: 'Value each', num: true, sort: r => r.p.dv || 0, bar: r => (r.p.dv || 0) / Math.max(...multi.map(x => x.p.dv || 0), 1), f: r => kfmt(Math.round(r.p.dv || 0)) },
      { k: 'where', prio: 2, h: 'Where', f: r => h('span.tiny.muted', r.in.map(x => x.name).join(' · ')) }
    ], multi.slice(0, 60), { sortKey: 'n', sortDir: -1 })
      : h('div.empty', L.length < 2 ? 'You are in one league this season, so there is nothing to compare.' : 'No player is on your roster in more than one league.')));
  return wrap;
}
