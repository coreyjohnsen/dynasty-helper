'use strict';
/* A made-up league for the tests: twelve teams part-way through week 8, with invented players, prices, schedule, scores and
   projections, answering the same addresses the app asks. Two leagues share the rosters and differ only in scoring.
   `handle(url)` returns the JSON for a request, null for a 404, or { __status } for a failure. A test can set
   `fail['part of an address'] = { __status: 503 }`, change `sched` or `matchups` mid-game, and read `log`. */
const TEAMS32='ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS'.split(' ');
let seed=7; const R=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};
const F='Marcus Tyler Devin Jordan Caleb Andre Malik Trey Isaiah Cole Bryce Jalen Omar Drew Rashad Quinn Elijah Darius Nico Xavier'.split(' ');
const L='Whitfield Carver Holloway Bankston Pruitt Okafor Lindqvist Ramsey Tolliver Vance Beckham-Ross Hightower Mercer Dunleavy Castellanos Broome Yancey Sutter Ashworth Kimbrough'.split(' ');
const players={}, vals=[]; let id=1000, k=0;
const counts={QB:45,RB:90,WR:120,TE:45};
const all=[];
for(const pos in counts) for(let i=0;i<counts[pos];i++){ id++; const n=F[k%20]+' '+L[(k*7+Math.floor(k/20))%20]; k++;
  const p={id:String(id),pos,n,team:TEAMS32[(i*5+pos.length*3)%32],age:21+Math.floor(R()*12),i}; all.push(p);
  players[p.id]={full_name:n,position:pos,fantasy_positions:[pos],team:p.team,age:p.age,years_exp:p.age-21,search_rank:i,status:'Active',espn_id:id+5000,injury_status:i%17===9?'Out':i%13===7?'Questionable':null,injury_body_part:i%17===9?'Hamstring':null}; }
TEAMS32.forEach(t=>players[t]={full_name:null,first_name:t,last_name:'Defense',position:'DEF',team:t});
all.forEach(p=>{ const s={QB:9500,RB:8600,WR:9800,TE:7000}[p.pos]; p.v=Math.round(s*Math.exp(-p.i/({QB:9,RB:17,WR:24,TE:8}[p.pos]))*(.85+.3*R()));});
all.slice().sort((a,b)=>b.v-a.v).forEach((p,i)=>vals.push({player:{name:p.n,sleeperId:p.id,position:p.pos,maybeTeam:p.team,maybeAge:p.age,maybeYoe:p.age-21},value:p.v,redraftValue:Math.round(p.v*(.6+.7*R())),overallRank:i+1,positionRank:p.i+1,trend30Day:Math.round((R()-.5)*400)}));
for(const y of [2026,2027,2028,2029]) [[1,4500],[2,1800],[3,700],[4,250]].forEach(([r,v])=>{const w=['1st','2nd','3rd','4th'][r-1];
  vals.push({player:{name:`${y} ${w}`,position:'PICK'},value:v}); if(y===2027)[['Early',1.4],['Mid',1],['Late',.7]].forEach(([t,m])=>vals.push({player:{name:`${y} ${w} (${t})`,position:'PICK'},value:Math.round(v*m)}));});
const N=12, SEASON='2026';
const rosters=[],users=[];
const byPos={};all.forEach(p=>(byPos[p.pos]=byPos[p.pos]||[]).push(p));
for(let t=0;t<N;t++){ const pl=[]; const take=(pos,n)=>{for(let i=0;i<n;i++){const r=i%2?(i+1)*N-1-t:i*N+t; if(byPos[pos][r])pl.push(byPos[pos][r].id)}}; take('QB',3);take('RB',7);take('WR',9);take('TE',3); pl.push(TEAMS32[t]);
  users.push({user_id:'u'+t,display_name:['sam','gridiron_gary','BigBallerBrand','the_commish','manager10','JustOneMoreYear','tankathon','WaiverWizard','sunday_scaries','xX_TDking_Xx','plz_no_injuries','averylongusernamehere'][t],metadata:{team_name:t%3?'Team '+t:null}});
  rosters.push({roster_id:t+1,owner_id:'u'+t,players:pl,taxi:pl.slice(20,22),reserve:[],starters:[],settings:{wins:0,losses:0,ties:0,fpts:0,fpts_against:0,ppts:0,waiver_budget_used:t*7}}); }
