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
    const want = tradeEval(a, b, TradeUI.aOut, TradeUI.bOut, 0), row = document.querySelector('.p-tc').innerText;
    // the lists to add from stay above what the deal does, so adding a player never means scrolling past it
    const above = document.querySelector('.p-lists').getBoundingClientRect().bottom <= document.querySelector('#tresult').getBoundingClientRect().top;
    return above && [want.aBefore.now, want.aAfter.now, want.bBefore.now, want.bAfter.now].every(v => row.includes(fmt(v, 1)));
  });
  assert.ok(r);
});
test('past trades show what each side got, whatever was in the deal', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const pg = await open({ viewport }); await load(pg);
    const r = await pg.evaluate(async () => {
      const P = (t, i) => S.teamById[t].players[i].id, tx = (i, o) => Object.assign({ type: 'trade', status: 'complete', transaction_id: 't' + i, created: Date.now() - i * 864e5, _week: 3 }, o);
      const swap = (i, a, b) => tx(i, { roster_ids: [a, b], adds: { [P(a, i)]: b, [P(b, i)]: a }, drops: { [P(a, i)]: a, [P(b, i)]: b } });
      S.transactions = [
        tx(1, { roster_ids: [1, 2, 3], adds: { [P(1, 0)]: 2, [P(2, 0)]: 3, [P(3, 0)]: 1 }, drops: { [P(1, 0)]: 1, [P(2, 0)]: 2, [P(3, 0)]: 3 } }),
        tx(2, { roster_ids: [1, 2], waiver_budget: [{ sender: 1, receiver: 2, amount: 20 }], adds: { [P(2, 1)]: 1 }, drops: { [P(2, 1)]: 2 } }),
        tx(3, { roster_ids: [2, 99], adds: { [P(1, 1)]: 2 }, drops: { [P(1, 1)]: 99 }, draft_picks: [{ season: '2027', round: 1, roster_id: 1, owner_id: 99, previous_owner_id: 2 }] }),
        ...[4, 5, 6, 7, 8, 9, 10].map(i => swap(i, 4, 5))];
      S._trades = null; go('trades'); await new Promise(r => setTimeout(r, 100));
      const cards = () => [...document.querySelectorAll('.p-dl')], first = cards()[0], got = parseTrades()[0].sides.map(s => s.got[0].name);
      const out = { first: [...first.querySelectorAll('.p-dl-b>section')].map((s, i) => s.innerText.includes(got[i]) && s.querySelectorAll('li').length === 1), faab: cards()[1].innerText.includes('$20 FAAB'), gone: cards()[2].innerText.includes('A former team'),
        shown: cards().length, spill: document.documentElement.scrollWidth - innerWidth, grades: cards().every(c => c.querySelectorAll('.p-gr').length === c.querySelectorAll('.p-dl-t').length) };
      [...document.querySelectorAll('main button, button')].find(b => /^Show 2 more$/.test(b.textContent)).click(); out.all = cards().length;
      [...document.querySelectorAll('.p-chips button')].find(b => b.textContent.includes(S.teamById[3].name)).click(); out.one = cards().length;
      return out;
    });
    assert.deepEqual(r, { first: [true, true, true], faab: true, gone: true, shown: 8, spill: 0, grades: true, all: 10, one: 1 });
    assert.deepEqual(pg.errs, []);
  }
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
test('the bracket is a tree: every game sits between the two that feed it, whatever the size or seeding', async () => {
  const pg = await open(); await load(pg);
  const out = await pg.evaluate(() => {
    const T = S.teams.map(t => t.rosterId), res = {}, w = m => ({ w: m }), keep = S.league.settings;
    const run = (name, list, teams) => {
      S.league.settings = Object.assign({}, keep, { playoff_teams: teams }); buildPlayoffs(list, []);
      const c = bracketCard({ all: true }), host = document.createElement('div'); host.style.width = '1500px'; host.append(c); document.body.append(host);
      const box = e => e.getBoundingClientRect(), mid = e => box(e).top + box(e).height / 2, cells = [...c.querySelectorAll('.bk-c')], R = S.po.layout.R;
      let off = 0; const col = r => cells.filter(e => e.style.gridColumn.startsWith(String(r)));
      for (let r = 2; r <= R; r++) col(r).forEach((e, k) => { const f = col(r - 1); off = Math.max(off, Math.abs(mid(e) - (mid(f[2 * k]) + mid(f[2 * k + 1])) / 2)); });
      const next = (r, k) => [...col(r)[k].querySelectorAll('.bk-n')].map(x => x.textContent);
      // each side of a decided game came out of the slot beside it
      let fed = true; for (let r = 2; r <= R; r++) col(r).forEach((e, k) => next(r, k).forEach((n, i) => { if (S.teams.some(t => t.name === n) && !next(r - 1, 2 * k + i).includes(n)) fed = false; }));
      res[name] = { off: off < 1.5, fed, games: c.querySelectorAll('.bk-g:not(.bk-solo)').length === list.length, byes: c.querySelectorAll('.bk-bye').length };
      host.remove();
    };
    const [a, b, d, e, f, g, i, j] = T;
    run('four', [{ r: 1, m: 1, t1: a, t2: e, w: a, l: e }, { r: 1, m: 2, t1: b, t2: d, w: d, l: b }, { r: 2, m: 3, p: 1, t1: a, t2: d, t1_from: w(1), t2_from: w(2) }, { r: 2, m: 4, p: 3, t1: e, t2: b, t1_from: { l: 1 }, t2_from: { l: 2 } }], 4);
    run('six', [{ r: 1, m: 1, t1: d, t2: g, w: g, l: d }, { r: 1, m: 2, t1: e, t2: f }, { r: 2, m: 3, t1: a, t2: null, t2_from: w(2) }, { r: 2, m: 4, t1: b, t2: g, t2_from: w(1) }, { r: 3, m: 5, p: 1, t1_from: w(3), t2_from: w(4) }], 6);
    // a reseeded league gives the teams and not where they came from
    run('reseeded', [{ r: 1, m: 1, t1: d, t2: g, w: g, l: d }, { r: 1, m: 2, t1: e, t2: f, w: e, l: f }, { r: 2, m: 3, t1: a, t2: g, w: a, l: g }, { r: 2, m: 4, t1: b, t2: e }, { r: 3, m: 5, p: 1, t1: a, t2: null }], 6);
    run('eight', [[a, j], [e, f], [b, i], [d, g]].map(([x, y], k) => ({ r: 1, m: k + 1, t1: x, t2: y, w: x, l: y })).concat([{ r: 2, m: 5, t1: a, t2: e, t1_from: w(1), t2_from: w(2) }, { r: 2, m: 6, t1: b, t2: d, t1_from: w(3), t2_from: w(4) }, { r: 3, m: 7, p: 1, t1_from: w(5), t2_from: w(6) }]), 8);
    return res;
  });
  const ok = byes => ({ off: true, fed: true, games: true, byes });
  assert.deepEqual(out, { four: ok(0), six: ok(2), reseeded: ok(2), eight: ok(0) });
});
test('a season played out in the simulator is drawn as the same tree, with its champion at the end', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => { const s = simulateOneSeason(), v = bracketView(s); return [v.querySelectorAll('.bk-g:not(.bk-solo)').length === s.bracket.flatMap(x => x.games).length, v.querySelector('.bk-ch .bk-n').textContent === s.champion.team.name, v.querySelectorAll('.bk-bye').length === (s.bracket[0].byes || []).length]; });
  assert.deepEqual(r, [true, true, true]);
});
test('Team Needs: one verdict a position, the report of the team you press, and the neediest first on request', async () => {
  const pg = await open(); await load(pg); await pg.evaluate(() => go('scout'));
  const n = await pg.evaluate(() => [document.querySelectorAll('.nd-t tbody tr').length === S.teams.length, document.querySelector('.nd-r h2').textContent === S.teamById[S.myRosterId].name,
    [...document.querySelectorAll('.nd-t tbody td')].every(e => e.querySelector('.p-face') && e.querySelector('.nd-v').textContent)]);
  assert.deepEqual(n, [true, true, true]);
  const other = pg.locator('.nd-n[aria-pressed=false]').first(), name = await other.locator('b').textContent();
  await other.focus(); await pg.keyboard.press('Enter'); assert.equal(await pg.locator('.nd-r h2').textContent(), name);
  await pg.click('.nd-t thead th:nth-child(3) .thb');
  assert.ok(await pg.evaluate(() => { const D = depthLeague(), v = [...document.querySelectorAll('.nd-t tbody tr')].map(r => NEED_ORDER[D.byTeam[S.teams.find(t => t.name === r.querySelector('.p-who b').textContent).rosterId].RB.shape]); return v.every((x, i) => !i || v[i - 1] <= x); }));
  await pg.click('.nd-r .btn'); assert.equal(await pg.evaluate(() => S.view + FinderUI.partners.length), 'finder1');
});
test('a team near the top of the league at a position is never said to need a starter there', async () => {
  const pg = await open(); await load(pg);
  assert.ok(await pg.evaluate(() => { const D = depthLeague(); return S.teams.every(t => D.positions.every(p => { const e = D.byTeam[t.rosterId][p]; return e.shape !== 'thin' || e.zStart < .2; })); }));
});
