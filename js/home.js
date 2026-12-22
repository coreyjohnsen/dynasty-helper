"use strict";
/* ================= 14. YOUR WEEK =================
   The landing page. In season it is your own game: the score, both lineups, what to do and who decides it. Before and
   after a season it is your team, and what the last one came to. */
/** One line each, so the menu can say what a page is for rather than repeating its name. */
/** Two of these read differently once there is no next season to rank. */
function blurbFor(k) {
  if (!isDynasty()) {
    if (k === 'power') return 'The league ranked on this season, by projection and by results';
    if (k === 'scout') return 'Who needs what: every roster\'s holes and surpluses right now';
    if (k === 'stock') return 'Redraft value over time, for a player or a whole franchise';
    if (k === 'trade') return 'Price a trade at redraft value and see what it does to the season';
    if (k === 'players') return 'Every player ranked on this season, and the waiver wire';
  }
  return VIEW_BLURB[k] || '';
}
const VIEW_BLURB = {
  home: 'Your game, what to do about it, and who decides it',
  week: 'Live scores, win probability and the game that matters most',
  roster: 'Any roster in full: value, projections and the starting lineup',
  players: 'Every player ranked, the waiver wire, and where the picks fall',
  lineup: 'Who to start this week, with the calls worth thinking about',
  trade: 'Price a trade and see what it does to the season',
  finder: 'Trades that fit both rosters, scanned across the league',
  trades: 'Every completed trade, graded at today\'s market',
  h2h: 'Two teams side by side, this week and as franchises',
  power: 'The league ranked, by projection and by what has happened',
  standings: 'Wins, losses and points scored',
  scout: 'Who needs what: every roster\'s holes and surpluses',
  sim: 'Playoff odds, seeds, and the games with most riding on them',
  draft: 'The draft board, shaded by value against slot par',
  stock: 'Value over time, for a player or a whole franchise',
  hypo: 'Try a trade, a pickup or any roster move and watch every page change',
  history: 'Every champion, all-time records and who has beaten whom',
  myleagues: 'All your leagues this season, and players you hold in more than one'
};

function goView(k) { S.view = k; render(); window.scrollTo(0, 0); }

const HomeUI = { game: null };
function viewHome() {
  const out = h('div.pro'), me = S.teamById[S.myRosterId], wk = S.liveWeek || (['regular', 'playoffs'].includes(S.phase) ? nextWeek() : null);
  const games = wk ? weekGames(wk) : [], mine = me ? games.find(x => x.A.rosterId === me.rosterId) : null;
  if (wk) weekScoresFor(wk);
  const g = games.find(x => x.A.rosterId === HomeUI.game) || mine || (me && S.phase === 'playoffs' ? null : games[0]);
  const todo = todoCard(me), since = sinceCard(me), bracket = S.phase === 'playoffs' ? bracketCard({ title: 'Playoff bracket' }) : null;
  if (g) {
    out.append(matchHero(g, wk));
    const strip = gameStrip(games, g, x => { HomeUI.game = x.A.rosterId; render(); }); if (strip) out.append(strip);
    if (bracket) out.append(el('div.p-pad', bracket));
    out.append(el('div.p-cols', lineupDuel(g, wk), el('aside', g === mine || !mine ? todo : null, decidersOf(g, wk), since)));
    return out;
  }
  // no game of your own: before the season, after it, or out of the playoffs
  const champ = S.po && S.po.real && S.po.champion !== null ? S.teamById[S.po.champion] : null, t = me || champ || tableOrder()[0];
  out.append(teamHero(t, champ === t ? S.season + ' champion' : S.phase === 'offseason' ? 'The ' + S.season + ' season is over' : S.phase === 'playoffs' ? 'The playoffs' : 'Getting ready for ' + S.season), teamFacts(t));
  const strip = gameStrip(games, null, x => { HomeUI.game = x.A.rosterId; render(); }); if (strip) out.append(strip);
  const recap = S.phase === 'offseason' ? seasonRecapCard(me) : null, best = stars(t, 12);
  out.append(el('div.p-pad.grid', recap, bracket, todo, since,
    best.length ? el('section', el('h2', t === me ? 'Your best players' : 'Best players'), manTable(best, { tag: p => t.starterIds.has(p.id) ? el('em', 'starts') : null })) : null));
  return out;
}


/* ================= home: where every team sits on dynasty vs redraft value =================
   Each team is one dot: how much its whole roster would fetch in a dynasty trade
   (players plus draft picks) against what it would fetch in a redraft one. The
   league median on each axis splits the plot into four, and the two corners where
   the axes disagree are the interesting ones — old stars who win now, young talent
   who win later. The four groups are read off position, so the dots stay one colour. */
const VALUE_QUADS = {
  tr: { name: 'Powerhouse', sub: 'strong now and later' },
  tl: { name: 'Win-now', sub: 'strong now, thin future' },
  br: { name: 'Future-loaded', sub: 'young talent and picks' },
  bl: { name: 'Rebuilding', sub: 'light on both' }
};
