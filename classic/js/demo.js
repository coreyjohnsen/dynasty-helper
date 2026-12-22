"use strict";
/* ================= the demo league =================
   A league for anyone without a Sleeper one to hand: twelve invented managers, rosters drafted from real players at
   today's FantasyCalc prices, and a made-up season that is always part-way through week 9. It answers the same requests a
   real league would, so every page runs its normal code; only the answers come from here instead of Sleeper.
   Everything is worked out from fixed seeds, so it is the same league on every visit until prices move. */
const DEMO_ID = '999999999999999999999';        // longer than any Sleeper ID, so it can never be somebody's league
const DEMO = { on: false, build: null };
function demoOn() { return DEMO.on; }
const DEMO_WEEK = 9, DEMO_TEAMS = 12;
const DEMO_SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'];
const DEMO_NAMES = [
  ['labrat', 'The Lab Rats'], ['fourthandlong', 'Fourth & Long'], ['wafflehouse', 'Waffle House Rules'], ['benchmob', 'Bench Mob'],
  ['tankcommander', 'Tank Commander'], ['pickhoarder', 'Pick Hoarders'], ['hailmaryann', 'Hail Mary Ann'], ['thepuntgod', 'The Punt Gods'],
  ['redzoneron', 'Red Zone Ron'], ['couchcoach', 'Couch Coaches'], ['twominutetom', 'Two Minute Drill'], ['gravytrain', 'Gravy Train']
];
const DEMO_NFL = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];
/** A repeatable random number from 0 to 1 for any name. */
function demoRand(name) {
  let a = hashStr('demo:' + name) >>> 0;
  a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
}
/** The season it is, or was most recently: January and February still belong to last year's. */
function demoSeason() { const d = new Date(); return d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear(); }

function demoLeague() {
  return {
    league_id: DEMO_ID, name: 'Demo League', season: String(demoSeason()), status: 'in_season', sport: 'nfl', avatar: null, previous_league_id: null,
    total_rosters: DEMO_TEAMS, roster_positions: DEMO_SLOTS.concat(Array(14).fill('BN')),
    // projections are handed over as one number per player, so the scoring only has to turn that number back into points
    scoring_settings: { rec: 1, pass_td: 4, pass_yd: 0.04, rush_yd: 0.1, rec_yd: 0.1, rush_td: 6, rec_td: 6 },
    settings: { type: 2, playoff_week_start: 15, playoff_teams: 6, num_teams: DEMO_TEAMS, draft_rounds: 4, waiver_type: 2, waiver_budget: 100, trade_deadline: 12, taxi_slots: 0, reserve_slots: 0 }
  };
}

/** Eighteen weeks of NFL games: everyone plays once a week except on a bye somewhere in weeks 5 to 12. */
function demoSchedule() {
  const byWeek = {}, byes = {};
  DEMO_NFL.slice().sort((a, b) => demoRand('bye' + a) - demoRand('bye' + b)).forEach((t, i) => { const w = 5 + Math.floor(i / 4); (byes[w] = byes[w] || []).push(t); });
  for (let w = 1; w <= 18; w++) {
    const on = DEMO_NFL.filter(t => !(byes[w] || []).includes(t)).sort((a, b) => demoRand('g' + w + a) - demoRand('g' + w + b));
    byWeek[w] = []; for (let i = 0; i + 1 < on.length; i += 2) byWeek[w].push([on[i], on[i + 1]]);
  }
  return byWeek;
}
/** Where each game of week 9 has got to: most are over, two are being played, the late ones have not started. */
function demoGameState(week, i, n) {
  if (week < DEMO_WEEK) return 'complete';
  if (week > DEMO_WEEK) return 'pre_game';
  return i < Math.floor(n / 2) ? 'complete' : i < Math.floor(n / 2) + 2 ? 'in_game' : 'pre_game';
}

