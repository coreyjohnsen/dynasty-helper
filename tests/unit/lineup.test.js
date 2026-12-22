'use strict';
const test = require('node:test'), assert = require('node:assert');
const { S, optimalLineup, SLOT_ELIG } = require('../support/scripts')(['sim-kernel.js', 'core.js', 'values.js', 'demo.js', 'league.js'], ['S', 'optimalLineup', 'SLOT_ELIG']);

/** The best total there is, by trying everything. */
function bruteForce(players, slots) {
  const go = (i, used) => {
    if (i === slots.length) return 0;
    let best = go(i + 1, used);
    players.forEach((p, j) => { if (!(used & (1 << j)) && (SLOT_ELIG[slots[i]] || [slots[i]]).includes(p.pos)) best = Math.max(best, p.ppg + go(i + 1, used | (1 << j))); });
    return best;
  };
  return go(0, 0);
}
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

for (const slots of [
  ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], ['RB', 'WR', 'WRRB_FLEX', 'REC_FLEX'], ['RB', 'WR', 'WRRB_FLEX', 'REC_FLEX', 'FLEX', 'SUPER_FLEX']
]) test('the best lineup really is the best: ' + slots.join(' '), () => {
  S.cfg = { rosterPositions: slots.concat(['BN', 'BN', 'BN']) };
  for (let n = 0; n < 150; n++) {
    const players = Array.from({ length: 9 }, (_, i) => ({ id: String(i), pos: ['QB', 'RB', 'WR', 'TE'][Math.floor(rnd() * 4)], ppg: Math.round(rnd() * 200) / 10 }));
    const got = optimalLineup(players, 'ppg'), ids = got.filter(x => x.player).map(x => x.player.id);
    assert.equal(new Set(ids).size, ids.length, 'nobody is used twice');
    got.forEach(x => x.player && assert.ok((SLOT_ELIG[x.slot] || [x.slot]).includes(x.player.pos)));
    assert.ok(Math.abs(got.reduce((a, x) => a + (x.player ? x.player.ppg : 0), 0) - bruteForce(players, slots)) < 1e-6);
  }
});
test('limiting it to some slots leaves the league\'s own slots alone', () => {
  S.cfg = { rosterPositions: ['QB', 'RB', 'BN'] };
  const ps = [{ id: '1', pos: 'QB', ppg: 5 }, { id: '2', pos: 'RB', ppg: 4 }];
  assert.equal(optimalLineup(ps, 'ppg', ['RB']).length, 1);
  assert.equal(optimalLineup(ps, 'ppg').length, 2);
});
