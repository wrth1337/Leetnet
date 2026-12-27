# Development

Developing locally, testing, building releases and working with Claude Code.

- [Developing locally](#developing-locally)
- [Working with Claude Code](#working-with-claude-code)
- [Tests and harness](#tests-and-harness)
- [System tests and acceptance tests](#system-tests-and-acceptance-tests)
- [Releases](#releases)

## Developing locally

You need Node.js 24, npm, Bash and Docker Compose 2.33.1 or later. Start in the project directory.

```sh
npm ci
npm run dev
```

`npm run dev` starts PostgreSQL in the separate Compose project `leetnet-dev`, runs Flyway and sets up the admin account on the first start. Open `http://127.0.0.1:3000` and sign in with the nickname **Admin** and the password **Admin**. The development server and the database are reachable on the loopback address. Next.js and Socket.IO run in one process ([live connections](architecture.md#live-connections-socketio)): pages and components hot reload, changes to the server entry point and to `src/server/realtime/` only apply after restarting `npm run dev`.

With `LEETNET_DEV_ADMIN_PASSWORD` you can set your own initial password for a new development database. `LEETNET_DEV_PROJECT` allows a separate development installation, its default is `leetnet-dev`. The development database is kept when Next.js stops. On later starts the last saved password applies.

On the first start an empty development database is filled with an invented party: LAN name and logo, 30 accounts with seats and groups, pages, announcements with comments and a schedule from yesterday to the day after tomorrow. All accounts use the development password, and the console names it at every start, for example with **Jule** (participant), **Tobi** (tournament crew) and **Bea** (organiser). The times are relative to the moment of filling. A database with content is never touched.

```sh
npm run dev:reset
```

`npm run dev:reset` empties the development database (only this database, not the stored files), runs Flyway and fills it again, then stops. `LEETNET_DEV_SEED=0` leaves a new database without demo data. The data lives in [`tests/demo/`](../tests/demo/party.ts): accounts, groups, pages, announcements with polls, the programme, chats, small files of every kind, a tournament of every format and the projector settings. All times are relative to the moment of filling, and Jule is the account with unread messages and a result to confirm. The data goes through the server functions of the app and is shared with the documentation screenshots. It is not part of the built images.

## Working with Claude Code

Claude Code reads the [development rules](../AGENTS.md) through [CLAUDE.md](../CLAUDE.md). A work plan step is assigned there with `/schritt <ID>` ([skill](../.claude/skills/schritt/SKILL.md)). The agents [`architektur-review`](../.claude/agents/architektur-review.md) and [`ui-review`](../.claude/agents/ui-review.md) check a step before it is ticked off.

## Tests and harness

After `npm ci` the harness can be run in the project directory.

```sh
npm run check:harness
```

The harness runs locally after installation. It checks the code with ESLint and tests its rules on small, temporary TypeScript projects. Valid module imports must pass, and a server import from the UI, an import cycle, a type error and a conditionally called React hook must be reported.

`npm run check:deadcode` ([check](../scripts/check-deadcode.mjs), configuration in [`knip.json`](../knip.json), part of `check:harness`) reports unused files, exports, types and dependencies with knip, and itself unused CSS classes, design tokens, text keys and scripts. A name counts as used if it occurs anywhere in the code, also as a fixed part of a composed class (`button-${variant}`). Text keys count as used with `.key` or as a string. `--breakpoint-*` tokens are exempt (they are in media queries for documentation). New entry points (scripts, test runners) go under `entry` in `knip.json`, tools that are only loaded through `node --import` (`tsx`) under `ignoreDependencies`.

The pixel font `public/fonts/ArialPixel-Leetnet.ttf` of the skin “CS 1.6” is built from the original font with `python3 scripts/build-cs16-font.py` (needs `fontTools`). The file in the repository is only regenerated after a change to the script.

| Stage | Command | What it checks |
| --- | --- | --- |
| Now, even without the app | `npm run check:harness` | Linting, stylesheet rule (`npm run check:styles`), dead code rule (`npm run check:deadcode`) and executable self-tests of the configuration |
| From the first application code in `0.1-01` | `npm run typecheck` and `npm run check:architecture` | Strict TypeScript check and dependencies under `src/` |
| Unit tests | `npm run test:unit` | Component tests and later domain unit tests |
| Integration tests | `npm run test:integration` | First installation, permissions and HTTP entry points with isolated PostgreSQL test databases |
| Browser test | `npm run test:browser` | Keyboard operation, layout and skins in the browser |
| System tests | `npm run test:system` | Compose start, offline operation, installation from the release archive on a fresh machine without internet, backup and restore, automatic backups and the health check, acceptance tests of file storage and notifications, and `scripts/test-migrations.sh` |
| Performance measurement | `npm run perf` | Seed of a large database, server time and queries per page and entry point, plans of the most expensive queries, JavaScript/CSS and Web Vitals per route (Chromium), chat delivery with 60 Socket.IO clients, memory of the Node process. Report under `.cache/perf/`, method, budgets and the optimizations of 0.8-10 in [`docs/performance.md`](performance.md). The database pool (`max` 10) lives on `globalThis`, `next.config.mjs` sets a 30-day cache for `/fonts/*` |
| Performance budget | `npm run check:perf` | Like `npm run perf` (Docker Compose and Chromium), fails when a budget from [`tests/perf/budgets.ts`](../tests/perf/budgets.ts) is exceeded: query counts, assets, sequential scans and chat losses immediately, times and memory only in 2 of 3 measurements. Includes 60 and 150 simulated browser tabs, whose delivery time is a known deviation until 0.12-07 |
| Measurement under load | `npm run perf:load` | 60 concurrent clients per entry point: throughput, p95 and waiting time in the database pool. Report under `.cache/perf/load.md`, method in [`docs/performance.md`](performance.md) |
| Changed code only | `npm run test:affected` | The unit, integration, browser and system tests the uncommitted changes need ([below](#affected-tests)) |
| Check without a database | `npm run check` | Harness, types, architecture and unit tests |
| Full check | `npm run check:full` | Additionally integration, browser and system tests, `check:perf` and build |

The product tests use the Node test runner with `tsx` for TypeScript and TSX. Test files ending in `.test.ts`, `.test.tsx`, `.test.js`, `.test.mjs` or `.test.cjs` live under `tests/unit/`, `tests/integration/`, `tests/browser/` or `tests/system/`. An empty test area or a failed test ends the respective command with an error. Integration, browser and system tests as well as `check:full` need Docker Compose with access to the Docker service. Browser and system tests start Chromium through `launchChromium` (`tests/fixtures/browser.ts`), which sets all pages to `de-DE`. A test requests English with `locale: 'en-US'`. Whatever the Content-Security-Policy blocks on a page is collected from the console, and `browser.close()` then fails the test. For browser and system tests run `npx playwright install chromium` once. Alternatively `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can point to an existing Chromium or Chrome program. The LAN acceptance tests are listed as separate steps in the work plan.

`npm run test:system` is needed for changes to `compose*.yaml`, `Dockerfile*`, `db/migrations/` or the start scripts (`scripts/start.sh`, `scripts/dev.sh`) and before every LAN acceptance test.

### Affected tests

```sh
npm run test:affected
```

Runs only the tests the uncommitted changes need, compared with the last commit and including new files ([`scripts/test-affected.mjs`](../scripts/test-affected.mjs)). `-- --list` only prints the selection, and naming files asks what a change to them would run:

```sh
npm run test:affected -- --list src/ui/admin/rooms-view.tsx
```

The selection ([`scripts/affected-selection.mjs`](../scripts/affected-selection.mjs)):

- A changed test file runs. So does every test that imports a changed file, directly or through others (import graph of dependency-cruiser).
- Integration and browser tests mostly reach the app over HTTP, so their imports say little. [`tests/affected.json`](../tests/affected.json) maps routes and views (`areas`) to their test files. A changed file selects the areas of everything under `src/app/` that imports it.
- A text module runs `i18n.test.ts` and the views whose files read one of the changed keys.
- `everything` in the same file lists what runs the unit, integration and browser suites as a whole: sessions, permissions, `route-http.ts`, Socket.IO, migrations and the test environment. Changed dependencies and a file in no area do the same. `system` lists what runs the system tests. `ignore` lists what no test depends on.

Shared files such as a component, the root layout or a module the header uses select many or all tests, because every view shows them. The harness fails if a file under `src/app/` or an integration or browser test belongs to no area, or a pattern matches nothing. Lint, types and architecture stay with `npm run check`, the performance budget with `npm run check:perf`.

### Single files and test environment

```sh
npm run test:integration -- tests/integration/login.test.ts
```

```sh
npm run test:browser -- tests/browser/skins.test.ts
```

Instead of single files the test runner also accepts patterns, for example `npm run test:browser -- tests/browser/chat*.test.ts`. A pattern without a match aborts the run.

Integration and browser tests start through the [test runner](../scripts/run-tests.mjs), because a direct call with `node --test` has no test environment. Each run creates a PostgreSQL container with a migrated and initialized template database, from which every test gets its own copy, and a production build that every test starts with the [server entry point](../src/server/main.ts) against its database ([test environment](../scripts/test-environment.mjs)). The build lives under `.cache/leetnet-test-build/` and is reused as long as `src/`, `public/`, `tests/fixtures/app/`, `scripts/build-server.mjs`, dependencies and configuration do not change. Pages that only tests need live under `tests/fixtures/app/` and end up neither in `npm run build` nor in the Docker image. The development server and `.next/` stay untouched. After an abort the run cleans up its containers and databases. If it was killed hard (`kill -9`), the next run does that.

Test files run in parallel: by default two thirds as many as there are processor cores, at most 8 (system tests half the cores, at most 2). `LEETNET_TEST_CONCURRENCY` sets a different value, for example a lower one on a machine that is busy with other things. Unit, integration and browser test files are started by [`scripts/run-test-files.mjs`](../scripts/run-test-files.mjs): those that took longest in earlier runs first, so that no slow file starts last, and unmeasured ones before them.

Every run of a suite writes the times of the production build, of the template database and of every test file to `.cache/test-timing/` ([`scripts/test-timing.mjs`](../scripts/test-timing.mjs)), with the name and the first error line of every failed test, prints the 15 slowest files and keeps the last 20 summaries per suite.

The test build skips the type check of Next.js, because `npm run check` has checked the types already (`LEETNET_TEST_BUILD`, set by the test environment). `npm run build`, the Docker images and test builds in CI (`CI` set) still check them, including the route types that only a Next.js build generates.

### Flaky tests

```sh
npm run test:flaky -- integration 5
```

[`scripts/test-flaky.mjs`](../scripts/test-flaky.mjs) runs a suite several times (5 without a number) with its normal concurrency and then lists every failed test with how often it failed, how often its file ran and the last message. `npm run test:flaky -- report` lists the same for all runs recorded under `.cache/test-timing/`, including those of single files.

A test that fails only now and then is fixed at its cause. Automatic retries are not allowed. The causes found so far:

- A time limit measures the machine too. Count or order what the limit was meant to show, such as how many failed logins a valid one had to wait for.
- A count or text read right after `waitFor()` can belong to the view before a change. Wait for the new address first and repeat the assertion with `eventually()`.
- A counter for database queries counts only the queries of the call under test (`AsyncLocalStorage`), because connections and timers query on their own.
- A port that Docker chose can be taken by the time a container is recreated with it. Tests that recreate the database use a port outside the range of outgoing connections.
- A connection closed while the client is still sending can lose the answer. The server closes only its side first.
- Chromium breaks off connections when a network interface of the machine changes (`ERR_NETWORK_CHANGED`), for example when another test creates a Docker network. System tests with a browser run one at a time after the others.

### Writing browser tests

- Sign in with `openSession(page, origin, nickname, password)` ([`tests/fixtures/session.ts`](../tests/fixtures/session.ts)). Only the tests of signing in fill in the form.
- `launchChromium()` returns the browser of one test. All tests of a file share one Chromium, `close()` closes the pages of the test. Pages still open when the test server stops are closed first, because a page that loses its server shows errors of its own.
- A test that cuts the live connection uses `cuttableConnection` ([`tests/fixtures/live-connection.ts`](../tests/fixtures/live-connection.ts)). Closing a connection attempt with Playwright alone makes the client wait 20 seconds before the next one.
- Wait for what the test needs, such as `interactive(locator)` before a key press. `networkidle` is sometimes never reported under load.
- Each test starts a server of its own against a database of its own. Starting takes under half a second, so tests do not share servers.

### Screenshot comparison of the gallery

`tests/browser/component-gallery.test.ts` compares the gallery per skin with the reference images under `tests/browser/screenshots/` (at most 0.1 % differing pixels) and checks the text contrast. If an image differs, the current capture is under `.cache/screenshot-failures/` until the next comparison of this image. After an intended change the references are rewritten and looked at before committing:

```sh
LEETNET_UPDATE_SCREENSHOTS=1 npm run test:browser -- tests/browser/component-gallery.test.ts
```

The images depend on font rendering and the Chromium version. On another machine new references may be needed.

### Screenshots for the UI review

`npm run ui:screenshots` starts the app like a browser test with sample data and captures the named views in every skin at 1440 and 390 px. `LEETNET_UI_SIZES` picks other viewports by name (`desktop` 1440×900, `phone` 390×844, `laptop` 1366×768, `fullhd` 1920×1080, `qhd` 2560×1440, `ultrawide` 3440×1440, `uhd` 3840×2160) and `LEETNET_UI_SKINS` limits the skins, for example `LEETNET_UI_SIZES=laptop,fullhd,qhd,ultrawide LEETNET_UI_SKINS=catppuccin-mocha,cs16 npm run ui:screenshots -- participant:/`. Images and a list (`index.md`, with HTTP status and horizontal overflow) are then under `.cache/ui-review/`. Every run replaces the previous one. Roles (`participant:`, `visitor:`, otherwise admin), clicks (`>>button name`) and the sample data are described in [`tests/ui-review/capture.ts`](../tests/ui-review/capture.ts). Like the browser tests it needs Docker Compose and Chromium.

```sh
npm run ui:screenshots -- /admin/participants participant:/chat/rooms/1 '/admin/chat-rooms>>Raum anlegen'
```

The Claude Code agent [`ui-review`](../.claude/agents/ui-review.md) compares these images with [`docs/design-system.md`](design-system.md), and `/schritt` uses it for every step with an interface.

### Screenshots for the documentation

`npm run docs:screenshots` produces the images for the README, documentation and landing page under `docs/screenshots/de/` and `en/`. It starts the production build like a browser test with the invented party “ColdOak LAN” (in the respective language) and captures every view at 1440 px in the default skin. `<view>-<skin>.webp` and `<view>-mobile.webp` (390 px) exist for a selection. Server and browser run on a fixed time, so another run without a change to the interface replaces the files byte for byte (on the same machine with the same Chromium version). The party is the one of the development database ([`tests/demo/`](../tests/demo/party.ts)), [`demo-data.ts`](../tests/docs-screenshots/demo-data.ts) adds what only the pictures need, and [`capture.ts`](../tests/docs-screenshots/capture.ts) describes the views. The demo time is in June 2030. It must be before the real clock, because the database keeps its own time. Like the browser tests it needs Docker Compose and Chromium.

### Run times

Measured on 2026-12-27 on an Intel Core i7-1365U (12 threads) with 31 GB RAM and existing Docker images.

| Suite | Before, new build (6 files at once) | After, new build (8 at once) | After, build from cache |
| --- | --- | --- | --- |
| `test:integration` | 153 s | 119 s | 106 s |
| `test:browser` | 295 s | 153 s | 150–151 s |
| Both together | 448 s | 272 s (39 % faster) | 256–257 s |

The values come from runs without a failed test. Under this load a few tests with tight time limits fail now and then and pass on their own: the sign-in under 500 ms in `abuse-protection.test.ts` and `chat-mentions.test.ts` (both also with 6 files at once), and once the loading note in `files.test.ts`.

Where the time went (measured with the build from cache, except for the first values of 153 s and 295 s):

| Change | Effect |
| --- | --- |
| Slowest files first, fewer fixed waits and a test build without type check, still 6 files at once | integration suite from 153 s to 127 s, browser suite from 295 s to 181 s |
| of that, the projector test moving the page's clock instead of waiting for slides | that file from 154 s to about 25 s |
| of that, the test build without the type check of Next.js | build from 8 s to 4 s |
| 8 instead of 6 files at once | integration suite from 127 s to 106 s, browser suite from 181 s to 152 s |

10 files at once were slightly faster (100 s and 141 s) but made a browser test fail. Turbopack, the default of `next build`, builds twice as fast as `--webpack` (8 s against 16 s). The database wrote too little to matter (0–1 % iowait), so it keeps its settings.

The browser suite was made faster again on the same day and the same machine:

| Suite | Before | After |
| --- | --- | --- |
| `test:browser`, build from cache | 156 s (79 files, 1105 s together) | 126–129 s (81 files, 912–934 s together) |

Most of the gain comes from stopping the test server at once. Before, about every second test waited five seconds for the server to shut down while its browser was still connected. Also, tests sign in without the form, a test no longer runs into the 20 second timeout of the live connection, and the two largest files are split so that they run in parallel.

One full run of the parts of `npm run check:full` on 2026-12-27:

| Part | Time |
| --- | --- |
| `check` | 26 s |
| `test:integration` | 130 s |
| `test:browser` | 126 s |
| `test:system` (9 files, 2 at once) | 534 s |
| `check:perf` | 352 s |
| `build` | 4 s |
| Together | 1172 s |

### Checks on GitHub

Every push and pull request to `main` starts [`ci.yml`](../.github/workflows/ci.yml): `npm ci`, `npm audit --omit=dev --audit-level=high` (fails on known high or critical vulnerabilities in production dependencies), `npm run check`, `npm run test:integration` and `npm run test:browser`, with read permissions only. The system tests do not run there but weekly (Mondays 03:23 UTC, or by hand) through [`system.yml`](../.github/workflows/system.yml) and at release time. If a gallery image differs, the capture is attached to the run as the artifact `screenshot-failures`.

All actions are pinned to a commit SHA, with the version as a comment next to it. The harness checks this. For updating, `git ls-remote --tags https://github.com/actions/<name>` returns the SHA of the new version.

[`dependabot.yml`](../.github/dependabot.yml) opens update pull requests once a week for npm packages, GitHub actions, the base images of the Dockerfiles and the images of the compose files, one grouped pull request per kind.

## System tests and acceptance tests

`bash scripts/test-backup-restore.sh` performs this backup and restore with test accounts and groups in its own Compose project. The test also checks foreign keys, the LAN name, Flyway and sign-in after the restart and then removes its test data.

The [file storage acceptance test](../tests/system/files-acceptance.test.ts) runs in the same offline stack: upload an image and a 320 MB archive, interrupt the upload by a restart in the middle of a chunk and resume it, check cancelling and permission withdrawal. It backs up the database and the storage directory with the commands from [backup and restore](operations.md#backup-and-restore), deletes both volumes, restores them and compares the checksums of the downloaded files.

```sh
npm run test:system -- tests/system/files-acceptance.test.ts
```

The [notifications acceptance test](../tests/system/notifications-acceptance.test.ts) also runs in the offline stack with two accounts: direct message and announcement in the bell, toast and sound, a room message only as a counter on the room, read state and a switched-off sound across a new sign-in and on a second device. It does not check what the sounds sound like.

```sh
npm run test:system -- tests/system/notifications-acceptance.test.ts
```

The migration test checks the test migrations and the application migrations with a filled predecessor state in its own Compose project. Further system tests and the first initialization integration tests also set up isolated installations and check repetition, parallel starts, migration errors and persistence after a restart. An internal Docker network and a browser access used only for tests check operation without external requests. When finishing, the tests remove their test volumes. For the tests the images must be available or downloadable. Migration test, backup, Compose start, offline operation, file storage and notifications run with `npm run test:system`.

```sh
bash scripts/test-migrations.sh
```

## Releases

The app shows its version below the user menu. It comes from `package.json`, and a release build overrides it with the version passed to the release script (build argument `LEETNET_VERSION`). `bash scripts/release.sh <major.minor.patch>` builds the images `ghcr.io/wrth1337/leetnet-web`, `leetnet-migrate` ([`Dockerfile.migrate`](../Dockerfile.migrate): Flyway with built-in migrations) and `leetnet-proxy` ([`Dockerfile.proxy`](../Dockerfile.proxy): the TLS proxy, needs internet to install `openssl`) for amd64 and puts the two archives `leetnet-<version>.tar.gz` and `leetnet-<version>-offline-amd64.tar.gz` (with `images.tar`) plus `.sha256` into `dist/`. Their folder `leetnet/` contains the command [`release/leetnet`](../release/leetnet), a `compose.yaml` with fixed image names and the file `VERSION`. `--push` publishes the images, `LEETNET_IMAGE_PREFIX` and `LEETNET_DIST_DIR` serve tests. A git tag `v<version>` starts the workflow [`release.yml`](../.github/workflows/release.yml): `check`, integration, browser and system tests. Only if they pass, a second job publishes the images and attaches the archives to a GitHub release. Only this job has write permissions. The GHCR packages have to be set to public once, `leetnet-proxy` too after its first release.

The command also knows `LEETNET_RELEASE_API` (source of `leetnet update`, default `https://api.github.com/repos/wrth1337/leetnet`) and `LEETNET_LINK_PATH` (place of the link, default `/usr/local/bin/leetnet`), both for tests. [`tests/unit/leetnet-command.test.ts`](../tests/unit/leetnet-command.test.ts) checks it with a simulated Docker, [`tests/system/release-install.test.ts`](../tests/system/release-install.test.ts) plays through installation, sign-in, backup, restore and update from the offline archive on a fresh machine: a privileged container without network with Debian 13 and its own Docker ([`tests/fixtures/install-host/`](../tests/fixtures/install-host/Dockerfile)). The release archives get in as from a USB stick. The image `leetnet-test-install-host` needs internet when first built and is kept afterwards. The test machine must allow privileged containers.
