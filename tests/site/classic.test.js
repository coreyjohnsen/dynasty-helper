'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, ready, close, reset, mock, devices } = require('../support/browser');
test.after(close); test.beforeEach(reset);
const design = pg => pg.evaluate(() => DESIGN.now);
const settled = pg => pg.waitForFunction(() => S.league && S.sim && !S._simRun, null, { timeout: 20000 });
/** Press the switch in Settings and wait for the other design to have the league open. */
async function flip(pg, to) {
  await pg.click('button[aria-label="Settings"]');
  await pg.locator('.menupanel button', { hasText: new RegExp('^' + to + '$') }).first().click();
  await pg.waitForFunction(k => typeof DESIGN === 'object' && DESIGN.now === k && typeof S === 'object' && S.league && !S.busy && !SHARE.pending && document.querySelector('.shell'), to.toLowerCase(), { timeout: 20000 });
}

test('the switch opens the same page of the same league in the other design, and back', async () => {
  const pg = await open(); await load(pg, mock.IDS[1], 'power'); assert.equal(await design(pg), 'new');
  await pg.evaluate(() => setTheme('dark'));
  await flip(pg, 'Classic'); assert.match(pg.url(), /\/classic\/#\/power/);
  assert.deepEqual(await pg.evaluate(() => [S.view, S.leagueId, currentTheme()]), ['power', mock.IDS[1], 'dark']);
  assert.equal(await pg.locator('.side').count(), 1, 'the side menu is back');
  await flip(pg, 'New'); assert.doesNotMatch(pg.url(), /classic/);
  assert.deepEqual(await pg.evaluate(() => [S.view, S.leagueId]), ['power', mock.IDS[1]]); assert.deepEqual(pg.errs, []);
});
test('the choice is kept, and a link opens in the design of whoever opens it', async () => {
  const pg = await open(), hash = '#/standings?l=' + mock.IDS[0];
  await pg.goto(pg.base + '/classic/' + hash); await ready(pg); assert.equal(await design(pg), 'new', 'no choice made: the new design');
  await settled(pg); await flip(pg, 'Classic');
  assert.ok((await pg.evaluate(() => shareUrl())).startsWith(pg.base + '/#/standings'), 'a shared link names neither design');
  await pg.goto(pg.base + '/?again' + hash); await ready(pg); await pg.waitForFunction(() => S.league && !S.busy && !SHARE.pending); assert.deepEqual([await design(pg), await pg.evaluate(() => S.view)], ['classic', 'standings']);
});
test('classic/ typed on its own is Classic from then on', async () => {
  const pg = await open(); await pg.goto(pg.base + '/classic/'); await pg.waitForSelector('.splash'); assert.equal(await design(pg), 'classic');
  await pg.goto(pg.base + '/'); await pg.waitForSelector('.splash'); assert.equal(await design(pg), 'classic');
  await pg.click('text=Use the new design'); await pg.waitForFunction(() => typeof DESIGN === 'object' && DESIGN.now === 'new');
  await pg.waitForSelector('text=Use the classic design');
});
test('a browser that stores nothing can still open either design', async () => {
  const pg = await open(); await pg.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
  await pg.goto(pg.base + '/classic/#/home?l=' + mock.IDS[0]); await ready(pg); assert.equal(await design(pg), 'classic');
  await pg.goto(pg.base + '/#/home?l=' + mock.IDS[0]); await ready(pg); assert.equal(await design(pg), 'new');
});
for (const [name, dev] of [['a desktop', undefined], ['a phone', devices['iPhone 13']]]) test('every Classic page draws on ' + name, async () => {
  const pg = await open(dev); await pg.goto(pg.base + '/classic/'); await pg.waitForSelector('.splash');
  await pg.goto(pg.base + '/classic/?x#/home?l=' + mock.IDS[0]); await ready(pg); await settled(pg);
  for (const k of await pg.evaluate(() => PAGE_KEYS)) {
    if (k === 'player') continue;
    const r = await pg.evaluate(k => { go(k); return { text: document.body.innerText, wide: document.documentElement.scrollWidth > innerWidth }; }, k);
    assert.doesNotMatch(r.text, /Something broke|\bundefined\b|\bNaN\b/, k); assert.equal(r.wide, false, k + ' is wider than the screen');
  }
  assert.deepEqual(pg.errs, []);
});
