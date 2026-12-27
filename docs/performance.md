# Performance: measurement basis and budgets

Goal: Leetnet serves about 60 concurrent participants smoothly on an ordinary laptop. Only what has been measured is optimized, and every optimization names the value before and after (step 0.8-10). This document records the measurement method, the budgets and the baseline.

## Measurement method (`npm run perf`)

```sh
npm run perf
```

The run uses the test environment ([test runner](../scripts/run-tests.mjs), mode `perf`): production build, PostgreSQL container with a migrated template, then seed and measurement in [`tests/perf/`](../tests/perf/). It needs Docker Compose and Chromium, but no LAN, and takes a few minutes.

- **Data** ([`seed.ts`](../tests/perf/seed.ts)): 60 accounts and 6 team groups, 8 chat rooms plus “Allgemein” with 40,000 room messages, about 150 direct conversations with 10,000 messages, read states and favorites, 200 announcements with 2,000 comments, 80 pages, 5,000 file entries in 12 categories (1 KB content per file), 60 schedule items and 10 tournaments (knockout with 32 entries, group stage, league, leaderboard, team, 5 open ones). Then `ANALYZE`.
- **Query counter:** The route `/test-queries` exists only in the test build (`tests/fixtures/app/`). It patches `pg.Client.prototype.query` and so records every query of both pools, also in transactions (BEGIN and COMMIT count). The build for `npm run build` and the Docker image do not contain it.
- **Targets** ([`targets.ts`](../tests/perf/targets.ts)): all pages, all repeatable GET entry points, the download and eight write entry points. Not measured and listed in the report: entry points that only make sense once (deleting, tournament actions, file upload), and Socket.IO events except sending in “Allgemein” (the chat measurement measures that).
- **Procedure per target:** 3 warm-up runs, then 20 runs one after another as admin or participant `perf01` (member of three groups). Measured are median and p95 of the time until the body is fully read (server time plus loopback), the time to first byte, the number of queries per call (after 25 ms of quiet, so that work after the response counts) and the sum of their duration. An unexpected status code aborts the run.
- **Queries:** The ten queries with the largest total time and the five most frequent ones are run with their values through `EXPLAIN (ANALYZE, BUFFERS)` (in a rolled-back transaction).
- **Browser** ([`browser.ts`](../tests/perf/browser.ts)): Chromium (Playwright, 1280 × 800, without throttling) opens 12 main views three times each as a first visit (new context, empty cache). Transferred JavaScript and CSS is measured per response with gzip (level 6). “Route-specific” is the JavaScript that not every measured route loads. LCP, CLS and INP come from `PerformanceObserver`. INP is the longest of one click and three tab inputs (median of the three runs). Inline scripts in the HTML do not count.
- **Chat** ([`chat-load.ts`](../tests/perf/chat-load.ts)): 60 Socket.IO clients (`perf01` to `perf60`, each with its own session) are in “Allgemein”. In one burst every client sends one message, spread over one second (60 messages, 3,600 deliveries). Delivery time = sending until arrival at the respective client (same clock in the measuring process). Five bursts one after another, lost and duplicate messages are counted.
- **Presence** ([`presence-load.ts`](../tests/perf/presence-load.ts)): after the chat load, 150 Socket.IO connections of the 60 accounts open at the same moment (the wave after a restart) and close again, watched by one client that stays. Counted are the events that client receives during each wave, their size, the lists sent, the accounts shown and the RSS before and after. Measured on 2026-12-15: 2 events while connecting and 2 while disconnecting, the largest 309 bytes, 60 accounts shown, 150 connections open within 150 ms, RSS unchanged.
- **Browser tabs** ([`tab-load.ts`](../tests/perf/tab-load.ts), 0.12-05): 60 and 150 Socket.IO clients of the 60 accounts in “Allgemein” receive 4 messages per second for 20 s. Besides holding the connection they send the HTTP requests of a browser tab, in three situations: only the connection, another area open (counters counted in the tab, bell after its signals) and the room visible (in addition the newest message is reported as read, at most one report per tab in 2 s). Since 0.12-06 the unread counters are loaded only where a tab cannot know them. The client rules are copied from the code, so whoever changes when a tab loads changes this file too. Measured are delivery time (p50, p95, max), HTTP requests per second and per tab and message (counted until all tabs are at rest), failed requests, CPU time of the Node process as a share of one core, its highest RSS and the event loop delay of the measuring process. A delay of about 10 ms is the resolution of that measurement and means none. Server, database and measuring process share one machine.
- **Memory:** RSS of the Node process from `/proc` after every HTTP target (the maximum counts) and after every burst. Growth from burst 2 to the last. The value after the chat load is read after a forced garbage collection ([`memory.ts`](../tests/perf/memory.ts), through the Node inspector on loopback), so it is the memory the server still holds. Read directly after the last burst it was either about 230 or about 340 MB, depending on whether V8 had already released its young generation: measured on 2026-12-26 with the same build (Next.js 16.4.6) 229, 342, 343, 351 and 227 MB. After the collection it was 221 MB, and 187 MB with Next.js 16.5.2. The budget of 300 MB is unchanged.
- **Output:** `.cache/perf/report.md` (tables with budget comparison) and `.cache/perf/result.json`. The run succeeds even when a budget is exceeded.

