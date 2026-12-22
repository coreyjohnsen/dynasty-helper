'use strict';
const test = require('node:test'), assert = require('node:assert');
const { open, load, close, reset } = require('../support/browser');
test.after(close); test.beforeEach(reset);

test('Home opens on your game: two cards, both scores, and the ball where the odds put it', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(() => {
    go('home');
    const el = document.querySelector('.herostage'), me = S.teamById[S.myRosterId];
    const g = liveMatchups(currentWeek()).find(x => x.A.rosterId === me.rosterId || x.B.rosterId === me.rosterId);
    return { cards: el.querySelectorAll('.tcd').length, mine: el.querySelector('.tcd').innerText.includes(me.name), scores: el.querySelectorAll('.hs-score').length, field: !!el.querySelector('.fieldodds .ball'), game: !!g };
  });
  assert.deepEqual(r, { cards: 2, mine: true, scores: 2, field: true, game: true });
});
test('every team has a colour kit of its own, and a team card opens from the keyboard', async () => {
  const pg = await open(); await load(pg);
  assert.ok(await pg.evaluate(() => new Set(S.teams.map(t => teamKit(t).join())).size === S.teams.length));
  await pg.evaluate(() => go('home'));
  await pg.focus('.herostage .tcd'); await pg.keyboard.press('Enter');
  assert.equal(await pg.evaluate(() => S.view), 'roster');
});
test('a logo or photo that will not load leaves the drawn one showing', async () => {
  const pg = await open(); await load(pg);
  const r = await pg.evaluate(async () => {
    const t = S.teams[1]; t.avatar = 'https://sleepercdn.com/avatars/thumbs/none'; go('home');
    const box = document.createElement('div'); box.append(teamHelmet(t), playerArt(t.players[0])); document.body.append(box);
    await new Promise(r2 => setTimeout(r2, 500));
    return { text: box.textContent.trim().length > 0, broken: box.querySelectorAll('image,img').length, art: !!box.querySelector('.plart-pads svg') };
  });
  assert.deepEqual(r, { text: true, broken: 0, art: true });
});
test('the charts keep their lettering in shape when the card is wide', async () => {
  const pg = await open(); await load(pg);
  const k = await pg.evaluate(async () => {
    go('stock'); await new Promise(r => setTimeout(r, 300));
    const g = document.querySelector('svg.chart'), t = g.querySelector('text.ax'), m = t.getScreenCTM();
    return Math.abs(m.a / m.d - 1);
  });
  assert.ok(k < 0.03, String(k));
});
