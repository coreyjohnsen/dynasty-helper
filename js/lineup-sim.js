"use strict";
/* ================= Start / Sit odds =================
   Three separate questions:

     1. Is it the right call?  How likely is he really the better start, given how far projections miss.
     2. Score odds.            How often does he actually outscore the other man? One week is mostly noise, so even a
                               clear start loses this about three times in ten.
     3. Win odds.              How often does your team win the week against its real opponent with each choice?

   The first decides the tiers on the page (callSlots in lineup.js). It was measured on 5,515 player-weeks of 2024 and 2025: a man projected 5.5
   points higher scored 5.3 more on average, and outscored the other in 71% of weeks. So the projection's own error is
   small (half a point to a point a player, by regression within each position) and the rest is luck, which says nothing
   about the choice. PROJ_ERR is set above that on purpose. The other two play the week thousands of times with the
   season simulator's scoring model. The generator is seeded from the inputs, so a screen always shows the same numbers. */
const PROJ_ERR = 1.5;
const SS_SLOT_RUNS = 4000;
const SS_WEEK_RUNS = 6000;
const _ssMemo = new Map();

function ssHash(str) {
  let x = 2166136261;
  for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); }
  return x >>> 0;
}
function ssMemo(key, fn) {
  if (_ssMemo.has(key)) return _ssMemo.get(key);
  const v = fn();
  if (_ssMemo.size > 400) _ssMemo.clear();
  _ssMemo.set(key, v);
  return v;
}

/** One player's score distribution for a week, from the blend of sources: a mean, a spread,
 *  and the chance he plays at all. A source that has no number for him is simply left out.
 *  The spread is the position's usual one, widened when the sources disagree with each
 *  other, because that disagreement is real uncertainty about where his mean is. */
function ssDist(p, wk, all) {
  all = all || psrcAll(p, wk);
  const zero = { zero: true, m: 0, sd: 0, a: 0, spread: 0 };
  if (!p || onBye(p, wk) || ruledOut(p, wk)) return zero;
  const a = p.inj ? availability(p, wk) : 1;
  if (!(a > 0)) return zero;
  const vals = [];
  PSRC_LIST.forEach(x => { const v = all.per[x.id]; if (v !== null && v !== undefined) vals.push({ v: v / a, w: x.w }); });
  let m, between = 0;
  if (vals.length) {
    const W = sum(vals.map(x => x.w));
    m = sum(vals.map(x => x.v * x.w)) / W;
    between = sum(vals.map(x => x.w * (m - x.v) * (m - x.v))) / W;
  } else m = pw(p, wk) / a;
  if (!(m > 0.05)) return zero;
  const base = volFromMean(p.pos, m);
  // disagreement can at most double the variance, so one odd source cannot blow the range open
  const sd = Math.sqrt(base * base + Math.min(between, base * base));
  return { zero: false, m, sd, a, spread: Math.sqrt(between), base };
}
function ssDraw(d) {
  if (d.zero) return 0;
  if (d.a < 1 && rnd() >= d.a) return 0;
  if (rnd() < BUST_RATE) return 0;
  return drawScore(d.m, d.sd);
}
const ssKeyOf = d => d.zero ? 'z' : d.m.toFixed(2) + '/' + d.sd.toFixed(2) + '/' + d.a.toFixed(3);

/** Score odds for a list of candidates: per candidate, the chance he scores the most of the group, the chance the first of
 *  them outscores him, and his 10th, 50th and 90th percentile scores. */