async function demoBuild() {
  const lg = demoLeague(), vals = await loadValues(detectFormat(lg));
  const pool = vals.filter(r => r && r.player && r.player.sleeperId && POS4.includes(r.player.position))
    .map(r => ({ id: String(r.player.sleeperId), pos: r.player.position, team: r.player.maybeTeam || null, v: r.value || 0, rv: r.redraftValue || 0, yoe: r.player.maybeYoe }));
  const mean = {};
  POS4.forEach(pos => pool.filter(p => p.pos === pos).sort((a, b) => b.rv - a.rv || b.v - a.v).forEach((p, i) => { mean[p.id] = p.rv > 0 ? curveLookup(pos, i + 1) : 1.5; }));
  const sched = demoSchedule(), stateOf = {}, oppOf = {};
  for (const w in sched) sched[w].forEach(([h, a], i) => {
    const st = demoGameState(+w, i, sched[w].length);
    (stateOf[w] = stateOf[w] || {})[h] = st; stateOf[w][a] = st;
    (oppOf[w] = oppOf[w] || {})[h] = [a, true]; oppOf[w][a] = [h, false];
  });
  // Projection and score for any player in any week. A player with no NFL team plays nobody, so he projects for nothing.
  const proj = (p, w) => p.team && oppOf[w][p.team] ? Math.round(mean[p.id] * (0.86 + 0.28 * demoRand('p' + p.id + w)) * 10) / 10 : null;
  const score = (p, w) => {
    const m = proj(p, w); if (m === null) return 0;
    const full = Math.max(0, Math.round(m * (0.25 + 1.5 * demoRand('s' + p.id + w)) * 10) / 10), st = stateOf[w][p.team];
    return st === 'complete' ? full : st === 'in_game' ? Math.round(full * 0.55 * 10) / 10 : 0;
  };

  // a startup draft: snake order, each manager a little wrong about everybody, nobody stockpiling one position
  const rosters = Array.from({ length: DEMO_TEAMS }, () => []), cap = { QB: 4, RB: 8, WR: 9, TE: 3 }, left = pool.slice().sort((a, b) => b.v - a.v).slice(0, 330);
  for (let r = 0; r < 24; r++) for (let k = 0; k < DEMO_TEAMS; k++) {
    const t = r % 2 ? DEMO_TEAMS - 1 - k : k, have = rosters[t];
    let best = -1, bv = -1;
    for (let i = 0; i < Math.min(left.length, 60); i++) {
      const p = left[i]; if (have.filter(x => x.pos === p.pos).length >= cap[p.pos]) continue;
      // half the managers draft for this year, half for the years after; the visitor's team is one of the first kind, so the
      // season it opens on is worth playing
      const taste = (t === 0 || t % 2 ? 0.55 * p.v + 0.75 * p.rv : 1.25 * p.v + 0.05 * p.rv) * (0.8 + 0.4 * demoRand('taste' + t + p.id));
      if (taste > bv) { bv = taste; best = i; }
    }
    if (best >= 0) have.push(left.splice(best, 1)[0]);
  }

  // who plays whom, by rotation
  const games = {};
  for (let w = 1; w <= 14; w++) {
    const rest = Array.from({ length: DEMO_TEAMS - 1 }, (_, i) => i + 1), k = (w - 1) % rest.length, ring = [0].concat(rest.slice(k), rest.slice(0, k));
    games[w] = []; for (let i = 0; i < DEMO_TEAMS / 2; i++) games[w].push([ring[i], ring[DEMO_TEAMS - 1 - i]]);
  }
  const matchups = {}, rec = rosters.map(() => ({ w: 0, l: 0, t: 0, f: 0, a: 0, m: 0 }));
  for (let w = 1; w <= 14; w++) {
    const rows = rosters.map((ps, t) => {
      const val = p => proj(p, w) || 0;
      const set = optimalLineup(ps, val, DEMO_SLOTS).map(x => x.player);
      if (w === DEMO_WEEK && t === 0) {
        // your own lineup has one mistake left in it, so the "what to do" card has something to say
        const i = set.findIndex((p, j) => p && DEMO_SLOTS[j] === 'WR' && stateOf[w][p.team] === 'pre_game');
        const sub = i < 0 ? null : ps.filter(p => p.pos === 'WR' && !set.includes(p) && proj(p, w) !== null && stateOf[w][p.team] === 'pre_game').sort((a, b) => val(b) - val(a))[0];
        if (sub) set[i] = sub;
      }
      const pts = {}; ps.forEach(p => { pts[p.id] = w <= DEMO_WEEK ? score(p, w) : 0; });
      const total = Math.round(sum(set.map(p => p ? pts[p.id] : 0)) * 100) / 100;
      return { roster_id: t + 1, players: ps.map(p => p.id), starters: set.map(p => p ? p.id : '0'), players_points: pts, starters_points: set.map(p => p ? pts[p.id] : 0), points: total,
        _max: w < DEMO_WEEK ? sum(optimalLineup(ps, p => pts[p.id], DEMO_SLOTS).map(x => x.player ? pts[x.player.id] : 0)) : 0 };
    });
    games[w].forEach(([a, b], i) => {
      rows[a].matchup_id = i + 1; rows[b].matchup_id = i + 1;
      if (w >= DEMO_WEEK) return;
      const A = rec[a], B = rec[b], pa = rows[a].points, pb = rows[b].points;
      if (pa > pb) { A.w++; B.l++; } else if (pb > pa) { B.w++; A.l++; } else { A.t++; B.t++; }
      A.f += pa; A.a += pb; A.m += rows[a]._max; B.f += pb; B.a += pa; B.m += rows[b]._max;
    });
    matchups[w] = rows;
  }

  // two trades that explain where four of today's players came from, and one first-round pick that moved
  const day = 864e5, now = Date.now(), season = demoSeason();
  const near = (t, v) => rosters[t].slice(3, 16).sort((a, b) => Math.abs(a.v - v) - Math.abs(b.v - v))[0];
  const swap = (id, a, b, when, picks) => {
    const x = rosters[a][5], y = near(b, x.v);
    return { transaction_id: id, type: 'trade', status: 'complete', created: when, status_updated: when, leg: DEMO_WEEK - 1, creator: 'demo-' + (a + 1), roster_ids: [a + 1, b + 1],
      adds: { [x.id]: a + 1, [y.id]: b + 1 }, drops: { [x.id]: b + 1, [y.id]: a + 1 }, draft_picks: picks || [], waiver_budget: [] };
  };
  const moved = { season: String(season + 1), round: 1, roster_id: 5, previous_owner_id: 5, owner_id: 6 };
  const trades = [swap('demo-t1', 2, 8, now - 2 * day), swap('demo-t2', 5, 4, now - 9 * day, [moved])];

  const rookies = pool.filter(p => p.yoe === 0).sort((a, b) => b.v - a.v).slice(0, DEMO_TEAMS * 4);
  const owner = {}; rosters.forEach((ps, t) => ps.forEach(p => { owner[p.id] = t + 1; }));
  const slots = {}; for (let i = 1; i <= DEMO_TEAMS; i++) slots[i] = ((i * 5) % DEMO_TEAMS) + 1;
  const draft = { draft_id: 'demo-draft', league_id: DEMO_ID, season: String(season), status: 'complete', type: 'linear', sport: 'nfl', start_time: now - 120 * day,
    settings: { rounds: 4, teams: DEMO_TEAMS }, slot_to_roster_id: slots };
  // a few picks go out of order, as they do
  const taken = rookies.slice().sort((a, b) => (rookies.indexOf(a) + 7 * demoRand('rk' + a.id)) - (rookies.indexOf(b) + 7 * demoRand('rk' + b.id)));
  const picks = taken.map((p, i) => ({ draft_id: 'demo-draft', pick_no: i + 1, round: Math.floor(i / DEMO_TEAMS) + 1, draft_slot: i % DEMO_TEAMS + 1,
    roster_id: slots[i % DEMO_TEAMS + 1], picked_by: 'demo-' + slots[i % DEMO_TEAMS + 1], player_id: p.id, metadata: {} }));

  return { lg, pool, proj, score, sched, stateOf, oppOf, rosters, matchups, rec, trades, moved, draft, picks };
}
function demoData() {
  if (!DEMO.build) DEMO.build = demoBuild().catch(e => { DEMO.build = null; throw e; });
  return DEMO.build;
}
/** Every priced player's points in a week, for the pages that look up past form. */
async function demoWeekPoints(week) {
  const D = await demoData(), out = {};
  D.pool.forEach(p => { if (week <= DEMO_WEEK && D.proj(p, week) !== null) out[p.id] = D.score(p, week); });
  return out;
}