const rp=['QB','RB','RB','WR','WR','TE','FLEX','FLEX','SUPER_FLEX','DEF'].concat(Array(15).fill('BN'));
const league={league_id:'111111111111111111',name:'Sunday Synthetic Dynasty',season:SEASON,status:'in_season',total_rosters:N,previous_league_id:null,roster_positions:rp,
 settings:{type:2,playoff_week_start:15,playoff_teams:6,waiver_type:2,waiver_budget:100,draft_rounds:4,taxi_slots:3,reserve_slots:2},
 scoring_settings:{rec:1,rec_yd:.1,rush_yd:.1,rec_td:6,rush_td:6,pass_td:4,pass_yd:.04}};
const WK=8;
const ppg={};all.forEach(p=>ppg[p.id]=Math.max(1,({QB:23,RB:19,WR:19,TE:14}[p.pos])*Math.exp(-p.i/({QB:30,RB:38,WR:55,TE:22}[p.pos]))));
const sched=[]; for(let w=1;w<=18;w++){ const off=TEAMS32.filter((_,i)=>w>=5&&w<=12&&Math.floor(i/4)===w-5); const act=TEAMS32.filter(t=>!off.includes(t)); const rot=act.slice(w%act.length).concat(act.slice(0,w%act.length));
  for(let i=0;i<rot.length;i+=2) sched.push({week:w,home:rot[i],away:rot[i+1],date:new Date(Date.UTC(2026,8,13)+(w-1)*7*864e5).toISOString().slice(0,10),status:w<WK?'complete':w===WK?(i<rot.length/2?'complete':'pre_game'):'pre_game',game_id:w+'-'+i}); }
const elig={QB:['QB'],RB:['RB'],WR:['WR'],TE:['TE'],FLEX:['RB','WR','TE'],SUPER_FLEX:['QB','RB','WR','TE'],DEF:['DEF']};
const matchups={};
for(let w=1;w<=17;w++){ const ids=rosters.map(r=>r.roster_id); const rest=ids.slice(1); const k=w%11; const a=[1].concat(rest.slice(k),rest.slice(0,k)); const mid={}; for(let i=0;i<6;i++){mid[a[i]]=i+1;mid[a[11-i]]=i+1}
  matchups[w]= w>14?[]: rosters.map(r=>{ const used=new Set(); const st=rp.filter(x=>x!=='BN').map(s=>{const c=r.players.filter(id=>!used.has(id)&&elig[s].includes((players[id]||{}).position)).sort((x,y)=>(ppg[y]||6)-(ppg[x]||6))[0]; used.add(c); return c;});
    const pp={}; r.players.forEach(id=>{const g=sched.find(g=>g.week===w&&(g.home===players[id].team||g.away===players[id].team)); pp[id]= g&&g.status==='complete'?Math.round((ppg[id]||6)*(.4+1.2*R())*10)/10:0;});
    const pts=st.reduce((s,id)=>s+(pp[id]||0),0); return {roster_id:r.roster_id,matchup_id:mid[r.roster_id],starters:st,players:r.players,players_points:pp,points:Math.round(pts*10)/10}; });
  if(w<WK) for(const m of matchups[w]){const o=matchups[w].find(x=>x.matchup_id===m.matchup_id&&x!==m); const s=rosters[m.roster_id-1].settings; m.points>o.points?s.wins++:s.losses++; s.fpts+=m.points; s.fpts_against+=o.points; s.ppts+=m.points*1.12;} }
