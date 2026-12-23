'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, close, reset } = require('../support/browser');
test.after(close); test.beforeEach(reset);

test('Luck and form lists every team with its badge, sorts from the keyboard and marks your own row', async () => {
  const pg = await open(); await load(pg); await pg.evaluate(() => go('standings'));
  const card = pg.locator('.card', { has: pg.locator('h2,h3', { hasText: 'Luck and form' }) }).last();
  assert.deepEqual(await card.evaluate(c => [c.querySelectorAll('tbody tr').length === S.teams.length, c.querySelectorAll('tbody .tm .p-mark').length === S.teams.length, c.querySelectorAll('tr.mineline').length, c.querySelector('tr.mineline .nm').textContent === S.teamById[S.myRosterId].name]), [true, true, 1, true]);
  const luck = () => card.evaluate(c => [...c.querySelectorAll('tbody tr')].map(r => S.teams.find(t => t.name === r.querySelector('.nm').textContent).luck));
  const down = await luck(); assert.deepEqual(down, down.slice().sort((a, b) => b - a));
  await card.locator('th button', { hasText: 'Luck' }).focus(); await pg.keyboard.press('Enter');
  const up = await luck(); assert.deepEqual(up, up.slice().sort((a, b) => a - b));
});
test('bars about a team are in its colour, and up and down are green and red', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => {
    const css = c => { const e = document.createElement('i'); e.style.color = c; document.body.append(e); const v = getComputedStyle(e).color; e.remove(); return v; };
    go('power');
    const rows = [...document.querySelector('table.tbl tbody').rows].map(r => [getComputedStyle(r.querySelector('.tb-b i')).backgroundColor, css(onPage(teamKit(S.teams.find(t => t.name === r.querySelector('.nm').textContent))[0]))]);
    const d = divBar([{ t: S.teams[0], v: 2 }, { t: S.teams[1], v: -1 }, { t: S.teams[2], v: -.04 }], { dec: 1 }); document.querySelector('main').append(d);
    return { team: rows.every(x => x[0] === x[1]), n: rows.length === S.teams.length, pos: getComputedStyle(d.querySelector('.pos')).backgroundColor === css('var(--good)'), neg: getComputedStyle(d.querySelector('.neg')).backgroundColor === css('var(--critical)'), text: [...d.querySelectorAll('.bl-v')].map(e => e.textContent) };
  });
  assert.deepEqual(r, { team: true, n: true, pos: true, neg: true, text: ['+2.0', '\u22121.0', '0'] });
});
test('columns are as tall as their numbers, labelled or not', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => {
    const v = [.05, .2, .1, .4, .25], c = histogram(v.map((n, x) => ({ x, v: n, label: String(x) }))); document.querySelector('main').append(c);
    const t = [...c.querySelectorAll('i')].map(e => e.getBoundingClientRect().height), top = Math.max(...t);
    return v.map((n, i) => Math.abs(t[i] / top - n / .4) < .02);
  });
  assert.deepEqual(r, [true, true, true, true, true]);
});
test("a player's page charts every week of his season and keeps its table", async () => {
  const pg = await open(); await load(pg);
  await pg.evaluate(() => { S.playerId = S.teams[1].players[0].id; PlayerUI.id = S.playerId; go('player'); });
  assert.ok(await pg.evaluate(() => document.querySelectorAll('.p-sn-l .p-sn > *').length >= 14));
  assert.deepEqual(pg.errs, []);
});
test('no table or chart runs off a phone', async () => {
  const pg = await open({ viewport: { width: 375, height: 800 } }); await load(pg);
  const over = await pg.evaluate(async () => {
    const out = [];
    for (const k of ['standings', 'power', 'sim', 'draft', 'stock', 'week', 'h2h', 'trades', 'history']) {
      go(k); await new Promise(r => setTimeout(r, 80));
      if (document.documentElement.scrollWidth > innerWidth) out.push(k);
      document.querySelectorAll('.tb-w,.bl-r,.ob,.hs').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && b.right > innerWidth + 1 && !e.closest('.tw,.scroll,.p-tw')) out.push(k + ' ' + e.className); });
    }
    return [...new Set(out)];
  });
  assert.deepEqual(over, []); assert.deepEqual(pg.errs, []);
});
