'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, close, reset, mock, devices } = require('../support/browser');
test.after(close); test.beforeEach(reset);

for (const [name, opts] of [['a desktop', {}], ['a phone', devices['iPhone 13']]]) test('every page draws on ' + name, async () => {
  const pg = await open(opts); await load(pg);
  const keys = await pg.evaluate(() => PAGE_KEYS), titles = new Set();
  for (const k of keys) for (const ui of ['simple', 'full']) {
    if (k === 'player') continue;
    const r = await pg.evaluate(([k, ui]) => {
      S.ui = ui; go(k);
      const small = Array.from(document.querySelectorAll('body *')).filter(e => e.childNodes.length && Array.from(e.childNodes).some(n => n.nodeType === 3 && n.data.trim()) && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 11
        && !e.closest('.face, .tface'));            // initials standing in for a picture, beside the full name
      return { text: document.body.innerText, wide: document.documentElement.scrollWidth > innerWidth, title: document.title, small: small.slice(0, 3).map(e => e.className + ':' + e.textContent.slice(0, 20)) };
    }, [k, ui]);
    assert.doesNotMatch(r.text, /Something broke|\bundefined\b|\bNaN\b/, k + ' ' + ui); assert.equal(r.wide, false, k + ' is wider than the screen');
    assert.deepEqual(r.small, [], k + ' has text under 11px'); titles.add(r.title);
  }
  assert.equal(titles.size, keys.filter(k => k !== 'player').length, 'every page has its own title'); assert.deepEqual(pg.errs, []);
});
test('Back and Forward move between pages, and an edited address is followed', async () => {
  const pg = await open(); await load(pg); const view = () => pg.evaluate(() => S.view);
  await pg.click('.topnav >> text=Players'); await pg.click('.topnav >> text=Teams'); assert.equal(await view(), 'roster');
  await pg.goBack(); await pg.waitForFunction(() => S.view === 'players');
  await pg.goBack(); await pg.waitForFunction(() => S.view === 'home');
  await pg.goForward(); await pg.waitForFunction(() => S.view === 'players');
  await pg.evaluate(id => { location.hash = '#/power?l=' + id; }, mock.IDS[0]); await pg.waitForFunction(() => S.view === 'power');
});
test('the keyboard keeps its place, and tables sort from it', async () => {
  const pg = await open(); await load(pg, null, 'players');
  const b = pg.locator('.thb').first(); await b.focus(); await pg.keyboard.press('Enter');
  assert.equal(await pg.evaluate(() => document.activeElement.className), 'thb');
  assert.equal(await pg.locator('th[aria-sort]').count() > 0, true);
  await pg.evaluate(() => go('trade')); await pg.locator('.subnav button').nth(1).focus(); await pg.keyboard.press('Enter');
  assert.notEqual(await pg.evaluate(() => document.activeElement.tagName), 'BODY');
});
test('clicking a filter\'s caption does not press its first button', async () => {
  const pg = await open(); await load(pg, null, 'players');
  await pg.evaluate(() => { PlayersUI.pos = ['RB']; render(); });
  await pg.locator('.fld', { hasText: 'Position' }).first().click({ position: { x: 3, y: 3 } });
  assert.deepEqual(await pg.evaluate(() => PlayersUI.pos), ['RB']);
});
test('a phone has Trade in the bar, and folds the long pages', async () => {
  const pg = await open(devices['iPhone 13']); await load(pg);
  await pg.click('.tabbar >> text=Trade'); assert.equal(await pg.evaluate(() => S.view), 'trade');
  await pg.evaluate(() => go('sim')); const before = await pg.evaluate(() => document.documentElement.scrollHeight);
  await pg.locator('.foldb').first().click(); assert.ok(await pg.evaluate(() => document.documentElement.scrollHeight) > before);
  await pg.evaluate(() => go('players')); assert.ok(await pg.evaluate(() => document.documentElement.scrollHeight) < 3000);
});
test('settings fit their panel and the window, however long the team names and however big the screen', async () => {
  for (const o of [{ viewport: { width: 1440, height: 900 } }, { viewport: { width: 2560, height: 1300 } }, devices['iPhone 13']]) {
    const pg = await open(o); await load(pg);
    await pg.evaluate(() => { S.teams.forEach(t => { t.name += ' and the Extraordinarily Long Team Name That Never Ends'; }); render(); });
    await pg.click('button[aria-label="Settings"]');
    const r = await pg.evaluate(() => { const m = document.querySelector('.menupanel'), b = m.getBoundingClientRect(); return { spill: [...m.querySelectorAll('*')].filter(e => e.tagName !== 'OPTION' && e.getBoundingClientRect().right > b.right + 1).map(e => e.className || e.tagName), wide: m.scrollWidth - m.clientWidth, low: b.bottom - innerHeight, left: b.left }; });
    assert.deepEqual(r.spill, []); assert.ok(r.wide <= 1 && r.low <= 0 && r.left >= 0, JSON.stringify(r)); await pg.close();
  }
});
