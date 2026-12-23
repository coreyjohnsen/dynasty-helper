# Fantasy Lab

Live analysis for Sleeper dynasty leagues, served as a static site at
**[fantasylab.tools](https://fantasylab.tools)**.

A weekly to-do list, live matchups, rosters and values, a trade calculator and finder,
standings and power rankings, a season simulator with a playable single-season replay, the
draft board and a live draft room, value history, per-player pages, league history, every
league you are in side by side, and a hypothetical roster sandbox that recomputes every page
as if your moves had happened.

It works for **any** Sleeper league. Enter a username or a league ID on the first
screen, or press **Try the demo league** to look around without one.

---

## How it works

Everything runs in the visitor's browser. There is no server, no build step and no
API key. `index.html` is a thin shell that loads plain stylesheets from `css/` and plain
scripts from `js/` (see **Files**); the other files are icons and site metadata.

| Source | What it provides |
|---|---|
| `api.sleeper.app/v1/...` | league settings, managers, rosters, weekly matchups, drafts, traded picks, transactions |
| `api.sleeper.app/projections/...` | Rotowire weekly projections, with opponent, byes omitted |
| `api.fantasycalc.com/values/current` | dynasty and redraft trade values, 30-day trends, draft-pick values |
| `raw.githubusercontent.com/dynastyprocess/data/...` | DynastyProcess dynasty values, only when **Settings → Player values → Blend** is on |
| `raw.githubusercontent.com/coreyjohnsen/dynasty-helper/data/...` | the shared value history this repo records for itself (see **Value history**) |

All of them send permissive CORS headers, which is why a plain static host works.
League format (superflex vs 1QB, team count, PPR) is detected from the league
itself, and weekly projections are re-scored through that league's own
`scoring_settings` rather than Sleeper's generic presets.

**Projections** (`js/values.js`) come from Sleeper's league-wide weekly feed, one request a week of the
season, which covers free agents as well as rostered players. If that feed fails, the page asks for each
rostered player separately, as it used to. Results are stored per season *and* per scoring settings, each
week with its own age, and a failed request is never stored. The feed lists everyone expected to play, so a
healthy player missing from a week his team plays counts as zero that week.

Responses are cached in the visitor's own browser: the player database for 12
hours (IndexedDB), weekly projections for 6 hours (IndexedDB), trade values for 4
hours (localStorage). **Settings → Refresh data** ignores all of it and asks again. The foot of
the page says when the values and the league were last read.

**Live games.** While This Week or Home is open and in view, scores are read again every minute during a
game and at most every ten minutes otherwise (`liveTick` in `js/week-helpers.js`). **Recheck** does it at once.

**Offline.** `sw.js` is a service worker that answers every request from the network first and keeps a
copy of the site's files and the league reads (Sleeper league, draft and user calls, FantasyCalc and
DynastyProcess values). Only when the network does not answer does it serve that copy, so the app still
opens with the league as this browser last saw it, and the top bar says **Offline**. Nothing is served
from the copy while the network is up, so a deploy never mixes old and new scripts. Not registered on
`file://`, where browsers do not allow it.

**Your league data is never uploaded and there are no secrets in this repo.** Sleeper's
API is public and read-only; the app only ever reads. The one thing that leaves the page is an
anonymous visit count to [GoatCounter](https://www.goatcounter.com) (no cookies, no personal
data): `track()` in `js/core.js` sends the name of the page being viewed and a few events (league
loaded, trade evaluated, simulation run, hypothetical change, share link copied or opened),
never a league ID, a team, a player, or the URL hash. To turn it off, delete the `<script>` tag
with `data-goatcounter` in `index.html`; `track()` then does nothing.