### Check (`npm run check:perf`)

```sh
npm run check:perf
```

Measures like `npm run perf` and compares with the budgets ([`evaluate.ts`](../tests/perf/evaluate.ts), the same rule as the “over” marks in the report). Fails with exit code 1 on a violation and is part of `check:full`. If only a time or memory value is above, it is measured once or twice more with a fresh database. The measurements are stored next to it as `.cache/perf/result-1.json` and so on. Whoever builds new pages or HTTP entry points adds them to [`targets.ts`](../tests/perf/targets.ts), otherwise nobody checks them.

### Load (`npm run perf:load`)

```sh
npm run perf:load
```

Same data and same build as `npm run perf` ([`load.ts`](../tests/perf/load.ts), shared preparation in [`prepare.ts`](../tests/perf/prepare.ts)). 60 signed-in clients (`perf01` to `perf60`) call the same entry point per target for 15 s after 5 s of warm-up, each immediately again after the response. Measured are requests per second, p50/p95/max, errors and per connection checkout the waiting time in the pool (`max` 10) including the longest queue. The route `/test-pool` exists only in the test build. Report: `.cache/perf/load.md` and `load.json`. The load is deliberately higher than at a LAN (no pauses between calls) and serves to compare two states, not a budget. A run varies by about 2 to 3 %, two runs per state are compared.

## Budgets

Conditions: local, production build, seed as above, warm, requests one after another. Values on real hardware are measured by the LAN test. The numbers are stored as data in [`budgets.ts`](../tests/perf/budgets.ts).