rosters.forEach(r=>{r.starters=matchups[WK][r.roster_id-1].starters;});
const NOW=Date.now();
const trade={transaction_id:'t1',type:'trade',status:'complete',created:NOW-3600e3,roster_ids:[2,3],adds:{[rosters[1].players[4]]:2,[rosters[2].players[4]]:3},drops:{[rosters[1].players[4]]:3,[rosters[2].players[4]]:2},draft_picks:[],leg:WK};
rosters.forEach(r=>['fpts','fpts_against','ppts'].forEach(k=>r.settings[k]=Math.round(r.settings[k])));
const scores=w=>sched.filter(g=>g.week===w).map((g,i)=>({game_id:g.game_id,status:g.status,start_time:Date.parse(g.date+'T17:00:00Z')+(i%4)*3*36e5,metadata:{home_team:g.home,away_team:g.away,is_over:g.status==='complete',has_started:g.status!=='pre_game'}}));
const proj=id=>{const p=players[id];if(!p)return {};const o={};for(let w=1;w<=18;w++){const g=sched.find(g=>g.week===w&&(g.home===p.team||g.away===p.team));const v=ppg[id]||6; o[w]=g?{stats:p.position==='QB'?{pass_yd:v*25*.7,pass_td:v*.3/4}:{rec:v*.3,rec_yd:v*5,rush_yd:v*2},opponent:g.home===p.team?g.away:g.home}:null}return o;};
// the league-wide feed: one row a player, with a stat line only when his team plays
const projWeek=w=>all.map(p=>{const r=proj(p.id)[w];return {player_id:p.id,stats:r?r.stats:{adp_dd_ppr:999},opponent:r?r.opponent:null,team:p.team,week:w};}).concat(TEAMS32.map(t=>({player_id:t,stats:proj(t)[w]?proj(t)[w].stats:{adp_dd_ppr:999},opponent:null,team:t,week:w})));
// what the daily job publishes: forty days of prices drifting to today's
const history=()=>{const dates=[],p={};for(let i=40;i>=1;i--)dates.push(new Date(NOW-i*864e5).toISOString().slice(0,10));vals.forEach(v=>{if(v.player.sleeperId)p[v.player.sleeperId]=dates.map((_,i)=>Math.round(v.value*(.8+.2*i/40)));});return {v:1,dates,p};};
const league2={...league,league_id:'222222222222222222',name:'Half PPR Work League',scoring_settings:{...league.scoring_settings,rec:0,pass_td:6}};
const S={IDS:[league.league_id,league2.league_id],WEEK:WK,SEASON,league,rosters,players,vals,fail:{},log:[],proj,sched,matchups,scores};
S.handle=(url)=>{ const u=new URL(url); const p=u.pathname; S.log.push(url);
 for(const f in S.fail) if(url.includes(f)) return S.fail[f];
 if(u.host.includes('fantasycalc')) return u.search.includes('isDynasty=true')?vals:vals.map(v=>({...v,value:v.redraftValue}));
 if(u.host.includes('espn')) return {injuries:[]};
 if(u.host==='raw.githubusercontent.com') return p.includes('/dynasty-helper/data/values/')?history():null;
 if(!u.host.includes('sleeper.')) return null;
 let m;
 if(p==='/v1/state/nfl') return {week:WK,season:SEASON,league_season:SEASON,previous_season:'2025',season_type:'regular'};
 if(p==='/v1/players/nfl') return players;
 if((m=/^\/v1\/user\/([^/]+)\/leagues/.exec(p))) return [league,league2];
 if((m=/^\/v1\/user\/([^/]+)$/.exec(p))) return m[1]==='sam'?{user_id:'u0',display_name:'sam'}:null;
 if((m=/^\/v1\/league\/(\d+)(.*)$/.exec(p))){ const lg=m[1]===league.league_id?league:m[1]===league2.league_id?league2:null; if(!lg) return null; const r=m[2];
  if(!r)return lg; if(r==='/users')return users; if(r==='/rosters')return rosters; if(r==='/drafts'||r==='/traded_picks')return []; if(r.includes('bracket'))return [];
  if((m=/^\/matchups\/(\d+)/.exec(r)))return matchups[+m[1]]||[]; if(r==='/transactions/8')return [trade]; if(r.startsWith('/transactions'))return []; }
 if(p.startsWith('/schedule'))return sched;
 if((m=/^\/scores\/nfl\/regular\/\d+\/(\d+)/.exec(p)))return scores(+m[1]);
 if((m=/^\/projections\/nfl\/player\/([^/]+)/.exec(p)))return proj(m[1]);
 if((m=/^\/projections\/nfl\/\d+\/(\d+)/.exec(p)))return projWeek(+m[1]);
 return null; };
module.exports=S;
