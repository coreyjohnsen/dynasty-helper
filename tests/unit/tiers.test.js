'use strict';
const test = require('node:test'), assert = require('node:assert');
const { S, ssCallSure, ssCallErr, callTier, starHeld, starRanks, STAR_HOLD, optimalLineup, seasonForm, WSTATS } = require('../support/scripts')(
  ['sim-kernel.js', 'core.js', 'values.js', 'league.js', 'lineup-sim.js', 'lineup.js'],
  ['S', 'ssCallSure', 'ssCallErr', 'callTier', 'starHeld', 'starRanks', 'STAR_HOLD', 'optimalLineup', 'seasonForm', 'WSTATS']);
const err = (sleeper, espn) => ssCallErr({ per: { sleeper, espn } });
const tier = (a, b) => callTier(ssCallSure(a, err(a, a), b, err(b, b)), false);

test('a clear gap in the projections is never called uncertain, and a tie always is', () => {
  assert.equal(tier(16, 9), 'must'); assert.equal(tier(14, 11), 'strong'); assert.equal(tier(12, 10.5), 'lean'); assert.equal(tier(12, 11.8), 'toss');
  assert.ok(Math.abs(ssCallSure(10, 1.5, 10, 1.5) - .5) < 1e-6);
  assert.ok(Math.abs(ssCallSure(12, 1.5, 9, 1.5) + ssCallSure(9, 1.5, 12, 1.5) - 1) < 1e-6);
});
test('two projections that disagree about a player make the call less sure', () => {
  const agree = ssCallSure(13, err(13, 13), 10, err(10, 10)), split = ssCallSure(13, err(17, 9), 10, err(10, 10));
  assert.ok(agree > split && split > .5, agree + ' ' + split);
  // but a wide disagreement does not turn a big gap into a coin flip
  assert.equal(callTier(ssCallSure(20, err(30, 10), 11, err(11, 11)), false), 'strong');
});
test('when the two projections would start different men, the call is a lean at most', () => {
  assert.equal(callTier(.999, false, true), 'lean'); assert.equal(callTier(.9, false, true), 'lean'); assert.equal(callTier(.6, false, true), 'toss');
});
test("ESPN's number for a week is this season's, though last season's comes first in what it sends", () => {
  for (const dir of ['', '../classic/js/']) {
    const X = require('../support/scripts')(['sim-kernel.js', 'core.js', 'values.js', 'league.js', 'lineup-sim.js', 'lineup.js'].map(f => dir + f), ['S', 'espnParse']);
    const line = (seasonId, scoringPeriodId, appliedTotal, statSourceId = 1) => ({ seasonId, scoringPeriodId, appliedTotal, statSourceId, statSplitTypeId: 1 });
    const man = (id, fullName, stats) => ({ id, player: { id, fullName, defaultPositionId: 2, proTeamId: 14, stats } });
    X.S.season = '2026'; X.S.index = {}; X.S.players = { a: { n: 'Al Back', p: 'RB', t: 'LAR' }, b: { n: 'Bo Back', p: 'RB', t: 'LAR' } };
    const got = X.espnParse({ players: [man(1, 'Al Back', [line(2025, 16, 6.4), line(2026, 15, 19.5), line(2026, 16, 3, 0), line(2026, 16, 15.9)]), man(2, 'Bo Back', [line(2025, 16, 12)])] }, 16);
    assert.deepEqual([...got], [['a', 15.9]], dir || 'js');
  }
});
/** Twelve teams starting two backs each: the top six of 24. b1 scores 20 a week, b2 19, and so on. */
const league = () => {
  S.cfg = { rosterPositions: ['RB', 'RB', 'BN', 'BN'] }; S.teams = Array.from({ length: 12 }, () => ({})); S.index = {}; S.matchups = {}; S.lastWeek = 0;
  for (let i = 1; i <= 15; i++) S.index['b' + i] = { id: 'b' + i, pos: 'RB', ppg: 21 - i, posRank: i };
};
test('only the top few at a position are automatic, five to eight of them whatever the league', () => {
  league(); assert.deepEqual([...starRanks(5)], [1, 2, 3, 4, 5, 6].map(i => ['b' + i, i]));
  S.cfg.rosterPositions = ['RB', 'BN']; assert.equal(starRanks(5).size, 5);
  S.cfg.rosterPositions = ['RB', 'RB', 'RB', 'RB', 'BN']; assert.equal(starRanks(5).size, 8);
});
test('one of them starts through a poor projection, but not when someone is far ahead or he is not playing', () => {
  league(); const stars = starRanks(5), men = ['b1', 'b9', 'b10'].map(id => S.index[id]);
  const start = wk => optimalLineup(men, starHeld(p => wk[p.id], stars)).map(x => x.player.id).sort().join();
  assert.equal(start({ b1: 10, b9: 14, b10: 11.5 }), 'b1,b9');
  assert.equal(start({ b1: 10, b9: 14, b10: 10.5 + STAR_HOLD }), 'b10,b9');
  assert.equal(start({ b1: 0, b9: 14, b10: 2 }), 'b10,b9');
});
/** Ten weeks played, every man scoring his number each week unless `scores` says otherwise. */
const season = scores => {
  league(); S.lastWeek = 10;
  for (let w = 1; w <= 10; w++) S.matchups[w] = [{ players_points: Object.fromEntries(Object.values(S.index).map(p => [p.id, scores[p.id] ? scores[p.id](w) : p.ppg])) }];
};
test('the top few are picked on what they have scored this season, whatever they are priced at', () => {
  season({ b12: () => 26, b1: () => 9 }); S.index.b12.posRank = 60; S.index.b1.dv = 11000; S.index.b1.ppgHealthy = 30;
  const top = starRanks(11); assert.equal(top.get('b12'), 1); assert.ok(!top.has('b1'));
});
test('of two men with the same average, the steadier one ranks higher', () => {
  season({ b2: () => 18, b3: w => w % 2 ? 34 : 2 }); S.index.b2.ppg = S.index.b3.ppg = 18; S.cfg.rosterPositions = ['RB', 'BN'];
  const a = seasonForm(S.index.b2, 11), b = seasonForm(S.index.b3, 11);
  assert.equal(a.avg, b.avg); assert.ok(a.score > b.score); assert.deepEqual([a.good, b.good, a.games], [10, 5, 10]);
});
test('a couple of big games are not a season, and one big game does not outweigh what was expected', () => {
  season({ b15: w => w > 7 ? 40 : 0 }); assert.equal(seasonForm(S.index.b15, 11), null); assert.ok(!starRanks(11).has('b15'));
  season({ b15: () => 40 }); S.lastWeek = 1; assert.ok(seasonForm(S.index.b15, 2).score < 13);
});
test('games he played while nobody rostered him count once the stats are in', () => {
  season({}); for (let w = 1; w <= 7; w++) { delete S.matchups[w][0].players_points.b9; } assert.equal(seasonForm(S.index.b9, 11), null);
  for (let w = 1; w <= 7; w++) { WSTATS.pts[w] = { b9: 12 }; WSTATS.state[w] = 'ok'; }
  assert.equal(seasonForm(S.index.b9, 11).games, 10); WSTATS.pts = {}; WSTATS.state = {};
});
test('a man likely to miss the week is not one of them until he is back', () => {
  league(); S.index.b1.inj = { kind: 'weeks', cw: 5, R: 9, s: 1 }; assert.ok(!starRanks(5).has('b1')); assert.ok(starRanks(12).has('b1'));
});
