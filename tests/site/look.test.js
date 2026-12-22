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
test('the age map has four named quarters, both axes named, and every face in the quarter it belongs to', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 2560, height: 1300 }, { width: 390, height: 800 }]) {
    const pg = await open({ viewport }); await load(pg);
    const r = await pg.evaluate(() => {
      go('roster'); const mid = typicalStarter(), out = { quads: 0, axes: [], wrong: [] };
      for (const t of S.teams) {
        const m = ageMap(t); if (!m.classList.contains('p-am')) continue;
        document.querySelector('.p-am').replaceWith(m);
        out.quads = m.querySelectorAll('.p-am-q').length; out.axes = Array.from(m.querySelectorAll('.p-am-ax')).map(e => e.textContent);
        const q = m.querySelector('.p-q4').getBoundingClientRect();
        m.querySelectorAll('.p-am-p').forEach(b => {
          const p = t.players.find(x => b.title.startsWith(x.name + ':')), f = b.getBoundingClientRect(), x = f.left + f.width / 2, y = f.top + f.height / 2;
          if ((p.age >= 27) !== (x > q.left) || (healthyPts(p) >= mid) !== (y < q.top)) out.wrong.push(p.name);
        });
      }
      return out;
    });
    assert.deepEqual(r, { quads: 4, axes: ['Age', 'Points a week'], wrong: [] }, 'at ' + viewport.width);
  }
});
test('on a wide screen every page keeps to one width and the roster rows stay short', async () => {
  const pg = await open({ viewport: { width: 2560, height: 1300 } }); await load(pg);
  const r = await pg.evaluate(() => {
    const left = sel => Math.round(document.querySelector(sel).getBoundingClientRect().left), brand = left('.brand'), off = [];
    for (const [k, sel] of [['home', '.p-lu-h'], ['roster', '.p-ros'], ['players', '.p-pad'], ['standings', '.p-rc'], ['power', '.pagehead'], ['trade', '.p-lists h2, .p-lists h3']]) {
      go(k); const e = document.querySelector(sel), x = left(sel) + (k === 'players' ? parseFloat(getComputedStyle(e).paddingLeft) * (e.currentCSSZoom || 1) : 0);
      if (Math.abs(x - brand) > 2) off.push(k + ' ' + (x - brand));
    }
    go('roster'); const z = +getComputedStyle(document.documentElement).getPropertyValue('--z');
    const rows = Array.from(document.querySelectorAll('.p-ros tbody tr')).map(e => e.getBoundingClientRect().height / z), T = Array.from(document.querySelectorAll('.p-ros .p-tw')).map(e => Math.round(e.getBoundingClientRect().left));
    return { off, tall: Math.max(...rows) > 64, columns: new Set(T).size, wide: document.documentElement.scrollWidth > innerWidth };
  });
  assert.deepEqual(r, { off: [], tall: false, columns: 2, wide: false });
});
test('a chart still answers the pointer where it is drawn when the page is scaled up', async () => {
  const pg = await open({ viewport: { width: 2560, height: 1300 } }); await load(pg);
  await pg.evaluate(() => { StockUI.kind = 'team'; go('power'); }); const g = pg.locator('svg.chart').last(); await g.scrollIntoViewIfNeeded(); const b = await g.boundingBox();
  const at = { x: b.x + b.width * .7, y: b.y + b.height / 2 }; await pg.mouse.move(at.x, at.y);
  const t = await pg.locator('.tt.on').boundingBox(); assert.ok(t && Math.abs(t.x - at.x) < t.width + 40 && Math.abs(t.y - at.y) < t.height + 40);
});
test('a team shows its picture above its name, and in the title race', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => {
    const t = S.teamById[S.myRosterId]; go('roster'); const m = document.querySelector('.p-one .p-big').getBoundingClientRect(), h = document.querySelector('.p-one h1').getBoundingClientRect();
    const src = bigMark(Object.assign({}, t, { avatar: 'https://sleepercdn.com/avatars/thumbs/abc' })).getAttribute('src');
    go('standings'); return { above: m.bottom <= h.top, src, race: document.querySelectorAll('.p-rc .p-mark').length === S.teams.length };
  });
  assert.deepEqual(r, { above: true, src: 'https://sleepercdn.com/avatars/abc', race: true });
});
test('a hurt player reads as out, not as on a bye', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => {
    const w = nextWeek(), p = S.teams.flatMap(t => t.players).find(x => POS4.includes(x.pos) && !onBye(x, w));
    const q = Object.assign({}, p, { injury: 'IR', inj: { cw: w, kind: 'long', season: true }, wk: {} });
    return [nextUp(q, 1).textContent, nextUp(Object.assign({}, p), 1).textContent !== 'out'];
  });
  assert.deepEqual(r, ['out', true]);
});
