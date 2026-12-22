"use strict";
/* ==================================================================
   Simulation kernel — the random numbers and the season loop, and nothing else.
   It reads no page state and touches no DOM, so the same file runs on the page
   (as a fallback) and inside the simulation worker. prepareSim() in
   simulation.js turns the league into a plain-data job; createSimRun() plays it.
   ================================================================== */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const BUST_RATE = 0.012;               // starter unexpectedly inactive / knocked out early
/* fast RNG + gaussian */
let _rs = 88675123 >>> 0;
function rnd() { _rs ^= _rs << 13; _rs >>>= 0; _rs ^= _rs >> 17; _rs ^= _rs << 5; _rs >>>= 0; return _rs / 4294967296; }
let _spare = null;
/* Reseeding must also discard the cached Box-Muller spare, otherwise a run can
   open with a deviate left over from whatever ran before it and two same-seed
   runs diverge — which would quietly break every paired before/after comparison. */
function seedRng(s) { _rs = (s >>> 0) || 88675123; _spare = null; }
function gauss() {
  if (_spare !== null) { const v = _spare; _spare = null; return v; }
  let u, v, s;
  do { u = rnd() * 2 - 1; v = rnd() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
  const m = Math.sqrt(-2 * Math.log(s) / s); _spare = v * m; return u * m;
}

/** The generator's whole state, so a run that is played in slices can put it back each time. */
function rngGet() { return [_rs, _spare]; }
function rngSet(s) { _rs = s[0]; _spare = s[1]; }

/* ================= gamma sampling =================
   Weekly fantasy scores are right-skewed and never negative. A truncated normal
   gets both wrong: it piles mass at exactly zero and makes the low tail far too
   fat, which is where absurd 20-point team weeks came from. Gamma has the right
   shape — bounded below, long upper tail — for the same mean and spread. */
function gammaShape(k) {               // Marsaglia–Tsang, unit scale
  if (k < 1) { const u = Math.max(1e-12, rnd()); return gammaShape(1 + k) * Math.pow(u, 1 / k); }
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (let guard = 0; guard < 200; guard++) {
    let x, v;
    do { x = gauss(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = rnd();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(Math.max(1e-12, u)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
  return d;
}
/** Draw one weekly score for a mean and standard deviation. */
function drawScore(mu, sd) {
  if (!(mu > 0.05)) return 0;
  const s = Math.max(0.35, sd);
  const k = (mu / s) * (mu / s);
  return gammaShape(k) * (s * s / mu);
}

/** Where each seed sits in a fixed bracket, top to bottom: 1, 8, 4, 5, 2, 7, 3, 6 for eight slots.
 *  Neighbours play each other and the winners of neighbouring games meet next. Seeds past the
 *  size of the field are byes. */
function fixedSlots(teams) {
  const size = 1 << Math.ceil(Math.log2(Math.max(2, teams)));
  let order = [1];
  while (order.length < size) { const m = order.length * 2 + 1; order = order.flatMap(x => [x, m - x]); }
  return order;
}

/* One simulation, playable in slices. step(k) plays the next k seasons; the generator is put
   back before and saved after every slice, so whatever else draws random numbers between
   slices (a redraw, say) cannot change the result. */
function createSimRun(job) {
  const { nSims, n, idOf, sched, fromWeek, onlyWeek, regEnd, playoffTeams, divOf, nDiv, baseW, baseP, starters, fallbackWk, levGames, nG } = job;
  const PO = job.po || null;           // the league's real bracket, when it has been drawn
  const acc = {
    wins: new Float64Array(n), pts: new Float64Array(n), playoff: new Float64Array(n),
    bye: new Float64Array(n), semi: new Float64Array(n), final: new Float64Array(n),
    title: new Float64Array(n), seed: new Float64Array(n), best: new Float64Array(n).fill(99), worst: new Float64Array(n),
    winDist: Array.from({ length: n }, () => new Float64Array(regEnd + 1)),
    weekWin: new Float64Array(n), weekPts: new Float64Array(n), weekTop: new Float64Array(n),
    weekScores: Array.from({ length: n }, () => []),
    // --- expanded instrumentation ---
    seedDist: Array.from({ length: n }, () => new Float64Array(n + 1)),
    allPlay: new Float64Array(n),          // all-play wins over the simulated weeks
    allPlayGames: 0,                       // (n-1) x weeks simulated, same for everyone
    simWins: new Float64Array(n),          // wins earned in the simulated weeks only
    oppPts: new Float64Array(n), oppGames: new Float64Array(n),   // rest-of-season SOS
    ptsRuns: Array.from({ length: n }, () => []),                 // season PF per run
    fieldAt: Array.from({ length: n }, () => new Float64Array(regEnd + 2)),  // in the field after week w
    aliveAt: Array.from({ length: n }, () => new Float64Array(regEnd + 2)),  // can still reach the cut
    knockedBy: new Float64Array(n * n),    // [loser*n + winner] in the bracket
    draftSum: new Float64Array(n),         // next draft: summed slot across runs
    draftDist: Array.from({ length: n }, () => new Float64Array(n + 1)),
    finalVs: new Float64Array(n * n),      // met in the title game
    poWins: new Float64Array(n),           // playoff games won
    // leverage: for each game in the next week, each side's odds when they win vs lose
    lev: levGames.map(() => ({ nA: 0, nB: 0, poAw: 0, poAl: 0, poBw: 0, poBl: 0, tiAw: 0, tiAl: 0, tiBw: 0, tiBl: 0 }))
  };
  seedRng(job.seed);
  let rngState = rngGet();

  const score = (i, wk) => {
    const byWeek = starters[wk] || starters[fallbackWk];
    if (!byWeek) return 0;
    const cell = byWeek[i]; const st = cell.arr; let s = 0;
    for (let k = 0; k < st.length; k++) {
      if (rnd() < BUST_RATE) continue;         // starter inactive or knocked out early
      s += drawScore(st[k].m, st[k].sd);
    }
    return cell.banked + Math.max(0, s * Math.max(0.55, 1 + 0.05 * gauss()));
  };

  /* Seeding order for a given win/points state. Division winners take the top
     seeds where the league uses divisions, which is Sleeper's default. */
  const standingsOrder = (w, p) => {
    let order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (w[b] - w[a]) || (p[b] - p[a]));
    if (nDiv > 1) {
      const seen = new Set(), winners = [];
      for (const i of order) { const d = divOf[i]; if (d && !seen.has(d)) { seen.add(d); winners.push(i); } }
      const wset = new Set(winners);
      order = winners.concat(order.filter(i => !wset.has(i)));
    }
    return order;
  };
  const simWeeks = Math.max(0, regEnd - fromWeek + 1);
  acc.allPlayGames = simWeeks * Math.max(1, n - 1);
  const levIdx = {};   // week|a|b -> index into acc.lev
  levGames.forEach((g, gi) => { levIdx[g.week + '|' + g.a + '|' + g.b] = gi; });

  let done = 0;
  const step = (count) => {
    rngSet(rngState);
    const end = Math.min(nSims, done + count);
    for (let sim = done; sim < end; sim++) {
      const w = baseW.slice(), p = baseP.slice();
      const levWon = new Int8Array(nG).fill(-1);
      if (onlyWeek) {
        const games = sched[onlyWeek - 1] || [];
        const sc = new Float64Array(n);
        for (let i = 0; i < n; i++) { sc[i] = score(i, onlyWeek); acc.weekPts[i] += sc[i]; acc.weekScores[i].push(sc[i]); }
        let top = 0; for (let i = 1; i < n; i++) if (sc[i] > sc[top]) top = i;
        acc.weekTop[top]++;
        games.forEach(([a, b]) => {
          const ia = idOf[a], ib = idOf[b]; if (ia === undefined || ib === undefined) return;
          if (sc[ia] > sc[ib]) acc.weekWin[ia]++; else if (sc[ib] > sc[ia]) acc.weekWin[ib]++; else { acc.weekWin[ia] += .5; acc.weekWin[ib] += .5; }
        });
        continue;
      }
      for (let wk = fromWeek; wk <= regEnd; wk++) {
        const games = sched[wk - 1] || [];
        const sc = new Float64Array(n);
        for (let i = 0; i < n; i++) sc[i] = score(i, wk);
        for (let i = 0; i < n; i++) p[i] += sc[i];
        // all-play: how many teams you would have beaten this week. Comparing this
        // with the games you actually won is what separates a good team from a
        // lucky one, and it costs one sort a week.
        const byScore = Array.from({ length: n }, (_, i) => i).sort((a, b) => sc[b] - sc[a]);
        for (let r = 0; r < n; r++) acc.allPlay[byScore[r]] += (n - 1 - r);
        games.forEach(([a, b]) => {
          const ia = idOf[a], ib = idOf[b]; if (ia === undefined || ib === undefined) return;
          acc.oppPts[ia] += sc[ib]; acc.oppPts[ib] += sc[ia]; acc.oppGames[ia]++; acc.oppGames[ib]++;
          let res;
          if (sc[ia] > sc[ib]) { w[ia]++; res = 0; }
          else if (sc[ib] > sc[ia]) { w[ib]++; res = 1; }
          else { w[ia] += .5; w[ib] += .5; res = -1; }
          if (nG) { const gi = levIdx[wk + '|' + a + '|' + b]; if (gi !== undefined) levWon[gi] = res; }
        });
        // where everyone stands with the season paused here
        const ord = standingsOrder(w, p);
        for (let s = 0; s < playoffTeams && s < n; s++) acc.fieldAt[ord[s]][wk]++;
        // still able to reach the cut line on wins alone — an approximation, since
        // it ignores who plays whom from here, but it is the shape of a magic number
        const cut = w[ord[Math.min(playoffTeams, n) - 1]];
        const left = regEnd - wk;
        for (let i = 0; i < n; i++) if (w[i] + left >= cut) acc.aliveAt[i][wk]++;
      }
      for (let i = 0; i < n; i++) { acc.simWins[i] += w[i] - baseW[i]; acc.ptsRuns[i].push(p[i]); }
      const order = standingsOrder(w, p);
      for (let s = 0; s < n; s++) {
        const i = order[s];
        acc.wins[i] += w[i]; acc.pts[i] += p[i]; acc.seed[i] += s + 1;
        if (s + 1 < acc.best[i]) acc.best[i] = s + 1;
        if (s + 1 > acc.worst[i]) acc.worst[i] = s + 1;
        const wi = clamp(Math.round(w[i]), 0, regEnd); acc.winDist[i][wi] += 1;
        acc.seedDist[i][s + 1]++;
      }
      let field, champ;
      // how far each playoff team got, which is what orders the back half of the
      // draft: -1 never made it, then 1 for a first-round exit upward
      const exit = new Int16Array(n).fill(-1);
      if (PO) {
        /* The real bracket. Games that have been decided stay decided; the rest are played
           from whoever is still in it, a round at a time, in the weeks Sleeper plays them. */
        field = PO.field.slice();
        field.forEach(i => acc.playoff[i]++);
        PO.byes.forEach(i => acc.bye[i]++);
        const res = {};
        const R = PO.rounds.length;
        const roundScore = (i, rd) => {
          let t = 0;
          for (let k = 0; k < rd.weeks.length; k++) { const w = rd.weeks[k]; t += PO.actual[w] ? PO.actual[w][i] : score(i, w); }
          return t;
        };
        for (let ri = 0; ri < R; ri++) {
          const rd = PO.rounds[ri];
          for (let gi = 0; gi < rd.games.length; gi++) {
            const g = rd.games[gi];
            let a = g.a, b = g.b;
            if (a < 0 && g.af >= 0 && res[g.af]) a = g.ak === 'w' ? res[g.af].w : res[g.af].l;
            if (b < 0 && g.bf >= 0 && res[g.bf]) b = g.bk === 'w' ? res[g.bf].w : res[g.bf].l;
            if (a < 0 || b < 0) continue;
            let win = g.win;
            if (win < 0) win = roundScore(a, rd) >= roundScore(b, rd) ? a : b;
            const lose = win === a ? b : a;
            res[g.id] = { w: win, l: lose };
            if (g.lev >= 0) levWon[g.lev] = win === idOf[levGames[g.lev].a] ? 0 : 1;
            if (!g.main) continue;
            acc.knockedBy[lose * n + win]++; acc.poWins[win]++;
            exit[lose] = rd.r;
            if (R > 1 && rd.r === R - 1) { acc.semi[a]++; acc.semi[b]++; }
            if (rd.r === R) { acc.final[a]++; acc.final[b]++; acc.finalVs[a * n + b]++; acc.finalVs[b * n + a]++; }
          }
        }
        const fin = PO.final >= 0 ? res[PO.final] : null;
        champ = fin ? fin.w : undefined;
        if (champ !== undefined) { acc.title[champ]++; exit[champ] = R + 1; }
      } else {
      field = order.slice(0, playoffTeams);
      field.forEach(i => acc.playoff[i]++);
      let roundNo = 0;
      let round = field.slice();
      const byes = (1 << Math.ceil(Math.log2(Math.max(2, playoffTeams)))) - playoffTeams;
      if (byes > 0) round.slice(0, byes).forEach(i => acc.bye[i]++);
      let pwk = regEnd + 1;
      if (!job.reseed) {
        /* A fixed bracket, which is Sleeper's default: every seed has a slot and winners move
           up the page. With six teams that is 1 against whoever wins 4 v 5 and 2 against
           whoever wins 3 v 6, whatever else happened. */
        let cur = fixedSlots(playoffTeams).map(sd => sd <= field.length ? field[sd - 1] : -1);
        let semiDone = false;
        while (cur.length > 1) {
          if (!semiDone && cur.length <= 4) { semiDone = true; cur.forEach(i => { if (i >= 0) acc.semi[i]++; }); }
          if (cur.length === 2 && cur[0] >= 0 && cur[1] >= 0) {
            acc.final[cur[0]]++; acc.final[cur[1]]++; acc.finalVs[cur[0] * n + cur[1]]++; acc.finalVs[cur[1] * n + cur[0]]++;
          }
          roundNo++;
          const nx = [];
          for (let k = 0; k < cur.length; k += 2) {
            const a = cur[k], b = cur[k + 1];
            if (a < 0 || b < 0) { nx.push(a < 0 ? b : a); continue; }
            const aWins = score(a, pwk) >= score(b, pwk);
            const win = aWins ? a : b, lose = aWins ? b : a;
            acc.knockedBy[lose * n + win]++; acc.poWins[win]++;
            exit[lose] = roundNo;
            nx.push(win);
          }
          cur = nx; pwk++;
        }
        champ = cur[0];
      } else {
      /* Re-seeding, for leagues that ask for it: each round pairs the best seed left with the worst. */
      const play = (list, wk) => {
        const nx = [];
        const arr = list.slice();
        roundNo++;
        if (arr.length % 2 === 1) nx.push(arr.shift());
        for (let i = 0; i < arr.length / 2; i++) {
          const a = arr[i], b = arr[arr.length - 1 - i];
          const aWins = score(a, wk) >= score(b, wk);
          const win = aWins ? a : b, lose = aWins ? b : a;
          acc.knockedBy[lose * n + win]++; acc.poWins[win]++;
          exit[lose] = roundNo;
          nx.push(win);
        }
        return nx.sort((x, y) => field.indexOf(x) - field.indexOf(y));
      };
      if (byes > 0 && round.length > 2) {
        const seeded = round.slice(0, byes), rest = round.slice(byes);
        round = seeded.concat(play(rest, pwk)).sort((x, y) => field.indexOf(x) - field.indexOf(y));
        pwk++;
      }
      while (round.length > 4) { round = play(round, pwk); pwk++; }
      round.forEach(i => acc.semi[i]++);
      while (round.length > 2) { round = play(round, pwk); pwk++; }
      round.forEach(i => acc.final[i]++);
      if (round.length === 2) { acc.finalVs[round[0] * n + round[1]]++; acc.finalVs[round[1] * n + round[0]]++; }
      while (round.length > 1) { round = play(round, pwk); pwk++; }
      champ = round[0];
      }
      if (champ !== undefined) { acc.title[champ]++; exit[champ] = roundNo + 1; }
      }

      /* Next year's draft order: everyone who missed the playoffs picks first, by the
         league's rule (record or max points for, the other breaking a tie), and the playoff
         teams follow in the order they went out, champion last, the rule splitting
         teams that went out in the same round. */
      {
        const miss = [], made = [];
        for (let i = 0; i < n; i++) (exit[i] >= 0 ? made : miss).push(i);
        // the league's rule (Draft Board): max points for first, or record first, the other breaking a tie
        const gap = job.maxGap || [], mp = (i) => p[i] + (gap[i] || 0);   // max points for, as near as a simulated season gets
        const rule = job.draftRule === 'pf' ? ((a, b) => (mp(a) - mp(b)) || (w[a] - w[b])) : ((a, b) => (w[a] - w[b]) || (mp(a) - mp(b)));
        miss.sort(rule);
        made.sort((a, b) => (exit[a] - exit[b]) || rule(a, b));
        const dOrder = miss.concat(made);
        for (let sl = 0; sl < n; sl++) { acc.draftSum[dOrder[sl]] += sl + 1; acc.draftDist[dOrder[sl]][sl + 1]++; }
      }

      /* Leverage. One pass of the same simulation answers "what does this week's
         game actually do to my season": condition the final outcome on who won
         each of this week's games. No extra runs — the sims are already there. */
      if (nG) {
        const made = new Uint8Array(n); field.forEach(i => made[i] = 1);
        for (let gi = 0; gi < nG; gi++) {
          const r = levWon[gi]; if (r < 0) continue;      // a tie tells us nothing either way
          const ia = idOf[levGames[gi].a], ib = idOf[levGames[gi].b];
          const L = acc.lev[gi];
          if (r === 0) { L.nA++; L.poAw += made[ia]; L.poBl += made[ib]; L.tiAw += (champ === ia ? 1 : 0); L.tiBl += (champ === ib ? 1 : 0); }
          else { L.nB++; L.poBw += made[ib]; L.poAl += made[ia]; L.tiBw += (champ === ib ? 1 : 0); L.tiAl += (champ === ia ? 1 : 0); }
        }
      }
    }
    done = end;
    rngState = rngGet();
  };
  return { acc, step, finished: () => done >= nSims, progress: () => nSims ? done / nSims : 1 };
}
