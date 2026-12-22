import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, readdirSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FORMATS, addDay, pricesFrom, problemWith, record } from '../../scripts/record-values.mjs';

const list = (n = 300, k = 1) => Array.from({ length: n }, (_, i) => ({ player: { sleeperId: String(1000 + i) }, value: Math.round((9000 - i * 25) * k) }))
  .concat([{ player: { name: '2027 1st', sleeperId: null }, value: 4000 }]);
const quiet = { pause: 0, log() { } };
const temp = (t) => { const d = mkdtempSync(join(tmpdir(), 'values-')); t.after(() => rmSync(d, { recursive: true })); return d; };

test('every format gets a file and a second day is added to it', async (t) => {
  const d = temp(t);
  await record(d, '2026-01-05', { get: async () => list(), ...quiet });
  await record(d, '2026-01-06', { get: async () => list(300, 1.1), ...quiet });
  assert.equal(readdirSync(join(d, 'values')).length, FORMATS.length);
  const f = JSON.parse(readFileSync(join(d, 'values', 'd-q2-t12-p0.5.json'), 'utf8'));
  assert.deepEqual(f.dates, ['2026-01-05', '2026-01-06']); assert.deepEqual(f.p['1000'], [9000, 9900]);
  assert.equal(Object.keys(f.p).length, 300, 'picks are left out');
});
test('one bad list means nothing at all is written', async (t) => {
  const d = temp(t); let n = 0;
  await assert.rejects(record(d, '2026-01-05', { get: async () => ++n === FORMATS.length ? [] : list(), ...quiet }), /Nothing saved/);
  assert.equal(existsSync(join(d, 'values')), false);
  await assert.rejects(record(d, '2026-01-05', { get: async () => { throw new Error('HTTP 503'); }, ...quiet }), /503/);
});
test('odd-looking prices are refused', () => {
  const prev = addDay(null, '2026-01-05', pricesFrom(list()));
  assert.equal(problemWith(pricesFrom(list(300, 1.05)), prev), null);
  assert.match(problemWith(pricesFrom(list(300, 0.1)), prev), /typical price/);
  assert.match(problemWith(pricesFrom(list(300).slice(60)), prev), /missing/);
  assert.match(problemWith(pricesFrom(list(20)), null), /only 20/);
  assert.equal(Object.keys(pricesFrom({ error: 'x' })).length, 0);
});
test('the same day twice replaces the first, and an earlier day is refused', () => {
  let f = addDay(null, '2026-01-05', { 1: 10, 2: 20 }); f = addDay(f, '2026-01-05', { 1: 11 });
  assert.deepEqual(f, { v: 1, dates: ['2026-01-05'], p: { 1: [11] } });
  f = addDay(f, '2026-01-06', { 3: 5 }); assert.deepEqual(f.p, { 1: [11, null], 3: [null, 5] });
  assert.throws(() => addDay(f, '2026-01-01', { 1: 1 }), /before the last day/);
});
test('old history thins to one day a week and stays in step', () => {
  let f = null; const day = i => new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10);
  for (let i = 0; i < 400; i++) f = addDay(f, day(i), { 1: 100 + i });
  assert.ok(f.dates.length > 205 && f.dates.length < 220, String(f.dates.length));
  assert.equal(f.dates[0], day(0)); assert.equal(f.dates.at(-1), day(399));
  f.dates.forEach((d, i) => assert.equal(day(f.p[1][i] - 100), d));
});
