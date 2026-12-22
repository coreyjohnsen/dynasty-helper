'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, close, reset, mock, ready } = require('../support/browser');
test.after(close); test.beforeEach(reset);

test('What to do this week finds a benched starter, an empty spot and a trade', async () => {
  const pg = await open(); await load(pg);
  await pg.waitForFunction(() => S._idea && S._idea.state === 'done');
  const r = await pg.evaluate(() => {
    const me = S.teamById[S.myRosterId], wk = nextWeek(), m = S.matchups[wk].find(x => x.roster_id === me.rosterId), was = m.starters.slice(), clean = lineupAdvice(me, wk);
    const open = was.map((id, i) => [id, i]).filter(([id]) => S.index[id] && livePlayerState(S.index[id], wk) === 'upcoming').sort((a, b) => pw(S.index[b[0]], wk) - pw(S.index[a[0]], wk))[0];
    m.starters[open[1]] = '0'; const hole = lineupAdvice(me, wk); go('home');
    const text = document.querySelector('.todos').innerText; m.starters = was;
    return { clean: clean.gain, hole: hole.gain, who: S.index[open[0]].name, ins: hole.swaps.map(s => s.in.name), text };
  });
  assert.ok(r.clean < 0.3); assert.ok(r.hole > 0.3); assert.ok(r.ins.includes(r.who)); assert.match(r.text, /empty|Start /);
});
test('no trade on the list costs the lineup more than two points a week', async () => {
  const pg = await open(); await load(pg);
  const worst = await pg.evaluate(async () => {
    let low = 0;
    for (const t of S.teams.slice(0, 6)) { S._idea = null; const i = tradeIdea(t); while (i.state === 'busy') await new Promise(r => setTimeout(r, 20)); if (i.r) low = Math.min(low, i.r.myAfter.now - i.r.myBase.now); }
    return low;
  });
  assert.ok(worst > -2, String(worst));
});
test('a started player whose game has begun is not touched', async () => {
  const pg = await open(); await load(pg);
  assert.equal(await pg.evaluate(() => S.teams.every(t => { const wk = S.liveWeek, a = lineupAdvice(t, wk); return a.swaps.every(s => ['upcoming', 'bye'].includes(livePlayerState(s.in, wk)) && (!s.out || ['upcoming', 'bye'].includes(livePlayerState(s.out, wk)))); })), true);
});
test('Since your last visit compares with the visit before, and can be put away', async () => {
  const pg = await open(); await load(pg); assert.equal(await pg.locator('.since').count(), 0, 'nothing on a first visit');
  await pg.evaluate(() => { const v = LS.get(visitKey()); v.last.t -= 2 * 864e5; const ids = Object.keys(v.last.p); v.last.p[ids[0]][0] -= 900; v.last.p[ids[1]][1] = v.last.p[ids[1]][1] ? 0 : 'Out'; LS.set(visitKey(), v); });
  await load(pg); const t = await pg.textContent('.since');
  assert.match(t, /900/); assert.match(t, /Injuries/); assert.match(t, /Trades in the league/);
  await load(pg); assert.equal(await pg.locator('.since').count(), 1, 'a reload is the same visit');
  await pg.click('button:has-text("Got it")'); assert.equal(await pg.locator('.since').count(), 0);
  await load(pg); assert.equal(await pg.locator('.since').count(), 0);
});
test('value charts use the shared history, and manage without it', async () => {
  const pg = await open(); await load(pg, null, 'stock'); await pg.waitForFunction(() => /recorded FantasyCalc prices/.test(document.body.innerText));
  assert.ok(mock.log.some(u => u.endsWith('/data/values/d-q2-t12-p1.json')));
  assert.ok(await pg.evaluate(() => teamSeries(S.myRosterId, 90).length > 30));
  mock.fail['raw.githubusercontent.com'] = { __status: 404 };
  const p2 = await open(); await load(p2, null, 'stock'); await p2.waitForTimeout(500);
  assert.doesNotMatch(await p2.textContent('body'), /recorded FantasyCalc prices|Something broke/); assert.deepEqual(p2.errs, []);
});
test('the demo league opens from the start screen, draws every page and leaves no trace on a real league', async () => {
  const pg = await open(); await pg.goto(pg.base); await pg.click('text=Try the demo league'); await ready(pg);
  await pg.waitForFunction(() => S.sim && !S._simRun);
  assert.equal(mock.log.filter(u => u.includes('sleeper') && !/\/(players|state)\/nfl$/.test(u)).length, 0, 'Sleeper is only asked for the season and the player list');
  for (const k of await pg.evaluate(() => PAGE_KEYS.filter(k => k !== 'player'))) {
    await pg.evaluate(k => go(k), k); await pg.waitForTimeout(60);
    assert.doesNotMatch(await pg.evaluate(() => document.body.innerText), /Something broke|\bundefined\b|\bNaN\b/, k);
  }
  assert.equal(await pg.evaluate(() => LS.get('me', null)), null); assert.deepEqual(pg.errs, []);
  await load(pg, mock.IDS[0]); assert.equal(await pg.evaluate(() => demoOn() || S.league.name), 'Sunday Synthetic Dynasty');
});
