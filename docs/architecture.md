# War Room architecture

A hexagonal (ports and adapters) modular monolith in one Next.js app. Outside data comes in through one adapter per system, is checked by a Zod schema, shaped by pure domain functions and drawn by components that do no I/O. `src/architecture.test.ts` enforces the import rules below on every `npm run check`.

## Layers

| Layer | Path | Holds | May import | May not import (enforced) |
|---|---|---|---|---|
| Adapters | `src/adapters/<system>/` | One folder per external system (today only `github/`): the read-only client `http.ts`, then `board.ts` (tickets), `factory-log.ts` (dispatch log, kill switch, settings), `github-adapter.ts` (PRs, CI, history), Zod schemas, fixtures | own folder, `domain` (types and schemas, e.g. `src/domain/settings.ts`), `config`, `zod`, `server-only` | `components`, `data`, `app`, `lib`, `react`, `next/*` |
| Config | `src/config/` | Static Factory facts (`repos.ts`, `projects.ts` mirror the Factory's `ops/projects.tsv`; `github.ts` names the queue repo, its log issues, the settings path and the one link prefix) and `env.ts`, the one env read outside adapters | only `config` | every other layer, `react`, `next/*` |
| Domain | `src/domain/` | Pure functions over plain data (agent status, loop, floor, PR health, colours) and the Factory's own formats (`settings.ts`) | `domain`, `config`, `zod` | `adapters`, `data`, `components`, `app`, `lib`, `react`, `next/*` |
| Data | `src/data/` | The loader (`load-dashboard.ts`): calls the adapters through its seams, turns each into a `Source<T>`, keeps the last good board; fixture mode (`fixture-sources.ts`) | `adapters`, `config`, `domain` | `components`, `app` |
| Components | `src/components/` | React views; `dashboard.tsx` composes the panels (`settings/` is the read-only Settings panel); `mission-control/palette.ts` holds every colour class | `domain`, `config`, `lib`, types from `data` | `adapters` |
| App | `app/` | Next.js routes: `page.tsx` loads and renders, icons, manifest | anything (composition root) | nothing |
| Lib | `lib/` | Design tokens, logo, icon, manifest (shared by `app/` and components) | `lib`, `next` | `src/*`, `app` |

Dependencies point inward: adapters may import domain types and schemas; the domain never imports adapters. The plain types adapters return (`Mission`, `ActivityItem`, `CiState`, `PullRequestSummary`, `RepoPullRequests`) live in `src/domain/model.ts`; adapters map their Zod-parsed responses onto them and re-export them for the loader. No other folder or loose file may sit under `src/`: the test fails until a new layer is added here and to the test.

Plus, everywhere: `process.env` only in adapters and `src/config`; `fetch(` only in adapters. Tests and `__fixtures__` are not scanned (they may cross layers to build inputs).

## Data flow

```
GitHub ──GitHubHttp (GET, one GraphQL query)──▶ adapter ──Zod schema.safeParse──▶ plain types (Mission, PullRequestSummary…)
   ──▶ loader settle() ──▶ Source<T> = ok | unavailable ──▶ app/page.tsx ──▶ Dashboard ──▶ domain fn ──▶ panel
```

1. **Adapter** (`getBoard`, `getDispatchLog`, `getKillSwitch`, `getSettings`, `GitHubAdapter`): server-only, goes through `GitHubHttp` (which reads `GITHUB_TOKEN` itself, with a timeout and an ETag cache), parses the body with its schema and maps it to plain types. Errors are typed (`GitHubHttpError` with a `kind` and a `status`, `GitHubError`); tokens are redacted from every message.
2. **Loader** (`src/data/load-dashboard.ts`): one `settle()` per source, so a failing source becomes `{ status: "unavailable", reason }` (the error kind only, never its message) instead of a broken page. Cached 60 s. **Stale fallback:** when the board read fails with a network error, a rate limit or a 5xx, the loader serves the last good board from module memory with `staleSince` (the first failure after it), which the header shows as a banner. A 401, 403, 404 or a shape error is a configuration or code fault and is never hidden behind old data; with no good board yet (or on a cold instance) the page shows the "unavailable" notice. There is no maximum age: the banner says since when.
3. **Domain**: pure functions (`agentStatus`, `buildLoop`, `groupByProject`, `prHealth`…) take the loaded data and return what a panel needs. Unit-tested without mocks.
4. **Components**: render only. `dashboard.tsx` calls the domain functions and passes results to the panels; an `unavailable` source renders a `Notice`.

## Rules

- **One schema per external document**: every API response has its Zod schema in its adapter's `schema.ts`; a document in the Factory's own format (the settings doc) has its schema in the domain (`src/domain/settings.ts`). Parsed with `safeParse`; a shape error names the path, never the values.
- **One adapter per external system**: all GitHub access goes through `src/adapters/github/`, and every new read through its one client, `http.ts`. A new system gets a new folder.
- **Domain is pure**: no `fetch`, no React, no `next/*`, no env, no clock reads hidden inside (pass `now`).
- **Failures surface as `unavailable`**: never a thrown page, never a silently empty panel.
- **Read-only, no exception**: the War Room writes nothing. There is no Server Action, no `PUT`/`PATCH`/`DELETE`, and the only `POST`s are GraphQL query documents (`http.ts`, whose `graphql()` refuses a write operation, and the older merged-history query in `github-adapter.ts`). `src/read-only.test.ts` fails on any other. The Factory settings (format in the Factory's `playbook/patterns/modes.md`) are shown by the Settings panel and changed by a pull request on `ops/factory-settings.md` in the Factory repo.
- **Untrusted text**: ticket titles, comments and reasons are written by others (and by agents). `src/domain/safe-text.ts` (`safeText`) is the one cleaner: it strips control, bidi, zero-width, soft-hyphen and tag characters and cuts by code point. Links are built from the queue repo and a `GH-<n>` number (`ticketUrl`), never from text.
- **Queue rules differ from `queue-github.sh` in one place**: the `priority:*` label rule (none, or exactly one of urgent, high, medium, low; otherwise the ticket is skipped) is applied to **open** tickets only. A closed ticket with a bad priority label still shows in Done: nothing is dispatched from a closed ticket, and dropping finished work would misreport the week. `src/adapters/github/board.test.ts` pins both cases.
- **Colours** go through `src/components/mission-control/palette.ts` (`src/components/palette.test.ts`).

## Adding a panel (worked example: run metrics)

1. **Data**: if it comes from a system you already read, extend that adapter and its `schema.ts`; for a new system, add `src/adapters/<system>/` with `schema.ts`, the adapter, `__fixtures__/` and tests (mock `fetch`). Its result type is plain data.
2. **Domain**: `src/domain/run-metrics.ts`, a pure function from the loaded data to what the panel shows, with `run-metrics.test.ts`.
3. **Loader**: add a required field `runs: Source<T>` to `DashboardData` and one `settle("runs", …)` in `createLoader`; add the fixture source in `fixture-sources.ts` (fixture mode runs the real adapters over a fake `fetch`, so a new read needs its route there).
4. **Component**: `src/components/floor/run-metrics.tsx` takes the domain result (or renders a `Notice` when the source is `unavailable`); wire it in `dashboard.tsx`; test it with `renderToStaticMarkup`.
5. `npm run check`: the architecture test fails if any step reached across a layer.

## Fixture mode

`WAR_ROOM_FIXTURES=1` (never honoured when `VERCEL` is set) makes the loader read from `fixtureSources()`: the real adapters over a fake `fetch` that serves the recorded GitHub responses in `src/adapters/github/__fixtures__/`. No token and no network; the Playwright smoke test (`npm run test:ui`) runs against it. Recorded titles and comments are replaced with sample text.

**Public demo.** `WAR_ROOM_DEMO=1` turns on the same fixtures in a deployment (the separate, public `war-room-demo` Vercel project). It fails closed: if `GITHUB_TOKEN` is also set, `fixturesEnabled` throws and nothing is served, so a demo can never sit beside real credentials. In both modes the header shows "Demo · sample data, not live".

## Known violations

Each has a ticket and is listed in `KNOWN` in `src/architecture.test.ts`, which allows only a type-only import from that module; the test fails when one is fixed but still listed.

None today. (OPS-107 moved the shared model types into `src/domain/model.ts`, which cleared the last six.)