**Security.** Team, user and league names are typed by the people in a league, so they are treated as
untrusted. Anything built as an HTML string (tooltips) goes through `esc()` (`js/core.js`) at the
point a name is interpolated, and `ttShow()` runs the result through `safeHtml()` (`js/ui.js`), which
keeps only formatting tags and drops everything else. Elsewhere names are set as text. Underneath
both, `index.html` carries a Content Security Policy (a meta tag, since Pages cannot send headers):
scripts only from this site and GoatCounter, data only from Sleeper, FantasyCalc, DynastyProcess (GitHub), ESPN and the
counter. If the app ever needs another host, add it to `connect-src` there or the browser will refuse
the request.

---

## Deploying

Already configured for GitHub Pages on a custom domain. From scratch:

1. Push this repo to GitHub (public, since Pages on a private repo needs a paid plan).
2. **Settings → Pages → Source:** *Deploy from a branch*, `main`, `/ (root)`.
3. **Settings → Pages → Custom domain:** `fantasylab.tools`
   (GitHub writes it to the `CNAME` file in this repo, which must hold exactly that, one line).
4. Add these records where `fantasylab.tools` is managed:

   | Type | Name | Value |
   |---|---|---|
   | A | `@` | `185.199.108.153` |
   | A | `@` | `185.199.109.153` |
   | A | `@` | `185.199.110.153` |
   | A | `@` | `185.199.111.153` |
   | CNAME | `www` | `coreyjohnsen.github.io` |

5. When GitHub's DNS check passes and the certificate provisions (minutes, sometimes hours),
   tick **Enforce HTTPS**.

Things that catch people out:

- The `www` target is **`coreyjohnsen.github.io`**, the *user* Pages host, not the repo name.
  GitHub routes to the right repo by matching the `CNAME` file.
- A repo can only carry **one** custom domain (the bare domain and its `www` count as one).
  To make other domains reach the site, forward them at the registrar.
- If the registrar adds default records pointing at its own servers (Squarespace does, and offers to
  "update" them), leave them out: they would replace the GitHub records above.
- If the social-preview image or install icon ever changes, the cached copies on other sites can take
  a while to refresh.

### Updating

Commit and push; the whole folder is the site. GitHub Pages serves with a ten-minute cache,
so allow a few minutes before a hard refresh shows the change.

---

## Files

| File | Why it's here |
|---|---|
| `index.html` | Page shell: metadata, then `css/*.css` and `js/*.js` in load order. |
| `css/` | `tokens` (colours, light and dark) → `components`, `simple`, `responsive` (charts, simulator, draft board, settings, menus) → `layout` (frame, shared pieces) → `pages` (the pages themselves, see **Design**). |
| `js/` | Classic scripts sharing one global scope, loaded in the order `index.html` lists them: `core` (dom helpers, storage, state) → `values`/`league`/`playoffs`/`simulation` (data and models; `playoffs` holds the bracket, season phase and next-draft order) → `ui`/`shell` (shared widgets, app frame) → one file per page → `share` → `boot`. No build step; order matters because later files use earlier ones. `sim-kernel.js` loads first: it is the random-number generator and the season loop, with no page state or DOM, so the same file also runs inside `sim-worker.js`, which plays simulations off the page's thread (opened from disk, where workers are blocked, the same kernel runs in short slices on the page instead). |
| `classic/` | The site as it was before the redesign, whole: its own `index.html`, `css/` and `js/` (see **Two designs**). |
| `fonts/` | Sofia Sans and Sofia Sans Extra Condensed, with their licence. |
| `scripts/`, `.github/workflows/` | The daily price recorder (see **Value history**) and the test run. Not part of the site. |
| `tests/`, `package.json` | The tests (see **Tests**). The site itself has no dependencies. |
| `CNAME` | Tells GitHub Pages which custom domain serves this repo. |
| `.nojekyll` | Skips Jekyll processing. Nothing here needs it, and it makes deploys quicker. |
| `favicon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` | Tab icon and home-screen icons. |
| `site.webmanifest` | Lets the site install to a phone home screen as a standalone app. |
| `og-image.png` | Link preview when the URL is shared. |
| `robots.txt` | Allows indexing. Contains a commented two-line change to opt out. |
| `sw.js` | The service worker behind offline use (see **How it works**). It has to sit at the root to cover the whole site. |

