# Working on Leetnet

Take the assigned step from the work plan and read the matching section of the product plan. The product plan describes the behaviour, the work plan the acceptance. Implement the smallest complete flow through UI, backend and storage that this step needs. From v0.1 on, the existing solution for login and group permissions serves as the reference for later features. Both plans are in `planning/` (`Leetnet-Produktplan.md`, `Leetnet-Arbeitsplan.md`), local and not in the repository.

## Where does a change belong?

| Place | Responsibility | Example |
| --- | --- | --- |
| `src/app/` | Next.js entry points, routing and composing UI and server calls | A page loads the post and passes on the fields the view needs. |
| `src/ui/` | React components, interaction and presentation, split by feature where needed | The chat window shows messages and triggers "Send". |
| `src/server/` | Sessions, use cases, validated input and output, database and other I/O | The chat checks the account, stores a message and distributes it after the commit. |
| `src/domain/` | Business rules that work with ordinary TypeScript values | A function decides from group grants and the requested action whether the account may write. |

Create directories with their first real use case. Keep related behaviour with its feature within the respective area. Extract a function when it contains a nameable decision or shares behaviour that is already needed. The goal is a readable call path from the entry point to the result. Before adding a base class, a repository interface or a global store, check which concrete coupling it removes.

Use English for technical identifiers, file names, routes, comments and program output. The texts in the web interface are German and English.

Documents for people (`README.md`, `docs/`) have no semicolons in sentences. Split into two sentences instead, or join with a comma, "and", "because" or a colon. They remain allowed in code, code blocks and inline code.

### Frontend

- Keep state with the feature that changes it. Derive filters, counters and visibility from the existing data. Encapsulate socket subscriptions and their cleanup in one place. After reopening, a message may appear only once.
- Every UI text is created in German and English: as an entry in the text modules under `src/domain/i18n/texts/` (per area `<area>.de.ts` and `.en.ts`), never hard-coded in JSX or in a component. This covers visible texts, `aria-label`, tooltips, placeholders, window titles, messages and server error texts. The ESLint rule `leetnet/no-untranslated-text` checks `src/ui/` and `src/app/`. The files not yet translated are listed in `eslint-rules/untranslated-files.json`, and every translation step removes its files from it. Structure and key rules: [`docs/i18n.md`](docs/i18n.md).
- Use semantic controls, labelled fields and visible keyboard focus. The user should be able to tell loading state, empty result, missing permission and save error apart. Check the affected flow with the keyboard.
- Every feature with a UI has a visible entry point through navigation, administration or a button in a fitting place. A page that can only be reached by its direct address counts as unfinished. Browser tests reach the feature along this click path.
- Forms, dialogs and navigation use shared components and the local skin. CSS, fonts and images must be available on the first visit without internet access.

### Backend and business logic

- HTTP handlers and Socket.IO events translate input into the same use case when they trigger the same action. Validate foreign data at the entry point and determine the acting account from the session. Check group permissions on the affected resource even if the UI has already hidden a button.
- Keep persistence and transport out of pure rules. Hand the browser only the fields it needs. Mark server modules with credentials or database access as server-only in Next.js.
- Secure uniqueness and writes that belong together in PostgreSQL. Consider repetitions and aborts where they change state. Example: the socket delivery follows the successful commit. If it fails afterwards, the history can still be restored from the database.
- Every new feature that can be switched off registers in the feature list `src/domain/features.ts` (key, dependent parts; name and description are in the `features` text module in both languages) and checks `isFeatureEnabled` from `src/server/features.ts` at its page, HTTP and Socket.IO entry points.

### PostgreSQL schema and migrations

- Design the data model from the use case. For every new relationship, record how many records may be connected, what must be unique and what is kept on deactivation or deletion. Example: a deactivated account stays referenceable as the author of its posts.
- Use stable account and group IDs as foreign keys. A membership is unique by the pair of account and group. PostgreSQL secures such rules with primary and foreign keys, `UNIQUE`, `NOT NULL` or `CHECK`. Derive additional indexes from actual queries, for example for the last 20 messages of a conversation. [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html)
- Give a feature its tables and relationships as soon as it is implemented. Global group permissions have stable action keys. Room and category grants reference their concrete room or category in the respective version. That way PostgreSQL detects orphaned grants. A further feature can start with its own tables and the same account and group IDs.
- Keep schema changes as versioned PostgreSQL SQL in `db/migrations/`, such as `V004__site_settings.sql`. Flyway is the only writer of schema changes. A migration that has already been shipped gets a new follow-up migration for a correction. The initial setup of the application processes the admin password set through Compose. [Flyway schema history](https://documentation.red-gate.com/flyway/flyway-concepts/migrations/flyway-schema-history-table)
- Check schema changes against real PostgreSQL both on an empty database and from a populated predecessor state. If a required field is added, decide which correct value existing records receive, fill them and only then enforce the new condition. The test then checks data and relationships.

## Tests and handover

- Check business rules with concrete results, including a rejection or an edge case. A test for revoking a permission should, for example, distinguish whether a second group still grants it.
- Test group permissions through the real HTTP or socket entry point, concurrency with PostgreSQL and file streams on a temporary file system. Use an isolated test database. Use controllable time for the TS3 polling cycle. Targeted browser tests check the operation of important flows.
- During a change, run the affected test first. For the handover, the commands from [`docs/development.md`](docs/development.md) that fit the state of development and the acceptance of the respective work plan ID apply. The harness checks import boundaries, types and hooks. When reading the diff, also check whether a business decision occurs twice and whether an error case leaves the user or the data in an unclear state.
- Steps with new pages, database queries or live events check the performance budget: new pages and HTTP entry points go into `tests/perf/targets.ts`, and `npm run check:perf` must pass. A budget is only changed with a reason in `docs/performance.md`.
- Only tick off steps that have been proven. In the handover, name ID, check command and result. If the LAN acceptance needs a second computer or a real TS3 server and is still untested, keep exactly that acceptance open. [Check commands](docs/development.md#tests-and-harness)
