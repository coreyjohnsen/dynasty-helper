'use strict';
const test = require('node:test'), assert = require('node:assert');
const { S, ssCallSure, ssCallErr, callTier, starHeld, starRanks, STAR_HOLD, optimalLineup } = require('../support/scripts')(
  ['sim-kernel.js', 'core.js', 'values.js', 'league.js', 'lineup-sim.js', 'lineup.js'],
  ['S', 'ssCallSure', 'ssCallErr', 'callTier', 'starHeld', 'starRanks', 'STAR_HOLD', 'optimalLineup']);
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
/** Twelve teams starting two backs each: the top six of 24. b1 scores 20 a week, b2 19, and so on. */
const league = () => {
  S.cfg = { rosterPositions: ['RB', 'RB', 'BN', 'BN'] }; S.teams = Array.from({ length: 12 }, () => ({})); S.index = {};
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
test('a backup with one big week coming is not one of them, and nor is a man likely to miss the week', () => {
  league(); Object.assign(S.index.b15, { ppg: 25, posRank: 60 }); assert.ok(!starRanks(5).has('b15'));
  league(); S.index.b1.inj = { kind: 'weeks', cw: 5, R: 9, s: 1 }; assert.ok(!starRanks(5).has('b1')); assert.ok(starRanks(12).has('b1'));
});
