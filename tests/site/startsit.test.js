'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, close, reset, devices } = require('../support/browser');
test.after(close); test.beforeEach(reset);
/** Every slot of every team for the weeks still to come. */
const plans = pg => pg.evaluate(() => { const out = []; for (let wk = S.lastPlayed + 1; wk <= S.lastPlayed + 3; wk++) if (wk !== S.liveWeek) S.teams.forEach(t => startSitPlan(t, wk).forEach(s => out.push({ kind: s.kind, star: s.star, split: !!s.split, edge: s.edge, sure: s.sure, rec: s.rec && s.rec.id, alt: s.alt && s.alt.id, wk, t: t.rosterId }))); return out; });

test('every start has a tier that fits its gap, and the stars are always musts', async () => {
  const pg = await open(); await load(pg); const all = await plans(pg); assert.ok(all.length > 50);
  for (const s of all) {
    assert.ok(['must', 'strong', 'lean', 'toss', 'solo'].includes(s.kind), 'a week to come asks for no change: ' + s.kind);
    if (s.star) assert.equal(s.kind, 'must');
    else if (s.edge !== null) { assert.ok(s.edge > -2.01, 'the better projection starts ' + JSON.stringify(s)); if (s.edge > 6 && !s.split) assert.equal(s.kind, 'must'); if (s.edge < .5) assert.equal(s.kind, 'toss'); }
  }
  assert.ok(all.some(s => s.star)); assert.deepEqual(pg.errs, []);
});
test('beside the list the closest call is open; pressing a spot opens that one, and marking him out replaces him', async () => {
  const pg = await open(); await load(pg); await pg.evaluate(() => { LineupUI.week = S.lastPlayed + (S.liveWeek ? 2 : 1); go('lineup'); });
  await pg.waitForSelector('.sl-r'); assert.equal(await pg.locator('.sl-on').count(), 1);
  await pg.locator('.sl-r').first().click(); const name = await pg.locator('.sl-r').first().locator('.p-who b').textContent();
  assert.equal(await pg.locator('aside .sl-h h2').textContent(), name);
  assert.doesNotMatch(await pg.locator('.sl-l').textContent(), /%/);
  await pg.locator('aside .sl-rec .sspc-out').click();
  assert.notEqual(await pg.locator('.sl-r').first().locator('.p-who b').textContent(), name);
  assert.deepEqual(pg.errs, []);
});
test('on a phone the options come up as a sheet that Escape closes, and nothing runs off the side', async () => {
  const pg = await open(devices['iPhone 13']); await load(pg); await pg.evaluate(() => { LineupUI.week = S.lastPlayed + (S.liveWeek ? 2 : 1); go('lineup'); });
  await pg.waitForSelector('.sl-r'); assert.equal(await pg.locator('.ssdrawer').count(), 0);
  await pg.locator('.sl-r').nth(1).click(); await pg.waitForSelector('.ssdrawer .sl-h');
  await pg.keyboard.press('Escape'); assert.equal(await pg.locator('.ssdrawer').count(), 0);
  assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(pg.errs, []);
});
test('two good quarterbacks a point apart are a close call, unless only one of them is among the best at his position', async () => {
  const pg = await open(); await load(pg);
  const out = await pg.evaluate(() => {
    // the numbers from a real week: Sleeper one way, ESPN the other, and the older one priced higher
    const say = { love: [19.3, 17.3, 21.6, 19.1], herb: [18.4, 18.6, 21, 13], ace: [21, 21, 18, 20], fill: [12.2, 11.9, 12.1, 9.6] }, ids = PSRC_LIST.map(x => x.id), order = ['sleeper', 'espn', 'form', 'market'];
    window.psrcRaw = (id, p) => say[p.id] ? say[p.id][order.indexOf(id)] : null; window.onBye = () => false;
    const man = (id, pos) => ({ id, pos, name: id }), love = man('love', 'QB'), herb = man('herb', 'QB'), ace = man('ace', 'RB'), fill = man('fill', 'RB');
    const go2 = (rec, alt, stars) => { const [s] = callSlots([{ slot: 'X', rec, cands: [rec, alt], conf: null, locked: false }], 99, stars); return [s.kind, !!s.split, s.edge > 0]; };
    return { ids, close: go2(love, herb, new Map()), top: go2(love, herb, new Map([['love', 6]])), bothTop: go2(love, herb, new Map([['love', 6], ['herb', 7]])), ace: go2(ace, fill, new Map([['ace', 1]])) };
  });
  assert.deepEqual(out.close, ['toss', true, true]); assert.deepEqual(out.bothTop, ['toss', true, true]);
  assert.deepEqual(out.top, ['must', true, true]); assert.deepEqual(out.ace, ['must', false, true]);
});
test('a man one projection likes best holds the call to a lean even when he is third on the blend', async () => {
  const pg = await open(); await load(pg);
  const out = await pg.evaluate(() => {
    const say = { cole: [12.9, 13.3, 12.5, 12.4], brown: [10.5, 11.4, 8.7, 7.6], corum: [13, 5.8, 17, 12.1] }, order = ['sleeper', 'espn', 'form', 'market'];
    window.psrcRaw = (id, p) => say[p.id] ? say[p.id][order.indexOf(id)] : null; window.onBye = () => false;
    const [cole, brown, corum] = Object.keys(say).map(id => ({ id, pos: 'RB', name: id })), go = cands => { const [s] = callSlots([{ slot: 'RB', rec: cole, cands, conf: null, locked: false }], 99, new Map()); return [s.kind, s.split && s.split.sleeper.id]; };
    return { two: go([cole, brown]), three: go([cole, brown, corum]) };
  });
  assert.deepEqual(out, { two: ['strong', null], three: ['lean', 'corum'] });
});