function ssSlotOdds(cands, dists, salt) {
  const key = 'slot|' + salt + '|' + dists.map(ssKeyOf).join(',');
  return ssMemo(key, () => {
    const n = SS_SLOT_RUNS, k = dists.length;
    seedRng(ssHash(key));
    const wins = new Float64Array(k), beat = new Float64Array(k), mean_ = new Float64Array(k), samples = dists.map(() => new Float32Array(n));
    for (let r = 0; r < n; r++) {
      let top = -1, tied = 0;
      const sc = new Array(k);
      for (let j = 0; j < k; j++) {
        const s = ssDraw(dists[j]); sc[j] = s; samples[j][r] = s; mean_[j] += s;
        if (s > top) { top = s; tied = 1; } else if (s === top) tied++;
      }
      for (let j = 0; j < k; j++) { if (sc[j] === top) wins[j] += 1 / tied; beat[j] += sc[0] > sc[j] ? 1 : sc[0] === sc[j] ? .5 : 0; }
    }
    return {
      p: Array.from(wins, w => w / n), beat: Array.from(beat, w => w / n),
      mean: Array.from(mean_, v => v / n),
      q: samples.map(arr => {
        const s = Array.from(arr).sort((a, b) => a - b), at = f => s[clamp(Math.floor(f * (n - 1)), 0, n - 1)];
        return { lo: at(0.1), mid: at(0.5), hi: at(0.9) };
      })
    };
  });
}

/** How far a player's blend may be from what he is really worth this week: the usual miss, and a little more when the two
 *  projections disagree. Only a little: over the same two seasons (6,727 player-weeks with both), pairs whose projections were
 *  3 or more apart still delivered about three quarters of the gap between them. */
function ssCallErr(all) {
  const a = all.per.sleeper, b = all.per.espn, gap = a !== null && a !== undefined && b !== null && b !== undefined ? (a - b) / 2 : 0;
  return Math.sqrt(PROJ_ERR * PROJ_ERR + gap * gap / 9);
}
/** The chance the first of two men is really the better start: their expected scores `a` and `b`, each off by its own error. */
function ssCallSure(a, errA, b, errB) {
  const z = (a - b) / Math.hypot(errA, errB), t = 1 / (1 + .2316419 * Math.abs(z));
  const tail = .3989423 * Math.exp(-z * z / 2) * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - tail : tail;
}

/** Win odds for the week against the real opponent, for the lineup as recommended and for every
 *  single swap of one slot's player for one of its alternatives. `plan` is the list of slots from
 *  startSitPlan, each with its candidates (the recommended player first) and their distributions.
 *  Returns null when there is nothing to play for: a finished week, or no opponent on the schedule. */