`index.html` also references `/apple-touch-icon.png` and `/site.webmanifest`.
Those resolve once hosted; if you open the file straight off disk they 404
harmlessly and nothing else changes.

---

## Running it locally

Open `index.html` in a browser and it works. Two caveats when loading from disk
rather than a server:

- Chrome disables IndexedDB on `file://`, so the player database and weekly
  projections are re-fetched on every load instead of cached. Expect a slower
  start, roughly ten seconds.
- Per-visitor storage is less reliable, so this browser's own value snapshots may not accumulate.

For a local server that behaves like production: `python3 -m http.server 8000`
then visit `http://localhost:8000`.

## Tests

```bash
npm install && npx playwright install chromium
```

```bash
npm test
```

`tests/unit` checks the lineup optimiser against brute force and the price recorder's safety checks.
`tests/site` opens the real site in Chromium with every outside request answered by a made-up league
(`tests/support/league.js`), and draws every page on a desktop and a phone. Nothing reaches the network.
`classic.test.js` covers the switch and every page of Classic. GitHub runs both on every push.

---

## Design

Every page leads with people: player photos, cut out on the colours of the teams they belong to. Under the picture
sits the detail, on a plain page with hairlines instead of boxes.

- **Five places.** Week, Teams, Players, Trade and League run across the top (along the bottom on a phone), and the
  pages of each sit in a row of tabs under them. `SECTIONS` and `VIEWS` in `js/shell.js` are the whole menu; page keys and addresses
  are unchanged, so old links still work.
- `js/look.js` holds the shared pieces. `teamKit()` gives every fantasy team two colours of its own, `clubColor()` the
  colours of a player's NFL club. `cutout()` and `cutGroup()` place photos, `face()` is the small square one and
  `mark()` a team's logo or initials; each falls back to initials when its picture will not load. `manTable()` is the
  one player table every page uses.
- Colour means a team. `teamVars()` and `setPair()` set the CSS variables for one team or for two facing each other,
  and `onPage()` moves a colour just far enough to be readable on a light or dark page. Green and red mean only
  better and worse, or up and down.
- Every page keeps to one width. `--wide` in `tokens.css` is the most a page may use and `--pad` centres it, so a
  coloured panel can run edge to edge while its contents line up with everything else. Large monitors get the same page
  drawn bigger (`--z`), not spread out.
- A team page opens with `ageMap()`: players by age and scoring, in four named quarters. The lines are age 27 and the
  league's middle starter, and overlapping faces are moved apart but never into another quarter. The roster below is one
  compact table a position (`manTable` with `fit`), two side by side where there is room.
- Every table and chart shares one look, in `js/ui.js` and the last part of `pages.css`: a badge or a photo beside each name,
  square bars in the colour of whoever the row is about, bold numbers, and your own row tinted. `table()` columns take `bar`
  (0 to 1, or -1 to 1 with `div`) and `rank`; `barList()`, `divBar()`, `oddsBar()`, `histogram()` and `heat()` cover the rest,
  and `lineColors()` with `teamLegend()` keep the lines of a chart in team colours.
- `js/week-game.js` draws a game: the two sides, the lineups spot by spot, and who can still decide it. Your Week,
  All games and Compare share it.
- A player opens in a panel over the page (`openMan` in `js/player.js`); the full page is one tap further.
- Stylesheets load in the order **Files** gives. `tokens.css` holds the colours for light and dark; `layout.css` the
  frame and shared pieces; `pages.css` everything whose class starts with `p-`. The other three are the older parts
  (charts, simulator, draft board, settings), restyled by the two that load after them.
