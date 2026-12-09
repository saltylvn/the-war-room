# War Room architecture

A hexagonal (ports and adapters) modular monolith in one Next.js app. Outside data comes in through one adapter per system, is checked by a Zod schema, shaped by pure domain functions and drawn by components that do no I/O. `src/architecture.test.ts` enforces the import rules below on every `npm run check`.

## Layers

| Layer | Path | Holds | May import | May not import (enforced) |
|---|---|---|---|---|
| Adapters | `src/adapters/<system>/` | One folder per external system (`linear/`, `github/`): adapters, Zod `schema.ts`, fixtures. `settings-adapter.ts` is the one write | own folder, `domain` (types and schemas, e.g. `src/domain/settings.ts`), `config`, `zod`, `server-only` | `components`, `data`, `app`, `lib`, `react`, `next/*` |
| Config | `src/config/` | Static Factory facts (`repos.ts`, `projects.ts` mirror `~/Builder/ops/projects.tsv`; `linear.ts` holds the OPS team ID) and `env.ts`, the one env read outside adapters | only `config` | every other layer, `react`, `next/*` |
| Domain | `src/domain/` | Pure functions over plain data (agent status, loop, floor, PR health, colours) and the Factory's own formats (`settings.ts`) | `domain`, `config`, `zod` | `adapters`, `data`, `components`, `app`, `lib`, `react`, `next/*` |
| Data | `src/data/` | The loader (`load-dashboard.ts`): calls adapters, turns each into a `Source<T>`; fixture mode | `adapters`, `config`, `domain` | `components`, `app` |
| Components | `src/components/` | React views; `dashboard.tsx` composes the panels; `mission-control/palette.ts` holds every colour class | `domain`, `config`, `lib`, types from `data` | `adapters` |
| App | `app/` | Next.js routes: `page.tsx` loads and renders, icons, manifest | anything (composition root) | nothing |
| Lib | `lib/` | Design tokens, logo, icon, manifest (shared by `app/` and components) | `lib`, `next` | `src/*`, `app` |

Dependencies point inward: adapters may import domain types and schemas (OPS-107 relies on it); the domain never imports adapters. No other folder or loose file may sit under `src/`: the test fails until a new layer is added here and to the test.

Plus, everywhere: `process.env` only in adapters and `src/config`; `fetch(` only in adapters. Tests and `__fixtures__` are not scanned (they may cross layers to build inputs).

## Data flow

```
Linear / GitHub ──fetch──▶ adapter ──Zod schema.safeParse──▶ plain types (Mission, PullRequestSummary…)
   ──▶ loader settle() ──▶ Source<T> = ok | unavailable ──▶ app/page.tsx ──▶ Dashboard ──▶ domain fn ──▶ panel
```

1. **Adapter** (`LinearAdapter`, `GitHubAdapter`): server-only, reads its own token, calls the API with a timeout, parses the body with its schema and maps it to plain types. Errors are typed (`LinearError`, `GitHubError` with a `kind`); tokens are redacted from every message.
2. **Loader** (`src/data/load-dashboard.ts`): one `settle()` per source, so a failing source becomes `{ status: "unavailable", reason }` (the error kind only, never its message) instead of a broken page. Cached 30 s.
3. **Domain**: pure functions (`agentStatus`, `buildLoop`, `groupByProject`, `prHealth`…) take the loaded data and return what a panel needs. Unit-tested without mocks.
4. **Components**: render only. `dashboard.tsx` calls the domain functions and passes results to the panels; an `unavailable` source renders a `Notice`.

## Rules

- **One schema per external document**: every API response has its Zod schema in its adapter's `schema.ts`; a document in the Factory's own format (the settings doc) has its schema in the domain (`src/domain/settings.ts`), shared by read and write. Parsed with `safeParse`; a shape error names the path, never the values.
- **One adapter per external system**: all Linear access goes through `src/adapters/linear/`, all GitHub access through `src/adapters/github/`. A new system gets a new folder.
- **Domain is pure**: no `fetch`, no React, no `next/*`, no env, no clock reads hidden inside (pass `now`).
- **Failures surface as `unavailable`**: never a thrown page, never a silently empty panel.
- **Read-only, with one exception**: the only write the War Room makes is the Factory settings doc (Linear, format in `~/Builder/playbook/patterns/modes.md`), through `src/adapters/linear/settings-adapter.ts` with its own key (`LINEAR_SETTINGS_KEY`) and an audit comment. The Setup panel calls it from the one Server Action, `app/actions.ts` → `src/data/setup.ts`; without the key or `SETUP_PASSPHRASE` the panel is read-only, and the action checks the passphrase before any request. Nothing else writes (`src/one-write.test.ts`).
- **Colours** go through `src/components/mission-control/palette.ts` (`src/components/palette.test.ts`).

## Adding a panel (worked example: run metrics)

1. **Data**: if it comes from a system you already read, extend that adapter and its `schema.ts`; for a new system, add `src/adapters/<system>/` with `schema.ts`, the adapter, `__fixtures__/` and tests (mock `fetch`). Its result type is plain data.
2. **Domain**: `src/domain/run-metrics.ts`, a pure function from the loaded data to what the panel shows, with `run-metrics.test.ts`.
3. **Loader**: add a required field `runs: Source<T>` to `DashboardData` and one `settle("runs", …)` in `createLoader`; add the fixture source in `fixture-sources.ts`.
4. **Component**: `src/components/floor/run-metrics.tsx` takes the domain result (or renders a `Notice` when the source is `unavailable`); wire it in `dashboard.tsx`; test it with `renderToStaticMarkup`.
5. `npm run check`: the architecture test fails if any step reached across a layer.

## Known violations

Each has a ticket and is listed in `KNOWN` in `src/architecture.test.ts`, which allows only a type-only import from that module; the test fails when one is fixed but still listed.

- `src/domain/agents.ts` imports `Mission`, `ActivityItem` types from the Linear adapter: OPS-107
- `src/domain/loop.ts` imports `Mission`, `ActivityItem` types from the Linear adapter: OPS-107
- `src/domain/ops-board.ts` imports `Mission` from the Linear adapter: OPS-107
- `src/domain/pr-health.ts` imports `CiState`, `PullRequestSummary`, `RepoPullRequests` from the GitHub adapter: OPS-107
- `src/components/floor/project-rows.tsx` imports `CiState`, `PullRequestSummary` from the GitHub adapter: OPS-107
- `src/components/mission-control/activity.tsx` imports `ActivityItem` from the Linear adapter: OPS-107

The fix (OPS-107) moves those model types into `src/domain` so the adapters depend on the domain, not the reverse. Deferred because four panel tickets were editing both adapters at the same time.

Not test-enforced:

- `src/adapters/linear/factory-settings.ts` is a second schema for the settings doc (and holds `heldRepos`, domain logic) beside `src/domain/settings.ts`: OPS-124