function ssWeekOdds(T, wk, plan) {
  const live = wk === S.liveWeek;
  if (!live && wk <= S.lastPlayed) return null;
  const game = (schedule()[wk - 1] || []).find(g => g.indexOf(T.rosterId) >= 0);
  if (!game) return null;
  const opp = S.teamById[game[0] === T.rosterId ? game[1] : game[0]];
  if (!opp) return null;
  const lo = liveRoster(opp, wk);

  // my side: one distribution per player, a fixed score for what is already banked
  const dist = new Map();       // player id -> distribution (drawn once a run, shared by every scenario)
  let banked = 0;
  const base = [];              // ids that make up the recommended lineup's open draws
  const extra = [];             // in-progress players: only the rest of their game is still open
  plan.forEach(sl => {
    if (!sl.rec) return;
    if (sl.locked) {
      const v = liveValue(sl.rec, wk);
      banked += v.banked;
      if (v.open > 0.05) extra.push({ m: v.open, sd: volFromMean(sl.rec.pos, v.open), a: 1, zero: false });
      return;
    }
    base.push(sl.rec.id);
    sl.cands.forEach((p, j) => { if (!dist.has(p.id)) dist.set(p.id, sl.conf ? sl.conf.dists[j] : ssDist(p, wk)); });
  });
  // every single swap: slot index, candidate index, and the two ids involved
  const swaps = [];
  plan.forEach((sl, i) => {
    if (sl.locked || !sl.rec) return;
    for (let j = 1; j < sl.cands.length; j++) swaps.push({ i, j, out: sl.rec.id, inn: sl.cands[j].id });
  });
  const opps = lo.open.map(r => ({ m: r.used, sd: volFromMean(r.p.pos, r.used), a: 1, zero: false }));

  const key = ['week', T.rosterId, opp.rosterId, wk, banked.toFixed(1), lo.banked.toFixed(1),
    base.map(id => id + ':' + ssKeyOf(dist.get(id))).join(','),
    swaps.map(s => s.inn + ':' + ssKeyOf(dist.get(s.inn))).join(','),
    extra.map(ssKeyOf).join(','), opps.map(ssKeyOf).join(',')].join('|');
  return ssMemo(key, () => {
    const n = SS_WEEK_RUNS, ids = Array.from(dist.keys());
    seedRng(ssHash(key));
    const drawn = new Map();
    let winBase = 0; const winSwap = new Float64Array(swaps.length);
    let marginSum = 0;
    for (let r = 0; r < n; r++) {
      for (let u = 0; u < ids.length; u++) drawn.set(ids[u], ssDraw(dist.get(ids[u])));
      let open = 0;
      for (let u = 0; u < base.length; u++) open += drawn.get(base[u]);
      for (let u = 0; u < extra.length; u++) open += ssDraw(extra[u]);
      const swingMe = Math.max(0.55, 1 + 0.05 * gauss());
      let oppOpen = 0;
      for (let u = 0; u < opps.length; u++) oppOpen += ssDraw(opps[u]);
      const swingOpp = Math.max(0.55, 1 + 0.05 * gauss());
      const them = lo.banked + Math.max(0, oppOpen * swingOpp);
      const me = banked + Math.max(0, open * swingMe);
      winBase += me > them ? 1 : me === them ? 0.5 : 0;
      marginSum += me - them;
      for (let s = 0; s < swaps.length; s++) {
        const sw = swaps[s];
        const mine = banked + Math.max(0, (open - drawn.get(sw.out) + drawn.get(sw.inn)) * swingMe);
        winSwap[s] += mine > them ? 1 : mine === them ? 0.5 : 0;
      }
    }
    const bySlot = {};
    swaps.forEach((sw, s) => { (bySlot[sw.i] = bySlot[sw.i] || {})[sw.j] = winSwap[s] / n; });
    return { opp, pWin: winBase / n, margin: marginSum / n, bySlot, runs: n, live };
  });
}

/** One sentence on what this slot's call is worth to your odds, and when the answer is not simply "the higher projection". */
function ssInsight(sl) {
  if (sl.kind === 'must' || !sl.conf || sl.winBase === null || sl.winBase === undefined || !sl.odds) return null;
  const base = sl.winBase, rec = sl.cands[0];
  const ds = sl.cands.map((p, j) => j === 0 ? 0 : sl.odds[j] - base);
  let best = 0; ds.forEach((d, j) => { if (d > ds[best]) best = j; });
  const pts = x => (x * 100).toFixed(1);
  let text;
  if (best > 0 && ds[best] >= 0.005) {
    const alt = sl.cands[best], q = sl.conf.sim.q, mean_ = sl.conf.sim.mean;
    const lower = mean_[0] - mean_[best] > 0.05;
    let why = '';
    if (lower && base < 0.5 && q[best].hi > q[0].hi) why = ' You are the underdog this week, so his higher ceiling is worth more than the points.';
    else if (lower && base > 0.5 && q[best].lo > q[0].lo) why = ' You are the favorite this week, so his steadier floor is worth more than the points.';
    text = 'Starting ' + alt.name + ' instead adds ' + pts(ds[best]) + ' points of win chance' + (lower ? ', even though he projects ' + fmt(mean_[0] - mean_[best], 1) + ' lower' : '') + '.' + why;
  } else {
    const worst = Math.min(...ds.slice(1)), top = Math.max(...ds.slice(1));
    text = Math.max(Math.abs(worst), Math.abs(top)) < 0.003
      ? 'This call barely moves your odds: under 0.3 points of win chance either way.'
      : 'Starting ' + rec.name + ' is the better call here: the alternatives cost you ' + pts(-top) + (Math.abs(worst - top) >= 0.001 ? ' to ' + pts(-worst) : '') + ' points of win chance.';
  }
  return h('div.sspc-insight.tiny', h('b', 'For your odds. '), text);
}
