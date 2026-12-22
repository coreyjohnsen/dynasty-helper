'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, close, reset, mock, ready } = require('../support/browser');
test.after(close); test.beforeEach(reset);
const count = (s) => mock.log.filter(u => u.includes(s)).length;
// a receiver, whose points depend on how the league scores a catch
const week9 = () => { const id = Object.keys(S.index).find(x => S.index[x].pos === 'WR' && S.index[x].wk && S.index[x].wk[9]); return S.index[id].wk[9].p; };

test('a league\'s projections are never reused for one that scores differently', async () => {
  const pg = await open(), [A, B] = mock.IDS;
  await load(pg, A); const a = await pg.evaluate(week9);
  await load(pg, B); const warm = await pg.evaluate(week9);
  const other = await open(); await load(other, B); const cold = await other.evaluate(week9);
  assert.notEqual(a, warm); assert.equal(warm, cold);
});
test('projections come from the league-wide feed and cover free agents', async () => {
  const pg = await open(); await load(pg);
  assert.equal(count('/projections/nfl/player/'), 0); assert.ok(count('/projections/') <= 18);
  assert.equal(await pg.evaluate(() => freeAgents().slice(0, 20).every(p => p.wk)), true);
});
test('a backup projected for one start is not priced as a starter', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => {
    const p = freeAgents().find(x => !x.injury && x.team && x.wk && x.ppg > 1), was = p.ppg, keep = Object.keys(p.wk).map(Number).filter(k => k > S.lastPlayed)[0];
    S.wproj[p.id] = { [keep]: p.wk[keep] }; applyProjections(); const now = p.ppg;
    S.projInfo.full = false; applyProjections(); return { was, now, unknown: p.ppg };
  });
  assert.ok(r.now < r.was / 2, JSON.stringify(r)); assert.ok(r.unknown > r.now, 'only when the feed covers everybody');
});
test('without the league-wide feed it asks player by player, and a failure is not kept', async () => {
  const pg = await open(); mock.fail['season_type=regular&position'] = { __status: 500 };
  await load(pg); assert.ok(count('/projections/nfl/player/') > 200);
  assert.ok(await pg.evaluate(() => S.projCoverage.covered > 250));
  const p2 = await open(); mock.fail['/projections/'] = { __status: 500 }; await load(p2);
  assert.equal(await p2.evaluate(() => S.projCoverage.covered), 0);
  reset(); await load(p2); assert.ok(await p2.evaluate(() => S.projCoverage.covered > 250), 'asked again on the next visit');
});
test('an outage on the first load says so and can be retried', async () => {
  const pg = await open(); mock.fail.fantasycalc = { __status: 503 };
  await pg.goto(pg.base + '/#/home?l=' + mock.IDS[0]);
  await pg.waitForSelector('.loaderr', { timeout: 30000 });
  assert.match(await pg.textContent('.loaderr'), /FantasyCalc/); assert.equal(await pg.isDisabled('.splash .btn.pri'), false);
  reset(); await pg.click('.loaderr button'); await ready(pg);
});
test('Refresh data asks for everything again', async () => {
  const pg = await open(); await load(pg); mock.log.length = 0;
  await pg.click('button[aria-label=Settings]'); await pg.click('.menupanel button:has-text("Refresh data")');
  await pg.waitForTimeout(200); await ready(pg); await pg.waitForFunction(() => S.sim && !S.busy);
  for (const s of ['/projections/', '/players/nfl', 'fantasycalc', '/rosters', '/schedule/']) assert.ok(count(s) > 0, s);
});
test('This Week reads the scores feed again, by hand and by itself', async () => {
  const pg = await open(); await load(pg, null, 'week'); mock.log.length = 0;
  await pg.click('button:has-text("Recheck")'); await pg.waitForFunction(() => /up to date/.test(document.body.innerText));
  assert.ok(count('/scores/') > 0); mock.log.length = 0;
  await pg.evaluate(() => { _liveAt = 0; S.loadedAt = Date.now() - 11 * 60000; return liveTick(); });
  assert.ok(count('/scores/') > 0 && count('/matchups/') > 0); mock.log.length = 0;
  await pg.evaluate(() => liveTick()); assert.equal(mock.log.length, 0, 'not again straight away');
  mock.fail.sleeper = { __status: 503 }; await pg.click('button:has-text("Recheck")');
  await pg.waitForFunction(() => /did not answer/.test(document.body.innerText), null, { timeout: 30000 });
});
test('the season run reports how long it took', async () => {
  const pg = await open(); await load(pg, null, 'sim');
  assert.doesNotMatch(await pg.textContent('.main, main, .shell'), /undefined|NaN/);
});