- The type is Sofia Sans, with its extra condensed cut for names and big numbers, served from `fonts/` (open licence).
- **Default** and **Detailed** are one switch (`data-ui` on the root): Detailed adds columns and cards. The colour in
  Settings (`ACCENTS`) marks your rows and the main buttons; left alone, it is your team's own.
- No text is set under 11px, apart from initials standing in for a picture. A page redraws whole, so
  `focusMark`/`focusBack` put keyboard focus back where it was; table headings are buttons and carry `aria-sort`.
  Every page has its own browser title and its own entry in the Back button's history.
- On a phone, wide strips scroll sideways, Players is split into tabs, and secondary cards start folded
  (`foldOnPhone` in `js/ui.js`).

---

## Two designs

The redesign is the site. The one before it is kept as **Classic**, in `classic/`, and Settings has a switch between
them (so does the start screen).

- `js/design.js` is the only file both use. It loads first, reads the visitor's choice from their browser, and sends them
  to the right copy before anything is drawn. The switch keeps the page and the league, and because both copies are
  served from one address they share the same saved settings and downloads.
- Links name no design: one opens in whichever the reader has picked, or the new one. `fantasylab.tools/classic/` typed on
  its own picks Classic.
- Classic is frozen. Nothing new goes into it, but a wrong number or a change at Sleeper has to be fixed in both `js/`
  and `classic/js/`. The files with the models (`values`, `league`, `simulation`, `sim-kernel`,
  `sim-worker`, `value-history`, `demo`) started out identical.
- Its pages are counted as `/classic/...`, so the visit counter shows whether anyone still uses it. To retire it, delete
  `classic/`, `js/design.js`, its tag in `index.html`, the two calls to it in `js/shell.js`, and `tests/site/classic.test.js`.

---

## What to do this week

The card near the top of Home during the season (`js/todo.js`). At most three things:

- **Lineup**: the lineup set on Sleeper against the best one still possible. Anyone whose game has started
  stays where they are.
- **Waiver wire**: a free agent who fills a hole this week, otherwise the biggest lasting upgrade.
- **Trade**: the Trade Finder's first idea for your team that does not cost your lineup more than two points a
  week, worked out in the background.

**Since your last visit** appears under it when something changed: your players' value moves and injury
tags, and trades in the league. It compares with a note kept in this browser; reopening the page within
four hours counts as the same visit.

## Value history

`.github/workflows/record-values.yml` runs once a day and saves FantasyCalc's prices for every league format
the site supports (60 of them) to the `data` branch: `scripts/record-values.mjs` downloads and checks the lists,
`scripts/publish-values.sh` commits them. **Value History** and the player pages read the one file that matches
the league (`js/value-history.js`), so charts have a past on a first visit.

- History starts the day the workflow first runs; FantasyCalc publishes no older prices to fill in from.
- If any list is missing or looks wrong, nothing is saved that day and the run fails.
- Each day is kept for 180 days, then one a week. The branch holds one commit per month, replaced daily, so the
  repository stays small.
- Schedules only run from the default branch, and GitHub can switch them off in a repository with no activity for
  60 days; the Actions tab turns them back on, and **Run workflow** there records a day by hand.
- If the first run cannot push, set **Settings → Actions → General → Workflow permissions** to *Read and write*.

This browser also records one snapshot per visit, which fills in when the shared file cannot be had. The charts
draw only what is known: recorded days, today's price, and (dynasty only) FantasyCalc's published price 30 days ago,
dashed because only its two ends are known. A team's line from the shared record is today's roster at each day's
prices. With **Blend** on, only this browser's snapshots are used.

## Demo league

`js/demo.js` answers Sleeper's requests for one made-up league: twelve invented managers, rosters drafted from real
players at today's prices, and a season always part-way through week 9. Every page runs its normal code. It never
replaces the league or team this browser remembers.

## Trade finder