| Measurement | Budget | Measured in |
| --- | --- | --- |
| Page, server time | median ≤ 80 ms, p95 ≤ 150 ms | 0.8-08 |
| GET entry point, server time | p95 ≤ 50 ms | 0.8-08 |
| Write entry point, server time | p95 ≤ 100 ms, `POST /login` p95 ≤ 400 ms (scrypt) | 0.8-08 |
| Queries per page | ≤ 12, the home page ≤ 15 (five sources in one request) | 0.8-08, 0.8-10a, 0.8-10d |
| Queries per GET entry point | ≤ 6, `GET /notifications` ≤ 9 (chat, mentions, announcements, invitations and results in one response), data request of a team tournament ≤ 7 (teams, members and invitations as simple single queries), `GET /screen/data` ≤ 11, the page `/screen` ≤ 13 | 0.8-08, 0.8-10a, after 0.8-11 |
| Queries of `POST /announcements/[id]/poll/vote` | ≤ 11 instead of 10: the vote locks, reads and replaces in separate statements, which concurrent votes and edits need ([architecture](architecture.md#data-model-and-sign-in)), and answers with the new result | 0.10-09 |
| Queries per write entry point | ≤ 10 | 0.8-08 |
| Query count of the same target | equal in all runs | 0.8-08 |
| Single query | mean ≤ 10 ms, max ≤ 50 ms | 0.8-08 |
| Sequential scan in the most expensive queries | not above 1,000 rows read | 0.8-08 |
| JavaScript per route, transferred on first visit (gzip) | ≤ 250 KB total, ≤ 60 KB route-specific | 0.8-08a |
| CSS per route (gzip) | ≤ 40 KB | 0.8-08a |
| LCP / INP / CLS of the main views | ≤ 1.0 s / ≤ 100 ms / ≤ 0.05 | 0.8-08a |
| Chat delivery with 60 clients, burst of 60 messages in 1 s | p95 ≤ 150 ms, max ≤ 500 ms, no lost or duplicate message | 0.8-08a |
| Presence wave: 150 connections open and close at once | at most 3 events (≤ 2 KB each) while connecting and while disconnecting, every connection gets the list once, all accounts shown, memory growth ≤ 20 MB | 0.10-01 |
| 150 browser tabs with the room visible, 4 messages per second (60 tabs and the other situations are measured only) | delivery p95 ≤ 200 ms, at most one HTTP request per tab and message, in all situations no lost or duplicate message and no failed request. | 0.12-05 |
| Memory of the Node process | RSS maximum during the HTTP measurements ≤ 600 MB, after the chat load and a garbage collection ≤ 300 MB, growth under repeated load ≤ 20 MB | 0.8-08a, 0.8-11 |

**What counts as a failure** (`check:perf`):

- every excess of a query count or of the JavaScript and CSS sizes, every varying query count, every sequential scan above the limit, every lost or duplicate chat message,
- time, Web Vitals and memory values only when the same value of the same target is above the budget in 2 of 3 measurements (measurement noise). One measurement without excess is enough.

**Known deviations** (`knownDeviations` in [`budgets.ts`](../tests/perf/budgets.ts)) are budgets that are not met yet. The report marks them, `check:perf` names them at the end and does not fail because of them. The list is empty since 0.12-07.

Exempted sequential scans (`knownScans` in [`budgets.ts`](../tests/perf/budgets.ts), recognized by the start of the query and the table): the bracket query (`tournament_entries`, `accounts`, `tournament_team_members`. The home page reads all tournaments, the row count comes from the loops) and the group list of the admin area (`group_memberships`, it shows all memberships). Every other table and every other query remains a finding.

## Baseline

Measured on 2026-12-11 on a laptop with Intel Core i7-1365U (12 cores, 31 GB), Node 24.14, data as above. All tables with all targets are in the report of the run (`.cache/perf/report.md`).

**Times:** All pages, GET and write entry points have a p95 under 110 ms and thus within budget. Most pages take 8 to 20 ms. Exceptions:

| Target | Median | Finding |
| --- | --- | --- |
| `/files`, `/files/categories/[id]` | 98 ms | 2.3 MB HTML response: all 5,000 files are rendered. Above the median budget (80 ms). |
| `/admin/announcements` | 29 ms | 552 KB response (200 announcements without limit) |
| `/admin/pages` | 19 ms | 294 KB response |
| `/tournaments/[id]/leaderboard` | 21 ms | 204 KB response |
| `POST /login` | 144 ms (p95 201 ms) | scrypt, within budget |

**Queries** (budget page ≤ 12, GET ≤ 6, write ≤ 10, the session query always counts):

| Target | Queries | Finding |
| --- | --- | --- |
| `/` (home page) | 65 | by far the most, presumably queries per entry (loops) |
| `/people/[accountId]` | 50 | likewise |
| `/chat`, rooms, direct conversation | 15 | above budget |
| Tournament pages (all subpages) | 16 to 18 | above budget |
| `GET /notifications` | 15 | above budget, 25 ms median |
| `GET /chat/unread` | 10 | 20 ms median |
| `GET /chat/list` | 7, `GET /chat/rooms/[id]/messages` 8, `GET /chat/direct/[accountId]/messages` 10, `GET /tournaments/[id]/data` 12 | above budget for GET entry points |
| all write entry points | 2 to 7 | within budget |

The query count was the same in all runs of a target.

**Slow queries:**

- Counting unread room messages (chat list, bell): mean 14.7 ms (above 10 ms), max 21.7 ms. The plan reads `chat_messages` sequentially (6 passes of about 42,000 rows each, about 250,000 in total). An index on the unread range per room is missing or not chosen.
- List of the files of a category: mean 10 ms, reads all 5,000 `files` sequentially. This is related to the missing limit of the page.
- All other frequent queries are below 2 ms on average. The session query runs on every request (about 1.4 ms).

**Tasks for 0.8-10 by effect:** bundle the queries of the home page and the profile, limit or paginate the file list and admin lists, count unread items with a suitable index, share the common queries of the tournament and chat pages, check the session and permission query per request.

### Browser, chat and memory (0.8-08a)

Measured on 2026-12-12 on the same machine. All budgets are met except memory after the HTTP measurements.

| Measurement | Baseline | Budget |
| --- | --- | --- |
| JavaScript per route (gzip) | 210 to 236 KB (maximum: knockout tournament page) | ≤ 250 KB |
| Route-specific JavaScript | 6.5 to 32 KB | ≤ 60 KB |
| CSS per route (gzip) | 20.3 KB everywhere | ≤ 40 KB |
| LCP | 48 to 184 ms (maximum: chat) | ≤ 1.0 s |
| INP (click and tab) | 0 to 24 ms | ≤ 100 ms |
| CLS | 0 to 0.024 | ≤ 0.05 |
| Chat delivery, 60 clients, burst of 60 messages in 1 s | p95 5.7 to 6.8 ms, max 7.2 to 11.1 ms, nothing lost, nothing duplicated (5 bursts) | p95 ≤ 150 ms, max ≤ 500 ms |
| RSS after the chat bursts | 265 to 272 MB, growth from burst 2 to 5: 1 MB | ≤ 300 MB, growth ≤ 20 MB |
| RSS after the HTTP measurements | **483 MB** | ≤ 300 MB |

Finding: The shared JavaScript (about 200 KB gzip) is only 14 to 40 KB under the budget, and whoever enlarges it exceeds it. The 483 MB of memory after the HTTP measurements is above the budget. It drops to 272 MB by the chat measurement, so it is not retained, but the peak presumably comes from the large responses (`/files` with 2.3 MB, unlimited admin lists) and belongs to the tasks for 0.8-10. Chat delivery has a large reserve on loopback. The LAN's network is only measured by the LAN test. The values are local measurements without CPU throttling, on weaker hardware they are higher.

## Optimizations in 0.8-10

Measured on 2026-12-12 on the same machine with `npm run perf`. Before is the baseline above. Behavior and responses are unchanged. Only the row entries of the row menus are missing from the server HTML (they are created on opening), for this `tests/integration/admin-announcements.test.ts` now checks the menu button, and the browser test opens the menu (new: `tests/integration/tournament-participation.test.ts`, `tests/browser/files-long-list.test.ts`).

| Measure | Before | After |
| --- | --- | --- |
| Load tournament brackets and leaderboards of the home page and profile in a bundle (`readBrackets`, `readAttemptsOf` with `ANY($1)` instead of five queries per tournament) | `/`: 65 queries, 33 ms, profile: 50 queries, 16 ms | `/`: 26 queries (together with the shared permission check below), 17 ms, profile: 15 queries, 13 ms |
| Chat list and unread counter share one permission check, partners come from the permission check instead of a separate query (`ListedChat.partnerId`) | `GET /chat/unread`: 10 queries, 19 ms | 9 queries, 6 ms (see next row) |
| Unread counting with `ORDER BY created_at, id` in the capped subquery: PostgreSQL walks the chat index from the read position instead of scanning `chat_messages`, no new index needed | mean 14.7 ms, seq scan over 42,000 rows | no longer among the slow queries, `GET /notifications` 23 ms → 11.5 ms |
| Chat pages: metadata and page share their loading (`cache()`), a room is loaded with one query instead of two | `/chat`, rooms, direct conversation: 15 queries | 13 (`/chat`, direct conversation) or 12 (rooms) |
| Tournament page: independent queries in parallel (`readTournament`, `readTeams`) | 16 to 18 queries, 16 ms | same number, 12 to 14 ms (less waiting time, not fewer queries) |
| `/files`: table shows 100 rows, “show more” adds 100. Row menus are created only on first opening (`DisclosureMenu lazy`) | median 98 ms, 2.3 MB | median 64 ms, 1.5 MB (the 5,000 files are still in the page data, see 0.8-10a) |
| `/admin/announcements`, `/admin/pages` (only slimmer row menus) | 552 KB, 29 ms / 294 KB, 19 ms | 279 KB, 21 ms / 148 KB, 14 ms |
| Memory (RSS) | 483 MB after the HTTP measurements, 272 MB after the chat load | 272 MB or 238 MB, both within budget |
| Database pool lives on `globalThis` (server and Next.js share one), `max` explicitly 10 | two possible pools | one pool |
| `Cache-Control: public, max-age=2592000` for `/fonts/*` (build files under `/_next/static` are already `immutable`) | `max-age=0` | 30 days |

Checked and deliberately not implemented:

- **Process-wide cache for feature switches and organiser name.** Saves only two queries of about 0.5 ms per page, but would hide every direct change of the database (maintenance, tests) until invalidation. The session query has to run on every request anyway so that a withdrawal takes effect immediately.
- **Compression:** Next.js already compresses text responses (gzip), and file downloads run before Next.js and stay uncompressed.
- **Debouncing the bell and memoizing the contexts:** `useLiveData` already performs only one request at a time per client. The context values only change when data changes. No measurable gain.
- **Socket.IO:** Chat events already go only to the room or the accounts of the participants, delivery is at p95 6 ms. `publishToAll` (empty hints) triggers a fetch at every client (see 0.8-10c).
- **Node and Docker settings:** no change, memory is within budget.

**Still above budget** (task for 0.8-10a to c, before `check:perf` may fail in 0.8-11): queries per page (home page 26, profile 15, chat 12 to 13, tournament pages 16 to 18. The session, feature, name and navigation queries cost about four per page) and per GET entry point (`/notifications` 15, `/tournaments/[id]/data` 12, chat GETs 7 to 10). Seq scan over `files` in the file list of a category.

**Open risk:** `readTournament` starts up to 10 queries at the same time, as many as the pool (`max` 10) has connections. In a load peak with many tournament pages, queries wait in the queue (time limit 5 s). The chat measurement does not cover this, 0.8-10a measures `/tournaments/[id]/data` under 60 clients.

## Optimizations in 0.8-10a

Measured on 2026-12-12 with `npm run perf` on the same machine. Before is the state after 0.8-10. Behavior and responses are unchanged (exceptions: the file list and the announcement administration load page by page, see below).

| Target | Queries before | Queries after | Budget |
| --- | --- | --- | --- |
| `/` (home page) | 26 | 14 | ≤ 14 |
| `/people/[accountId]` | 15 | 9 | ≤ 12 |
| `/chat` | 13 | 9 | ≤ 12 |
| `/chat/rooms/[id]`, `/chat/direct/[accountId]` | 12 or 13 | 8 | ≤ 12 |
| `/tournaments/[id]` (all subpages, knockout) | 16 to 18 | 9 (leaderboard 10) | ≤ 12 |
| `GET /tournaments/[id]/data` | 12 | 5 | ≤ 6 |
| `GET /chat/list` | 7 | 4 | ≤ 6 |
| `GET /chat/unread` | 9 | 4 | ≤ 6 |
| `GET /chat/rooms/[id]/messages`, `GET /chat/direct/[accountId]/messages` | 8 or 10 | 6 | ≤ 6 |
| `GET /notifications` | 15 | 8 | ≤ 9 (own budget, 0.10-05: one more query for the unread mentions of the rooms, which no other query covers) |
| `/files`, `/files/categories/[id]` | 9 or 11, 1.5 MB, 64 ms | 7, 51 KB, 11 ms | ≤ 12 |
| `/admin/announcements` | 7, 279 KB | 8, 116 KB | ≤ 12 |

All pages and GET entry points are thus within budget, and the query count was the same in all runs.

- **One installation query instead of two** ([`installation.ts`](../src/server/installation.ts)): LAN name and turned-off areas come from one row in one query, one query less on every page. In route handlers a request scope ([`request-scope.ts`](../src/server/request-scope.ts)) memoizes the row, because React `cache()` has no effect there (`GET /notifications` read the areas twice). If only one column is unreadable, the query falls back to single queries, so a missing name does not close the areas.
- **The session carries more** ([`sessions.ts`](../src/server/accounts/sessions.ts)): join time per group (`joinedAt`) and read baseline (`readBaselineAt`) come from the query that runs anyway, `withJoinTimes` and `readBaseline` are gone. The hourly extension runs in the same statement. Because every request and every socket event reads the session anew, leaving a group takes effect immediately as before (`tests/integration/chat-membership-left.test.ts`).
- **Chat:** `listReadableChats` reads rooms, conversations and read state in one query, `countUnread` counts rooms and direct conversations in one statement, `listChats` fetches both lists in one. Partner and conversation of a direct conversation come from one query and are passed on to `listMessages`. The first unread message reads its read position only for this chat.
- **Bell:** The new announcements are a column of the announcement query (`newAnnouncementSql` in [`unread.ts`](../src/server/unread.ts) remains the single rule for this).
- **Tournaments:** `readBrackets` is one query with JSON subqueries (entries with players, matches with reports, round times) instead of five, `readTeams` one instead of three, `readTournament` uses the entries of the bracket query also for the list of individual registrations. `readParticipations` (home page, profile) filters involved tournaments and the team name in SQL.
- **File list page by page** (`GET /files/list`, [architecture.md](architecture.md#managing-and-finding-files)): The page carries only categories with counters (correlated count via `files_category_idx`), 100 rows per request, keyset paging, search and sorting on the server. `/files` weighs 51 instead of 1,473 KB, the page time drops from 64 to 11 ms.
- **Announcement administration:** 50 rows per status, more via `GET /admin/api/announcements`.
- **Own budgets** (`queriesOf` in [`budgets.ts`](../tests/perf/budgets.ts)): The home page (announcements, matches, schedule, chats, pages) and `GET /notifications` (chat, announcements, invitations, results) combine several independent sources. Further bundling would mix domain functions. They are exactly at the budget, 0.8-11 checks them there. `GET /screen/data` (0.10-11) may use 9: programme, announcements, polls, totals and the running tournaments are independent sources, and the tournament slides read the running tournaments, their trees and the attempts of leaderboards with one query each (measured 10.5 ms median). Since 0.10-11a it may use 10: the latest results are one more query over all tournaments, also finished ones, which the running ones do not cover. Since 0.10-12 it may use 11: how the view is set up is read first, together with the chosen page, because it decides which of the other queries run at all. The page `/screen` renders the same data next to the LAN name and may use 13 (0.10-12).

Known and not fixed:

- **Sequential scans in the bracket query** (`tournament_entries` 1,232 rows, `accounts` 7,930 row passes, `tournament_team_members` 2,080): For the home page the query reads all ten tournaments of the seed, so the planner reads the tables completely and joins them. The row count comes from the loops over 60 accounts. Mean 3.3 ms. `check:perf` (0.8-11) has to exempt this query or define the limit by runs instead of rows read.
- **Memory after the HTTP measurements** varies between runs (272 MB after 0.8-10, 416 MB in this run, 225 MB after the chat load), budget 300 MB. According to the numbers the query changes cause no increase, the peak depends on Node's garbage collection. Open for 0.8-11, which checks the value in 2 of 3 runs.
- **Open risk from 0.8-10 (`/tournaments/[id]/data` under 60 clients)** gets smaller because `readTournament` now starts only 3 queries instead of 10 at the same time. A separate load measurement is still outstanding.

## Client JavaScript in 0.8-10b

Measured with `npm run perf`, before and after on the same machine. JavaScript of a first visit (gzip), without budget change (≤ 250 KB total, ≤ 60 KB route-specific):

| Route | before KB | after KB |
| --- | --- | --- |
| Shared part (all measured routes) | about 204 | about 187 |
| `/` | 219.7 | 202.8 |
| `/chat` | 222.2 | 204.8 |
| `/announcements` | 211.4 | 194.4 |
| `/files` | 225.1 | 204.4 |
| `/pages/[id]` | 210.6 | 193.6 |
| `/tournaments/[id]` (knockout) | 236 (32 specific) | 219.3 (32.3 specific) |
| `/admin/participants` | 221.8 | 203.4 |

- **Texts per language:** `#texts` (`imports` in `package.json`) is an empty registry in the browser (`texts-browser.ts`), both languages on the server and in tests (`texts-server.ts`). The `LanguageProvider` loads the texts of the page as a separate bundle. `tests/browser/language.test.ts` checks that the other language is not transferred.
- **Only on demand:** Dialogs (`lazyDialog` in `src/ui/components/lazy-dialog.tsx`) load on first opening, the tournament bracket including match detail with the tab that shows it. The measured knockout view shows the bracket itself, so its route-specific part hardly changes.
- **Gallery:** The component gallery is its own route and is only loaded there, lazy loading would gain nothing.
- **Memory:** RSS after the HTTP measurements 265 MB before, 452 MB and in a second run 246 MB after (after the chat load 234, 231 and 218 MB). The peak is measurement variation, as since 0.8-10a, and remains a task of 0.8-11.

## Chat history and broadcasts in 0.8-10c

| Change | Before | After |
| --- | --- | --- |
| Messages in the DOM of an open chat, reader at the end | unlimited (every received and loaded one stays) | at most 200, with them the file card query |
| `notifications:changed` and `tournaments:changed` to all with 20 changes within 500 ms, per client | 20 hints | 2 hints (immediately and at the end of the window) |

The values follow from the rules and are proven by tests ([`chat.test.ts`](../tests/browser/chat.test.ts), [`signal-bundling.test.ts`](../tests/unit/signal-bundling.test.ts)), not measured with `npm run perf`: its scenarios trigger neither long sessions nor bursts of changes. Deliberately left as is: whoever reads upwards keeps everything loaded in the DOM, because discarding would shift the reading position. The hints still go to all instead of only those affected, because who is affected would have to be derived at each of the sending places from permissions and teams.

## Load and cleanup in 0.8-10d

Measured on 2026-12-12 with `npm run perf:load` on the same machine, two runs per state (means, requests per second / p95 in ms). Before 0.8-10a is `744d227`, after 0.8-10a is `e66523a`. All runs without errors.

| Target | before 0.8-10a | after 0.8-10a | after 0.8-10d |
| --- | --- | --- | --- |
| `GET /tournaments/[id]/data` (knockout) | 415 / 170 | 472 / 151 | 473 / 151 |
| `/tournaments/[id]` | 145 / 471 | 151 / 455 | 153 / 452 |
| `/tournaments/[id]/bracket` | 148 / 455 | 153 / 448 | 152 / 457 |
| `/` | 120 / 545 | 123 / 538 | 120 / 545 |
| `GET /notifications` | 204 / 325 | 231 / 290 | 232 / 290 |
| `GET /chat/list` | 661 / 108 | 676 / 107 | 669 / 108 |
| `GET /chat/unread` | 664 / 107 | 743 / 100 | 761 / 97 |
| `GET /chat/rooms/[id]/messages` | 568 / 124 | 621 / 116 | 624 / 116 |

0.8-10a also brings something under load, unlike the sequential measurement suggested: up to 15 % more throughput and shorter waiting time for a connection (data request of a tournament p95 51 → 33 ms, longest queue 508 → 109). But the comparison mixes all changes of 0.8-10a. For the three JSON modules the state of 0.8-10c was therefore measured with individually reverted modules:

| Target | 0.8-10c | only `tournament-teams.ts` reverted | all three reverted |
| --- | --- | --- | --- |
| `GET /tournaments/[id]/data` (knockout) | 481 / 149 | 437 / 160 | 401 / 175 |
| `GET /tournaments/[id]/data` (team) | 543 / 137 | 514 / 146 | 437 / 176 |
| `/tournaments/[id]`, pool waiting time p95 | 81 ms | 95 ms | 117 ms |
| `GET /chat/list` | 674 / 109 | – | 671 / 108 |

Decisions (threshold: at least 10 % in throughput or p95, or a clearly shorter waiting time with an effect on them):

- **`tournament-bracket.ts` stays.** Carries most of the gain in the data request.
- **`tournament-teams.ts` stays, narrowly.** For the knockout data request 10 % more throughput and 11 ms shorter p95, the queue halved, also for individual tournaments, because otherwise three empty queries run.
- **`chat/list.ts` goes back to two single queries.** Throughput and p95 of `GET /chat/list` are the same, the 3 ms shorter pool waiting time does not reach the caller. With this the `as` casts are gone too. `GET /chat/list` needs 5 instead of 4 queries, the home page 15 instead of 14 (budget adjusted), `GET /notifications` does not read the list and stays at 8. The home page is within the variation under load (123 → 120 requests per second).
- **Page marks** of the file list and announcement administration use [`page-marks.ts`](../src/server/page-marks.ts). Checking the fields remains with the respective list.
- **`joinedAt`** is mandatory in `chat-permissions.ts`.
- **`file-results.tsx` stays next to `useLiveData`.** `useLiveData` reloads an address completely on a signal. The file list appends pages, aborts on a sort change and keeps the shown rows. A common version would need both in one hook.
- **The fallback in [`installation.ts`](../src/server/installation.ts) stays.** Without it a read error occurring only for the LAN name would close all areas and also `/admin/settings`, because the admin frame needs the switches.
- **[`request-scope.ts`](../src/server/request-scope.ts) stays.** 17 lines, one integration in `route-http.ts`, saves the duplicate installation query per route handler.

With `npm run perf` on the final state all pages and GET entry points are within the query budget. Not touched by this step and open for 0.8-11: the sequential scan of the bracket query (see 0.8-10a), a scan over `group_memberships` (1,008 rows) in the group list of the admin area and the memory after the HTTP measurements (303 MB with a 300 MB budget, after the chat load 234 MB).

## Final state in 0.8-11

Measured on 2026-12-12 with `npm run check:perf` on the same machine as the baseline (0.8-08, 0.8-08a). The check passes in the first run.

| Measurement | Baseline | Final state | Budget |
| --- | --- | --- | --- |
| `/` (home page) | 65 queries, 33 ms | 15 queries, 21 ms | ≤ 15 |
| `/people/[accountId]` | 50 queries, 16 ms | 9 queries, 17 ms | ≤ 12 |
| `/chat` | 15 queries | 10 queries, 13 ms | ≤ 12 |
| `/tournaments/[id]` (knockout) | 16 to 18 queries | 9 queries, 16 ms | ≤ 12 |
| `GET /notifications` | 15 queries, 25 ms | 8 queries, 11 ms | ≤ 8 |
| `GET /chat/unread` | 10 queries, 20 ms | 4 queries, 7 ms | ≤ 6 |
| `GET /tournaments/[id]/data` | 12 queries | 5 queries, 9 ms | ≤ 6 |
| `/files` | 98 ms, 2.3 MB | 11 ms, 51 KB | ≤ 80 ms (median) |
| `/admin/announcements` | 29 ms, 552 KB | 14 ms, 117 KB | ≤ 80 ms (median) |
| `POST /login` (median / p95) | 144 / 201 ms | 137 / 142 ms | p95 ≤ 400 ms |
| JavaScript per route (gzip) | 210 to 236 KB | 194 to 219 KB | ≤ 250 KB |
| LCP / INP / CLS, highest value | 184 ms / 24 ms / 0.024 | 168 ms / 16 ms / 0.024 | ≤ 1.0 s / ≤ 100 ms / ≤ 0.05 |
| Chat delivery, p95 | 5.7 to 6.8 ms | 7.2 to 7.9 ms | ≤ 150 ms |
| RSS during the HTTP measurements | 483 MB (single value) | 431 MB (maximum) | ≤ 600 MB |
| RSS after the chat load | 272 MB | 228 MB | ≤ 300 MB |

Times are medians unless stated otherwise. All pages have a p95 under 25 ms.

**Memory explained:** The budget “≤ 300 MB after the HTTP measurements” checked a single point in time that varied between 246 and 487 MB. Measuring after every target shows the reason: when rendering the pages, memory grows steadily to about 460 MB because V8 collects late on a machine with a lot of RAM. The first large garbage collection (in this run during the sign-ins) brings it back to about 210 MB. So it is no leak, and the single value only showed whether the collection had already run. Therefore the maximum over all targets is now rated with a budget of 600 MB (about a quarter of reserve, uncritical for the reference laptop). The limits after the chat load (≤ 300 MB, growth ≤ 20 MB) stay and detect growing memory.

## Follow-ups after 0.8-11

A review of the optimizations resulted in three simplifications that replace the states above:

- **Session extension** is a separate statement again: one more query, at most once per session and hour. Join times and read state still come from the session query.
- **`readTeams`** reads with three queries again instead of one JSON query.
- **Individual tournaments** no longer call `readTeams`, because there can be no teams there (foreign key on `entry_kind`).

Measured on 2026-12-12 on the same machine, `npm run perf:load` with two runs (means, requests per second / p95 in ms). The other targets are within the variation.

| Target | after 0.8-10d | now | Queries before → now |
| --- | --- | --- | --- |
| `GET /tournaments/[id]/data` (knockout) | 473 / 151 | 553 / 132 | 5 → 4 |
| `/tournaments/[id]` | 153 / 452 | 161 / 425 | 9 → 8 |
| `GET /tournaments/[id]/data` (team) | 543 / 137 (state 0.8-10c) | 522 / 137 | 5 → 7 |
| `/tournaments/[id]/participants` (team) | – | – | 9 → 11 (budget ≤ 12) |

**Own budget:** The data request of a team tournament needs 7 queries instead of at most 6 like other GET entry points. `check:perf` measures it as `GET /tournaments/[id]/data (Team)` with the budget 7 (`queriesOf`). Reason: the three queries for teams, members and invitations are more readable and type-safe than one bundled JSON query, and the number of queries is a self-imposed limit and no reason to make code less clean.

## Browser tabs in 0.12-05

Measured on 2026-12-26 with `npm run check:perf` on the same machine as the baseline, before any change to the client or server.

| Tabs | Situation | p50 ms | p95 ms | HTTP requests/s | Requests per tab and message | CPU % of one core | RSS MB (highest) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 60 | only the connection | 8 | 9 | 0 | 0 | 1 | 226 |
| 60 | other area open | 8 | 9 | 114 | 0.5 | 22 | 411 |
| 60 | room visible | 508 | 561 | 370 | 1.72 | 118 | 656 |
| 150 | only the connection | 8 | 10 | 0 | 0 | 1 | 656 |
| 150 | other area open | 8 | 11 | 286 | 0.5 | 40 | 660 |
| 150 | room visible | 1221 | **1355** (budget 200) | 385 | 0.81 | 116 | 770 |

No message was lost or duplicated and no request failed.

- **The cause is the read report.** With the room visible, every message makes a tab report it as read, which signals all tabs of the account to load the bell and the unread counters again. The Node process then works at its limit, delivery waits behind the requests.
- **Requests per tab and message only mean something together with the time.** At 150 tabs the value is below the budget because the server is overloaded: reports and reloads that pile up are merged into one. At 60 tabs it is 1.72.
- **RSS** is not comparable with the memory budget: it is read without a garbage collection, stays high from the measurements before and includes the queries the test build records.

## Browser tabs in 0.12-06

The unread counters are counted in the browser, and a read report no longer signals the tab that sent it. Measured on 2026-12-26 with `npm run check:perf` on the same machine.

| Tabs | Situation | p95 ms before → after | HTTP requests/s | Requests per tab and message | CPU % of one core |
| --- | --- | --- | --- | --- | --- |
| 60 | other area open | 9 → 8 | 114 → 0 | 0.5 → 0 | 22 → 1 |
| 60 | room visible | 561 → 23 | 370 → 225 | 1.72 → 0.98 | 118 → 36 |
| 150 | other area open | 11 → 9 | 286 → 0 | 0.5 → 0 | 40 → 1 |
| 150 | room visible | 1355 → **1084** (budget 200) | 385 → 329 | 0.81 → 0.65 | 116 → 114 |

No message was lost or duplicated and no request failed.

- **150 tabs with the room visible stays a known deviation.** Every message is still reported as read by one of an account’s tabs, and the other tabs of the account load the bell for the `chat:read` that follows. 0.12-07 bundles the reports and loads the bell only on a real change.

## Browser tabs in 0.12-07

A tab sends at most one read report in 2 s, loads the bell for a `chat:read` of another tab only if the bell may list something of that chat, and `files:changed` is bundled like `notifications:changed`. Measured on 2026-12-27 with `npm run check:perf` on the same machine.

| Tabs | Situation | p95 ms before → after | HTTP requests/s | Requests per tab and message | CPU % of one core |
| --- | --- | --- | --- | --- | --- |
| 60 | room visible | 23 → 74 | 225 → 30 | 0.98 → 0.14 | 36 → 7 |
| 150 | room visible | 1084 → **156** (budget 200) | 329 → 75 | 0.65 → 0.14 | 114 → 14 |

No message was lost or duplicated and no request failed. The budget of 0.12-05 is met, so there is no known deviation any more.

- **60 tabs have a higher p95** (74 ms instead of 23 ms, maximum 97 ms). The reports of the tabs now arrive together every 2 s instead of spread over the messages. This is one run and far below the budget.

## Content-Security-Policy in 0.12-09

Every request without a body now gets a nonce and a policy from the proxy. Pages were already rendered per request (`force-dynamic`), so the nonce takes no static page away. Measured on 2026-12-27 with `npm run check:perf` on the same machine before and after, all budgets met in both runs.

| Measurement | Before | After |
| --- | --- | --- |
| Pages: median of the medians / highest p95 | 11.7 / 27.5 ms | 11.8 / 28.1 ms |
| HTML of all pages together (nonce attributes) | 3.79 MB | 3.83 MB (+1.1 %) |
| LCP, highest of the 12 views | 192 ms | 208 ms |
| Memory: peak while pages render / after the chat load | 461 / 201 MB | 482 / 205 MB |

## State at the end of v0.12

Measured on 2026-12-27 with `npm run check:perf` on the same machine. All budgets were met in the first run and there is no known deviation.

| Measurement | Value | Budget |
| --- | --- | --- |
| JavaScript per route, gzip (highest: knockout tournament) | 234.8 KB | 250 KB |
| CSS per route, gzip | 24.6 KB | 40 KB |
| LCP, highest of the 12 views | 188 ms | 1000 ms |
| Chat burst with 60 clients, p95 / highest maximum | 7.5 / 21.2 ms | 150 / 500 ms |
| 150 browser tabs with the room visible, p95 | 167 ms | 200 ms |
| Memory: peak during the HTTP measurements / after the chat load | 452 / 206 MB | 600 / 300 MB |