/** The answer to one request, or undefined for the ones that should go out as usual (prices, the player list, injuries). */
async function demoAnswer(url) {
  const m = /^https:\/\/api\.sleeper\.app\/(?:v1\/)?(.*)$/.exec(url); if (!m) return undefined;
  const path = m[1].split('?')[0], season = String(demoSeason());
  if (path === 'players/nfl') return undefined;
  if (path === 'state/nfl') return { season, league_season: season, previous_season: String(+season - 1), season_type: 'regular', week: DEMO_WEEK, display_week: DEMO_WEEK, leg: DEMO_WEEK };
  if (path === 'league/' + DEMO_ID) return demoLeague();
  if (/^user\/.*\/leagues\//.test(path)) return path.endsWith('/' + season) ? [demoLeague()] : [];
  if (/bracket$/.test(path)) return [];
  const D = await demoData(); let q;
  if (path.endsWith('/users')) return DEMO_NAMES.map((n, i) => ({ user_id: 'demo-' + (i + 1), display_name: n[0], avatar: null, metadata: { team_name: n[1] } }));
  if (path.endsWith('/rosters')) return D.rosters.map((ps, i) => {
    const r = D.rec[i], split = (v) => [Math.floor(v), Math.round((v % 1) * 100)];
    const [f, fd] = split(r.f), [a, ad] = split(r.a), [x, xd] = split(r.m);
    return { roster_id: i + 1, owner_id: 'demo-' + (i + 1), players: ps.map(p => p.id), starters: D.matchups[DEMO_WEEK][i].starters, taxi: [], reserve: [], co_owners: [],
      settings: { wins: r.w, losses: r.l, ties: r.t, fpts: f, fpts_decimal: fd, fpts_against: a, fpts_against_decimal: ad, ppts: x, ppts_decimal: xd, waiver_budget_used: Math.round(70 * demoRand('faab' + i)) } };
  });
  if (path.endsWith('/drafts')) return [D.draft];
  if (path.endsWith('/traded_picks')) return [D.moved];
  if (path === 'draft/demo-draft') return D.draft;
  if (path === 'draft/demo-draft/picks') return D.picks;
  if ((q = /\/matchups\/(\d+)$/.exec(path))) return D.matchups[q[1]] || [];
  if ((q = /\/transactions\/(\d+)$/.exec(path))) return +q[1] === DEMO_WEEK - 1 ? D.trades : [];
  if (/^schedule\/nfl\//.test(path)) {
    const out = [], base = Date.now() - DEMO_WEEK * 7 * 864e5;
    for (const w in D.sched) D.sched[w].forEach(([h, a], i) => out.push({ week: +w, home: h, away: a, status: demoGameState(+w, i, D.sched[w].length), date: isoDay(base + w * 7 * 864e5), game_id: 'demo-' + w + '-' + i }));
    return out;
  }
  if ((q = /^scores\/nfl\/.*\/(\d+)$/.exec(path))) {
    const w = +q[1], now = Date.now();
    return (D.sched[w] || []).map(([h, a], i) => {
      const st = demoGameState(w, i, D.sched[w].length), live = st === 'in_game', over = st === 'complete';
      const start = now + (w - DEMO_WEEK) * 7 * 864e5 + (over ? -5 : live ? -1.5 : 3) * 36e5;
      return { game_id: 'demo-' + w + '-' + i, start_time: start, status: st, metadata: { home_team: h, away_team: a, is_over: over, is_in_progress: live, has_started: over || live, quarter_num: live ? 3 : null, quarter: live ? 'Q3' : null } };
    });
  }
  if ((q = /^projections\/nfl\/\d+\/(\d+)$/.exec(path))) {
    const w = +q[1];
    return D.pool.map(p => { const v = D.proj(p, w); return v === null ? null : { player_id: p.id, opponent: D.oppOf[w][p.team][0], is_away_team: !D.oppOf[w][p.team][1], stats: { rush_yd: v * 10 } }; }).filter(Boolean);
  }
  return null;
}
