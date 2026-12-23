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
const league = () => {
  S.cfg = { rosterPositions: ['RB', 'RB', 'BN', 'BN'] }; S.teams = Array.from({ length: 2 }, () => ({})); S.index = {};
  // two teams starting two each: the best two are stars
  [['ace', 20, 1], ['good', 15, 2], ['fill', 13, 9], ['spot', 11, 60]].forEach(([id, ppg, posRank]) => { S.index[id] = { id, pos: 'RB', ppg, posRank }; });
};
test('a star starts through a poor projection, but not when someone is far ahead or he is not playing', () => {
  league(); const stars = starRanks(5); assert.deepEqual([...stars.keys()], ['ace', 'good']); assert.equal(callTier(.2, true), 'must');
  const start = wk => optimalLineup(Object.values(S.index), starHeld(p => wk[p.id], stars)).map(x => x.player.id).sort().join();
  assert.equal(start({ ace: 10, good: 14, fill: 12, spot: 11.5 }), 'ace,good');
  assert.equal(start({ ace: 10, good: 14, fill: 10.5 + STAR_HOLD, spot: 1 }), 'fill,good');
  assert.equal(start({ ace: 0, good: 14, fill: 2, spot: 1 }), 'fill,good');
});
test('a backup with one big projection is not a star, and nor is a star likely to miss the week', () => {
  league(); S.index.spot.ppg = 25; assert.ok(!starRanks(5).has('spot'));
  league(); S.index.ace.inj = { kind: 'weeks', cw: 5, R: 9, s: 1 }; assert.ok(!starRanks(5).has('ace')); assert.ok(starRanks(12).has('ace'));
});
