'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, close, reset, devices } = require('../support/browser');
test.after(close); test.beforeEach(reset);
/** Every slot of every team for the weeks still to come. */
const plans = pg => pg.evaluate(() => { const out = []; for (let wk = S.lastPlayed + 1; wk <= S.lastPlayed + 3; wk++) if (wk !== S.liveWeek) S.teams.forEach(t => startSitPlan(t, wk).forEach(s => out.push({ kind: s.kind, star: s.star, edge: s.edge, sure: s.sure, rec: s.rec && s.rec.id, alt: s.alt && s.alt.id, wk, t: t.rosterId }))); return out; });

test('every start has a tier that fits its gap, and the stars are always musts', async () => {
  const pg = await open(); await load(pg); const all = await plans(pg); assert.ok(all.length > 50);
  for (const s of all) {
    assert.ok(['must', 'strong', 'lean', 'toss', 'solo'].includes(s.kind), 'a week to come asks for no change: ' + s.kind);
    if (s.star) assert.equal(s.kind, 'must');
    else if (s.edge !== null) { assert.ok(s.edge > -.01, 'the better projection starts ' + JSON.stringify(s)); if (s.edge > 6) assert.equal(s.kind, 'must'); if (s.edge < .5) assert.equal(s.kind, 'toss'); }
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