For every partner it builds candidate trades from two sources: an enumeration of
common shapes (1-for-1, 2-for-1, 1-for-2, and 3-for-1 / 1-for-3 in the shape modes),
and an assembly step that starts from each side's actual needs (the holes and
surpluses from Team Needs) and builds 2-for-2 / 3-for-2 packages around them. Each
candidate must clear four checks, then is ranked:

- **Value balance**: within the chosen tolerance after a stud premium: a package's
  best player counts in full, each further player for less (picks count in full).
- **Roster fit**: a side that lands more players than it sends must cut down to its
  active limit. The cheapest bench players are cut, the cost is priced in, and the
  card says who goes. A trade with nobody left to cut is dropped.
- **Both sides gain** on their own objective (contend / rebuild / balanced).
- **Market angle**: trades that sell a flagged player or buy one rank higher.

**Buy low / sell high.** A player is flagged when his scoring and his price disagree
by more than week-to-week noise allows (variance for his position, shrinking with
games played, calibrated against this league's own median), or from an age cliff. A 30-day
value move only reinforces another signal; it never flags anyone alone. Players who
are out, doubtful, suspended or on injured reserve are never flagged: their price is
explained by the injury, and they cannot help this season. Each suggestion also lists, in words, why it works.

**On the Players page** the same flags appear as tags beside each name, with Market
(Buy low / Sell high) and Timeline (Win now / Rebuild) filters, two sortable columns,
and a *Win now vs rebuild* section. A player is **win now** when his redraft rank is
at least 40% and six places better than his dynasty rank (worth more this season than
over the long run) and **rebuild** when it is the other way round. Compared by rank so
the two prices' scales don't matter. Dynasty leagues only; a redraft league has no long
run to compare against. The player page explains any flag in words.

---

### Simulator

Three modes behind one picker (Season odds, Single week, Play a season). Every team is drawn with its
Sleeper avatar (a coloured initial when it has none). On a phone the season table becomes ranked cards
with playoff and title meters, each "game that matters" shows both teams in both worlds side by side,
and the bracket puts each score under its team's name so three rounds fit side by side. Wide screens keep the tables.

### Start / Sit

Four sources are blended into one number per player (`js/lineup.js`): Sleeper's and ESPN's projections count 3 each, his
last three games 0.5 and his trade value 0.25. The best lineup is built from it, and each spot gets a tier against the best
man left on the bench:

| Tier | When |
| --- | --- |
| Must start | one of the top few at his position, or at least 99.5% sure (about 5.5 points ahead) |
| Strong start | at least 85% sure (about 2 points) |
| Lean | at least 65% sure (about 1 point) |
| Toss-up | anything closer |

"Sure" is the chance he is really the better start, given how far projections miss, not the chance he outscores the other
man in one game. Those are very different: over 5,515 player-weeks of 2024 and 2025 (Sleeper projections, PPR), a man
projected 5 to 6 points higher scored 5.3 more on average yet finished ahead in only 71% of weeks. The projection's own
error came out at 0.5 to 1 point a player; `PROJ_ERR` is set to 1.5 to be careful. It grows a little when Sleeper and ESPN disagree, but
only a little: on the 6,727 player-weeks with both, their average beat either one alone, and even wide disagreements
delivered about three quarters of the projected gap.
The same data set the weight on recent form: about 7% of the blend helped slightly, 20% made the picks worse.

When Sleeper and ESPN would start different players, counting every option shown for the spot, it is a Lean at most. In the same data, leads of two points or
more delivered about half of what they promised when the two were split, and all of it when they agreed.

The **top few** are a quarter of the players the league starts at a position, never fewer than 5 or more than 8. They are
ranked by this season, not by price (`seasonForm` in `js/lineup.js`):

- his real points a game in this league's scoring, mixed with six games' worth of his own recent weekly projections
  (`SEASON_MIX`), so his scoring is 40% of the number after four games and 70% after fourteen;
- times 0.9 to 1.1 for how often he scored at least as much as the league's last starter at his position that week.

From the fourth week he must have played at least 40% of the weeks. Trade value plays no part. The mix comes from picking the
top 5 to 7 at each position every week from 4 to 16 of 2024 and 2025 and seeing what they scored in the games that followed: the
season average alone gave 17.3 a game, projections alone 17.8 and the mix 17.7, so real scoring leads without costing anything
that shows. Weighing in consistency made no measurable difference either way; it is there because a steady starter is the point.
Past weeks in which one of the likely men was on nobody's roster are read from Sleeper's stats (`starsLoad`).

Each is a must whenever he plays, unless the man who would replace him is one of them too. He sits only for someone projected
more than 2 points higher (`STAR_HOLD`), here and in the weekly to-do list. That margin is small because season-long scoring told
us nothing extra in close calls. He loses all this while he is more likely to miss the week than to play.

## Age curves

**Value History → Age curves** (`js/outlook.js`) groups every player FantasyCalc prices today by age, or by
years in the league, per position, and charts what the market pays for each group: the average of the
top eight, or the median. Groups of fewer than three are left out and the curve is lightly smoothed.
From the curve it reads where each position peaks and how fast it falls, and carries every roster
three years forward. The player page shows the same thing for one player: today's dynasty value moved
along his position's curve (the top-player curve for the top 24 at a position, 12 for TE and 1QB QBs;
the median curve otherwise), stopping where no older players at his position are priced.

