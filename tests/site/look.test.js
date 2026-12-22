'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, close, reset } = require('../support/browser');
test.after(close); test.beforeEach(reset);

test('Your Week opens on your game: you on the left, both scores, the odds and both lineups', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => {
    go('home');
    const me = S.teamById[S.myRosterId], hero = document.querySelector('.p-hero'), sides = hero.querySelectorAll('.p-h-side'), wk = nextWeek();
    const g = weekGames(wk)[0];
    return { mine: sides[0].innerText.includes(me.name), other: sides[1].innerText.includes(g.B.name), first: g.A === me, odds: hero.querySelector('.p-h-odds b').textContent === pct(g.pA, 0), slots: document.querySelectorAll('.p-lu').length === liveLineupSlots(me, wk).length };
  });
  assert.deepEqual(r, { mine: true, other: true, first: true, odds: true, slots: true });
});
test('seen from the other side, a game keeps its odds and its margin', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => { const g = liveMatchups(nextWeek())[0], f = flipGame(g), b = flipGame(f); return { p: Math.abs(f.pA - g.pB) < 1e-9, med: f.med === -g.med, lo: f.lo === -g.hi, back: b.A === g.A && b.lo === g.lo }; });
  assert.deepEqual(r, { p: true, med: true, lo: true, back: true });
});
test('every team has colours of its own, and its name opens its roster from the keyboard', async () => {
  const pg = await open(); await load(pg);
  assert.ok(await pg.evaluate(() => new Set(S.teams.map(t => teamKit(t).join())).size === S.teams.length));
  await pg.evaluate(() => go('home'));
  await pg.locator('.p-h-nm').nth(1).focus(); await pg.keyboard.press('Enter');
  assert.deepEqual(await pg.evaluate(() => [S.view, RosterUI.team !== S.myRosterId]), ['roster', true]);
});
test('a photo or logo that will not load leaves initials in its place', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(async () => {
    const t = S.teams[1]; t.avatar = 'https://sleepercdn.com/avatars/thumbs/none';
    const box = document.createElement('div'); box.append(mark(t), face(t.players[0])); document.body.append(box);
    await new Promise(r2 => setTimeout(r2, 500));
    return { text: Array.from(box.children).every(e => e.textContent.trim().length > 0), broken: Array.from(box.querySelectorAll('img')).filter(i => i.isConnected && i.complete && !i.naturalWidth).length };
  });
  assert.deepEqual(r, { text: true, broken: 0 });
});
test('a player opens in a panel that closes with Escape and gives the focus back', async () => {
  const pg = await open(); await load(pg); await pg.evaluate(() => go('roster'));
  const b = pg.locator('.p-pl').first(); await b.focus(); await pg.keyboard.press('Enter');
  assert.ok(await pg.locator('.p-man').isVisible());
  await pg.keyboard.press('Escape'); assert.equal(await pg.locator('.p-man').count(), 0);
  assert.ok(await pg.evaluate(() => document.activeElement.classList.contains('p-pl')));
});
test('a trade shows what changes for both teams as soon as both sides have something', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => {
    const [a, b] = [S.teamById[S.myRosterId], S.teams.find(t => t.rosterId !== S.myRosterId)];
    Object.assign(TradeUI, { a: a.rosterId, b: b.rosterId, aOut: [assetsOf(a)[0]], bOut: [assetsOf(b)[0]], result: null }); go('trade');
    const want = tradeEval(a, b, TradeUI.aOut, TradeUI.bOut, 0), row = document.querySelector('.p-ch tbody tr').innerText;
    return [want.aBefore.now, want.aAfter.now, want.bAfter.now].every(v => row.includes(fmt(v, 1)));
  });
  assert.ok(r);
});
test('the charts keep their lettering in shape when the page is wide', async () => {
  const pg = await open(); await load(pg);
  const k = await pg.evaluate(async () => {
    go('stock'); await new Promise(r => setTimeout(r, 300));
    const g = document.querySelector('svg.chart'), t = g.querySelector('text.ax'), m = t.getScreenCTM();
    return Math.abs(m.a / m.d - 1);
  });
  assert.ok(k < 0.03, String(k));
});
