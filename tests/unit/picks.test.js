'use strict';
const test = require('node:test'), assert = require('node:assert');
const FILES = ['sim-kernel.js', 'core.js', 'values.js', 'league.js', 'playoffs.js'], NAMES = ['S', 'buildPickCurves', 'pickValueAtSlot', 'pickPricer', 'draftAsItStands', 'computeNextDraft'];
// FantasyCalc's own prices on 23 December 2026: superflex, ten teams, half a point per catch
const PRICES = {
  '2027|1|Early': 5316, '2027|1|Mid': 3500, '2027|1|Late': 2765, '2027|1|Any': 2960, '2027|2|Early': 2279, '2027|2|Mid': 1943, '2027|2|Late': 1627, '2027|2|Any': 1785,
  '2027|3|Early': 1386, '2027|3|Mid': 1197, '2027|3|Late': 1059, '2027|3|Any': 1148, '2027|4|Early': 947, '2027|4|Mid': 852, '2027|4|Late': 789, '2027|4|Any': 832, '2028|1|Any': 2428, '2029|1|Any': 2045
};
const N = 10, slots = Array.from({ length: N }, (_, i) => i + 1), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
/** Ten teams; team 1 has lost the most, team 10 the least. Strength runs the other way when `upside` is set. */
function league(dir, o) {
  const X = require('../support/scripts')(FILES.map(f => dir + f), NAMES), S = X.S, id = i => i + 1;
  const wins = i => Math.round(i * (o.week || 0) / N), str = i => o.upside ? 140 - i * 4 : 100 + i * 4;
  Object.assign(S, {
    season: '2026', leagueId: 'x', phase: o.phase || 'regular', league: { settings: { type: 2, playoff_teams: 6 } }, cfg: Object.assign(S.cfg || {}, { actualTeams: N }), regEnd: 14, lastWeek: o.week || 0,
    drafts: [{ season: '2026', status: 'complete' }], draftMeta: {}, matchups: {}, pickVals: Object.assign({}, PRICES, o.prices), pickCurves: null, draftNext: null, po: o.po || null,
    rosters: slots.map((_, i) => ({ roster_id: id(i), settings: { wins: wins(i), losses: (o.week || 0) - wins(i), fpts: 1000 + i * 10, ppts: 1300 + i * 10 } })),
    teams: slots.map((_, i) => ({ rosterId: id(i), now: str(i), futureRoster: str(i) }))
  });
  X.buildPickCurves(); S.draftNow = X.draftAsItStands();
  return X;
}
for (const dir of ['', '../classic/js/']) {
  const where = dir ? ' (classic)' : '';
  test('every slot has its own price, 1.01 far above the rest and in line with the Early, Mid and Late prices' + where, () => {
    const X = league(dir, { week: 14 }), first = slots.map(s => X.pickValueAtSlot(2027, 1, s, N)), all = [1, 2, 3, 4].flatMap(r => slots.map(s => X.pickValueAtSlot(2027, r, s, N)));
    all.forEach((v, i) => assert.ok(!i || v < all[i - 1], 'pick ' + (i + 1) + ': ' + v + ' after ' + all[i - 1]));
    // on that day's list 6,300 was the 14th most valuable thing to own; the Early price itself was 20th
    assert.ok(first[0] > 6100 && first[0] < 6700, String(first[0])); assert.ok(first[0] - first[1] > first[1] - first[2] && first[1] - first[2] > first[8] - first[9]);
    const fine = (a, b) => mean(Array.from({ length: 200 }, (_, i) => X.pickValueAtSlot(2027, 1, .5 + N * (a + (b - a) * (i + .5) / 200), N)));
    [[0, 5316], [1, 3500], [2, 2765]].forEach(([k, want]) => assert.ok(Math.abs(fine(k / 3, (k + 1) / 3) / want - 1) < .01, k + ': ' + fine(k / 3, (k + 1) / 3)));
  });
  test('once the regular season is over the worst team holds 1.01, whatever its roster is worth' + where, () => {
    const X = league(dir, { week: 14, upside: true }), price = X.pickPricer(null), at = slots.map(i => price({ season: 2027, round: 1, origRosterId: i }));
    assert.deepEqual(at.map(x => x.slot), slots); assert.equal(at[0].value, X.pickValueAtSlot(2027, 1, 1, N)); assert.equal(at[3].value, X.pickValueAtSlot(2027, 1, 4, N));
  });
  test('one team to a slot at any point of a season, and the record counts for more as it goes on' + where, () => {
    let was = 11;
    for (const week of [0, 3, 8, 12]) for (const season of [2027, 2028, 2029]) {
      const X = league(dir, { week, upside: true }), price = X.pickPricer(null), at = slots.map(i => price({ season, round: 1, origRosterId: i }));
      assert.deepEqual(at.map(x => x.slot).sort((a, b) => a - b), slots, week + ' ' + season);
      if (season !== 2027) { assert.ok(at.every(x => !x.named)); continue; }
      assert.ok(week < 8 ? at[0].slotExact < was : at[0].slotExact === 1, week + ': ' + at[0].slotExact); was = at[0].slotExact;
      // from half way on a pick is called by its slot, and then it costs what that slot costs
      at.forEach(x => { assert.equal(x.named, week >= 8); if (x.named) assert.equal(x.value, X.pickValueAtSlot(2027, 1, x.slot, N)); });
    }
  });
  test('a price FantasyCalc gives for an exact slot is used as it is' + where, () => {
    const prices = {}; slots.forEach(s => prices['2027|1|slot' + s] = 7000 - s * 400);
    const X = league(dir, { week: 14, prices });
    assert.equal(X.pickValueAtSlot(2027, 1, 1, N), 6600); assert.equal(X.pickValueAtSlot(2027, 1, 4, N), 5400); assert.equal(X.pickValueAtSlot(2027, 1, 2.5, N), 6000); assert.equal(X.pickValueAtSlot(2027, 1, 12, N), 3000);
  });
}