It is a cross-section of today's prices, not a record of careers: players who washed out are no
longer priced, so the old end of each curve is the survivors and real declines are usually steeper.
The page says so.

## Injury return dates

Sleeper's tag says a player is hurt, not for how long. `availability(p, week)` is the chance a
flagged player plays in a given week, and `pw()` multiplies every weekly projection by it, so
lineups, Start/Sit, Head to Head, the simulator and the season outlook all read one number.

Where the return week comes from, best first:

1. **ESPN's public injury feed** (`site.api.espn.com/apis/site/v2/sports/football/nfl/injuries`),
   matched through the `espn_id` Sleeper already carries. It is unofficial and keyless; if the
   browser blocks it or it changes shape, the app says so in Settings and carries on.
2. **The wording of the notes** (ESPN's and Sleeper's): "season-ending", "4-6 weeks", "Week 9".
3. **Typical recovery for the body part and designation** (`BODY_WEEKS`; IR is at least four games).

Each source gives a most-likely week and a spread, so a Week 7 return is 24% likely to play in
Week 6 and 97% in Week 8, not a cliff. IR-slot players due back are added to the simulated
lineups from the week they return. Redraft values lose up to 30% for lost games, dynasty values
are untouched. **Settings → Injury return dates** switches all of it off and shows the feed's status.

## Playoffs and the offseason

The app reads the season phase from Sleeper (`pre`, `regular`, `playoffs`, `offseason`; `js/playoffs.js`).

- **Team Needs.** Each position on each team gets one verdict (`DEPTH_SHAPES` in `js/league-pages.js`): needs a
  starter, needs a star, needs depth, fine, or can sell. It is judged on what the starters score against the league, what
  stands behind them and whether anyone is a standout, and the same colour means the same verdict across the page.
- **Trades.** Wherever a deal is shown (Past Trades, Find Trades) it is one `dealCard` from `js/trade.js`: a panel in
  each team's colour with its best piece, then what is in it, with three-team deals side by side. Build a Trade keeps
  both rosters right under the deal and puts what it does below them: `tradeChanges` and `tradeLineups` run down the
  middle like the lineups on Your Week, and `tradeTitle` lists the teams whose title odds move.
- **The bracket** (`bracketTree` in `js/playoffs.js`) is a grid whose rows are the first round, so a later game always
  centres between the two that feed it. The real bracket, the final one and a simulated season all use it.
