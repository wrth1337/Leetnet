@AGENTS.md

## Working with Claude Code

The rules above apply unchanged. AGENTS.md remains the only source. This section only adds how you work in this repository with Claude Code.

- The work plan and the product plan are local in `planning/`. The folder is listed in `.gitignore` and is not part of the repository.
- A task is an open ID from `planning/Leetnet-Arbeitsplan.md`. `/schritt <ID>` starts it with the fixed procedure from `.claude/skills/schritt/SKILL.md`. Do not work on further IDs unasked.
- Steps with a UI read `docs/design-checklist.md` before the implementation. A new pattern is created in the same step as a component in `src/ui/components/`, a gallery entry, a rule in the checklist and, where possible, a check in `scripts/check-styles.mjs` with a negative test in `tests/harness.test.mjs`.
- [docs/design-system.md](docs/design-system.md) is the binding basis for every new UI: tokens, components from `src/ui/components/` and the rules under "Patterns". Deviations are not decided in code but clarified with the user and then recorded in the document.
- Every new feature that can be switched off registers in the feature list `src/domain/features.ts` (key, dependent parts; name and description are in the `features` text module in both languages) and checks `isFeatureEnabled` from `src/server/features.ts` at its page, HTTP and Socket.IO entry points. This applies even if the task does not mention it.
- UI texts always in German and English (text modules under `src/domain/i18n/texts/`). The rule `leetnet/no-untranslated-text` reports hard-coded texts. Whoever translates the texts of a file removes it from `eslint-rules/untranslated-files.json` (a harness test requires this).
- Technical identifiers, file names, comments and program output stay English (see above).
- Before larger steps (schema, permissions, sessions), plan briefly in plan mode and read the reference for login and group permissions: `src/app/login/route.ts`, `src/app/auth-http.ts`, `src/server/accounts/sessions.ts`, `src/domain/permissions.ts`, `src/app/route-http.ts` (frame of all route handlers: origin, session, error responses), `src/app/admin/api/party-name/route.ts` and `tests/integration/admin-dashboard.test.ts`.

### Targeted testing

During a change, only the affected test file runs, with short output:

```sh
node --import tsx --test --test-reporter=dot tests/unit/permissions.test.ts
npm run test:integration -- tests/integration/login.test.ts
npm run test:browser -- tests/browser/skins.test.ts
```

Integration and browser tests need the test runner (shared database and app build, see `docs/development.md`) and Docker Compose. Browser tests also need Chromium (`npx playwright install chromium`). In Claude Code, the `npm run test:*` scripts use the short output through `LEETNET_TEST_REPORTER=dot` (set in `.claude/settings.json`). Errors still appear in full.

What runs at the end of a step follows from the changed files: the table in step 5 of `.claude/skills/schritt/SKILL.md` is authoritative, also for work without `/schritt`. `npm run check:perf` needs Docker Compose and Chromium and takes about three minutes per measurement. After a failure, only the failed files run again. The whole suite runs again only if the fix changes shared code.

The test runner accepts files and patterns, such as `npm run test:browser -- tests/browser/chat*.test.ts`. View or area and test files (patterns relative to `tests/browser/` and `tests/integration/`, extension `.test.ts`):

| Area | Browser tests | Integration tests |
| --- | --- | --- |
| Chat and rooms | `chat*`, `language-chat`, `admin-rooms` | `chat-*`, `admin-rooms`, `room-names`, `*unread`, `read-state` |
| Files | `files*`, `admin-files`, `language-files` | `files-*` |
| Tournaments and schedule | `tournament*`, `schedule`, `language-tournaments` | `tournament*`, `*schedule` |
| Announcements | `announcement*`, `admin-announcements`, `content-entries`, `language*content` | `*announcement*`, `content-lists` |
| Pages and editor | `page-*`, `editor-*`, `content-entries` | `page*`, `content-lists`, `legacy-post-addresses` |
| Administration and groups | `admin-*`, `language-admin*`, `group-colors`, `party-name`, `features`, `permissions` | `admin-*`, `group-*`, `party-name`, `features`, `feature-gates`, `permissions-overview` |
| Participants, account and seat | `participant*`, `account-page`, `profile`, `seat` | `participant*`, `account-settings`, `profile`, `seat` |
| Home page and navigation | `home-page`, `navigation`, `app-sidebar`, `status-pages` | `home-*` |
| Notifications | `notification*`, `toasts` | `notifications` |

If no area fits, `grep -l "<address>" tests/browser/*.ts tests/integration/*.ts` finds the files.

### Saving quota

- One session per work plan ID. After the handover, do not continue with the next ID in the same session.
- Read only the files the step touches. `package-lock.json`, `tsconfig.tsbuildinfo`, `node_modules/` and `.next/` are blocked.
- Full test suites only at the end of the step, not after every change.
- Never read large documents (work plan, product plan, `docs/design-system.md`, the documents under `docs/`) in full: find the heading or ID with grep, then read only that range with offset and limit. For design, `docs/design-checklist.md` is usually enough.
- Give broad searches across many files to the Explore subagent. Only the result comes into your own context.
- Diffs first with `git diff --stat`, then per file. Logs only with `--tail` (such as `docker compose logs --tail=100 web`). No large unfiltered output into the context.
- `planning/arbeitsplan-archiv.md`, old review folders and test reports are blocked. They are not needed for the work.
- The agent `architektur-review` runs only for steps marked "Plan mit Opus" or Opus.
- The agent `ui-review` (Sonnet) runs once per step with a UI, after `npm run ui:screenshots -- <view>...` has captured the affected views (syntax in `tests/ui-review/capture.ts`). It looks only at a selection of the images (default skin at 1280 and 390 px, CS 1.6 at 1280 px, MMO and RTS only for skin changes).

### Limits

- Do not touch `README.md`. Technical changes go into the matching document under `docs/` (overview in the `README.md`): commands and tests in `development.md`, configuration and operation in `operations.md`, data model and protocols in `architecture.md`, UI behaviour in `features.md`, languages in `i18n.md`, what concerns organisers in `installation.md`. From step 0.8-16a on, this applies again: change the README only if there is important new information for users or organisers.

- No `git commit` and no `git push` without an explicit request.
- A shipped migration in `db/migrations/` is never changed, only corrected by a follow-up migration.
- Do not read `.env` files. They contain passwords.
- Claude cannot perform LAN acceptances with a second computer or a real TS3 server itself. Keep them open and describe what the user has to check.