- **Playoffs.** Sleeper's winners and losers brackets are read and drawn on Home, This Week and the
  Simulator, with live scores. The simulator plays the real bracket: decided games stay fixed and only
  what is left is drawn, so title odds are exact for the teams still alive. Week pages, Start / Sit and
  the standings follow the playoff weeks, labelled by round.
- **Offseason.** Once the champion is decided (or Sleeper marks the league complete or rolls to the
  next season) odds disappear and the app shows the final bracket, final standings and the next rookie
  draft order. The order is Sleeper's own if it has set one, otherwise worked out from the results.
  Draft-pick prices use the exact slot, years shift forward by one, and the button to open next season's
  league appears once Sleeper creates it.
- A league with no bracket data still works: it falls back to the regular-season table.

## Rookie draft order

The Draft Board opens with the next rookie draft's order. Until Sleeper sets it, it is worked out from the
season, by the rule picked under **Order by** (kept per league in this browser):

- **Max PF**: fewest max points for picks first; record breaks a tie, then this season's head-to-head.
- **Record**: worst record picks first; max points for breaks a tie, then this season's head-to-head.

Points here are always max points for (Sleeper's `ppts`): what each team's best possible lineup would have
scored every week, so benching good players does not help a team's draft slot. In the simulator's draft-slot
odds, a simulated season only has scored points, so each team's current gap between the two is added on top.

Either way the teams that missed the playoffs pick first, and the playoff teams follow by final playoff
position, champion last; teams that went out in the same round with no placement game between them are
split by the same rule. Before the bracket is drawn, the playoff field is whoever would make it if the
season ended today, and the card says the order is projected. The simulator's draft-slot odds use the
same rule.

A slot marked **Locked** cannot be changed by any result still to come. Before the regular season ends,
that is only possible in the record order (max points for move every week) and in leagues without divisions: a
team locks once it is sure to miss the playoffs and every other team is sure to finish above or below it
on record, from each side's best and worst possible record (a possible tie on record goes to points, which
are not known, so it never counts as sure). After the regular season every non-playoff slot locks; a
playoff team locks once its round, and any placement game it plays, is decided.

## Draft pick prices

Every pick in the next rookie draft has its own price (`js/values.js`). FantasyCalc gives one price each for an early,
a middle and a late pick; the app draws the one smooth curve whose average over each third of the round is that
price (`slotCurve`). It is steepest at the top, so 1.01 is worth well more than the early price, which also covers the
picks after it. On 23 December 2026 that put the 2027 1.01 at about 6,300 in superflex, 14th among all players. When
FantasyCalc lists exact slots, as it does closer to a draft, those prices are used as they are.

Each team holds one slot. After the regular season it is the order above. During the season it is a mix of that order
and how strong each roster is, with the order counting for more every week; from half way on a pick is called by its
slot and priced at that slot. Before that, and for later drafts, it is only an "early", "mid" or "late" pick.

## Draft room

When the draft picked on **Draft Board** is a rookie draft that has not finished (`js/draft-room.js`), the page
opens with it: who is on the clock, your picks left, and who should still be there at your next one. **Best
available** lists this year's rookies (Sleeper's `years_exp` of 0) that nobody has rostered or drafted, by
value. **The next picks** is a value mock: each team in turn takes the best value left, leaning to a position
Team Needs says it is short at when two players are close. Pick order follows the draft's type (snake, linear,
third-round reversal) and traded picks. While Sleeper says the draft is live the page checks for new picks
every 15 seconds, only while you are on it. Before the NFL draft (late April) Sleeper has no incoming class,
and the page says so. Grading picks against slot par waits until the draft is complete.

## League history and My Leagues

**League History** follows `previous_league_id` back through every season the league has on Sleeper
(`js/history.js`): champions, all-time standings by manager account (not roster slot, so a team that
changed hands is not merged with its old owner), head-to-head records with playoff meetings counted
apart, and the highest, lowest and most lopsided weeks. It loads when the page is first opened.

**My Leagues** (`js/myleagues.js`) lists every league the account you are playing as is in this season,
your record and standing in each, and **Exposure**: the players you roster in more than one of them. Prices
there are this league's format. **Open** loads that league in place of this one.

## Waiver budgets

In a league that bids for free agents (Sleeper's `waiver_type` 2), the waiver list on **Players** shows
your budget left against the league, and a **suggested bid** for each player. It is a rule of thumb, said
as such on the page: the points he adds to your lineup over the weeks left (60 points is a big pickup,
up to 35% of what you have left) plus, in dynasty, his long-term price (up to 25%), shown as a range.

## Value sources

FantasyCalc is the default. **Settings → Player values → Blend** (dynasty only) averages each player's
FantasyCalc value with DynastyProcess's, after putting DynastyProcess on FantasyCalc's scale using the
top 150 players both list. Players are matched by name and position because the file has no Sleeper id;
anyone unmatched keeps FantasyCalc's price. Picks and redraft prices stay FantasyCalc's. Value History keeps
blended history apart from plain FantasyCalc history so switching does not draw a cliff.

## Known limits

- Rotowire's weekly projections barely differ week to week before the season
  starts; bye weeks are exact from day one, and matchup spread grows as the
  season runs.
- Draft-pick slots follow the league's rule chosen on the Draft Board (see **Rookie draft order**)
  unless Sleeper has already set the order. Lottery drafts are not modelled.
- The suggested FAAB bid does not know what other teams need or have bid before.
- League history counts regular-season games from each season's matchups; a season whose
  matchups Sleeper no longer serves contributes its records but no head-to-head games.
- IDP leagues load and render, but neither data source publishes IDP values, so
  those players sit at replacement level.
- Playoff seeding follows Sleeper's default (division winners first, then best
  records). Custom tiebreakers are not modelled.

---

## Sharing

The **Share** button in the top bar copies a link to the page you are on. The
link carries its own recipe in the URL hash (`#/trade?l=<leagueId>&a=...&ao=...`),
so there is still no server: whoever opens it loads the league live and lands on
the same page. Pages that carry state: trade calculator (both teams and every
asset), head to head (teams, overall or week view, and the week), this week (week and open matchup),
simulator (mode, week, run size, and whether it had been run, which re-runs on
open), roster and player pages. The address bar is kept in sync, so copying it
works too. Trade, matchup, week and simulator pages also offer **Copy summary**,
a plain-text snapshot of the numbers on screen. Hypothetical sandbox moves are
never included. Codecs live in `js/share.js` (`SHARE.pages`).

---

## Hypothetical

The **Hypothetical** tab, under Trade Calculator, is where you try changes before making them. Three ways in:
a **trade** between any two teams (build it in the calculator, then *Try it across the site*), a **waiver / free-agent** move (pick someone to sign and, if the roster is full,
who to drop), and a **sandbox** that makes any single move on any roster.

Each trade, pickup or move is one entry in a log (`HYP.log` in `js/hypothetical.js`). Ownership
for the rest of the app (`HYP.moves` / `HYP.picks`) is replayed from that log over the real league,
so a whole trade is undone in one click, and undoing a change also removes later ones that moved
the same players. Nothing is sent to Sleeper, and *Reset everything* restores the league exactly.

While any change is in effect a slim banner at the top of the other pages lists what it is, with
*Manage* and *Reset*; pages that are pure results (This Week, Standings, Draft Board) say so
instead. Past Trades lists every trade tried this way at the top, graded like a real one and
marked **What if**, with its own *Undo*; they are kept out of every figure on that page. At the top of the Hypothetical page the headline numbers for any affected
team (playoff and title odds, projected wins, lineup points, power rank, capital) show before and
after, from the same simulated seasons run on the same random draws, plus who else in the league
moved the most. The simulations run in the background, so the page never waits on them.
