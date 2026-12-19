<h1><img src="app/icon.svg" width="40" height="40" alt="" align="top"> War Room</h1>

**The Factory is the real build: a private system I designed where AI agents build software under my direction. War Room is its mission control, and this repo is the public window into it.**

[![CI](https://github.com/saltylvn/the-war-room/actions/workflows/ci.yml/badge.svg)](https://github.com/saltylvn/the-war-room/actions/workflows/ci.yml)

**[Open the live demo](https://war-room-demo-salty17.vercel.app)**: no sign-in, nothing to install. It runs on sample data and says so on the page.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/pipeline-dark.png">
  <img alt="The Factory pipeline across all projects: Plan, Approve, Build, Review, Merge, Done left to right, with the agents, tickets and deciding script at each stage" src="docs/screenshots/pipeline-light.png">
</picture>

<sub>Sample data from the built-in fixture mode.</sub>

**Reviewing this as part of a hiring process?** Start with the [live demo](https://war-room-demo-salty17.vercel.app), then see [Review it in five minutes](#review-it-in-five-minutes) for where to look in the code.

## At a glance

| For business leaders | For engineers |
|---|---|
| **Problem:** AI agents can write code, but handing them the delivery process risks losing control of quality, security and cost. | **What it is:** a read-only Next.js 16 dashboard over the Factory's GitHub work queue, PRs and CI. Hexagonal layers, Zod at every boundary, no database. |
| **Approach:** agents do the middle of the work (plan, build, review); a person approves what enters the pipeline and what ships. War Room is the one page that shows what they are doing and where a human decision is needed. | **Guarantees, enforced by tests:** layer boundaries (`src/architecture.test.ts`) and zero writes to the outside world (`src/read-only.test.ts`). Failures render as visible states, never a blank panel. |
| **Outcome so far:** in its first 12 days this repo merged 54 pull requests, 35 of them built from Factory tickets by its agents. Every one passed CI and was merged by me. | **Quality:** 773 tests in 45 files, strict TypeScript, a Playwright smoke test in CI, Actions pinned to commit SHAs, one read-only token. |
| **Measured, not claimed:** the Payoff panel compares PR open-to-merge time before and after the Factory, and states its sample sizes. | **Try it:** the [live demo](https://war-room-demo-salty17.vercel.app), Codespaces, or `WAR_ROOM_FIXTURES=1 npm run dev` with no token. |

## What this repo is

**The Factory is the real build.** It is my private project: a system where a team of AI agents plans, builds and reviews software while I decide what gets built and what ships. Its code stays private. **This repo exists to give insight into it.**

**War Room is the Factory's mission control.** It is where I oversee the Factory as it builds: who is working on which ticket, what is waiting for my decision, every pull request with its CI, and whether the whole system is actually making me faster. It shows me where to step in. The controls themselves (approving tickets, merging, the kill switch, settings) stay in the Factory and on GitHub, so War Room is read-only by design.

The rest of this page explains why the Factory exists, how it works and what it is built to do. [How War Room is built](#how-war-room-is-built) shows how I approach architecture, boundaries, failure and trust in a small, strict, well-tested app.

## Why the Factory exists

Writing software involves a lot of repeatable work between an idea and a merged change: planning, building, reviewing, chasing CI. AI agents can do much of that work. The hard part is doing it **without giving up control, security or cost discipline**.

The Factory is my answer to one question: *how far can agents take the middle of the delivery process while a human still decides what gets built and what ships?* It is built around five goals:

| Goal | What it looks like in the Factory |
|---|---|
| **Speed** | A planner turns an idea into a design doc and tickets. A builder agent implements one approved ticket test-first and opens the PR, with parallel sub-teams for subtasks and review checks. A dispatcher checks the queue every 20 minutes, so work moves while I am doing something else. |
| **Agility** | Small tickets, one PR each. A review loop sends findings back to the builder (up to 3 rounds). Each repo runs in a mode I set (for example *guarded*, where I approve every merge), and a project can be put on hold. Settings live in a file changed by pull request, so a change of policy is reviewed like code. |
| **Transparency** | The work queue is GitHub Issues: a ticket's state is a label, so nothing hides in a side system. Agent runs, decisions and evals are written to append-only logs. This app puts all of it on one page, and when data is stale or unreadable it says so instead of showing a calm, wrong screen. |
| **Security** | Humans approve tickets and merges; agents never merge their own work. Each role has narrow permissions: the builder acts through its own GitHub App with short-lived, single-repo tokens, and the reviewer never edits what it reviews. One kill switch pauses every agent. Text written by others (and by agents) is treated as untrusted input. |
| **Efficiency** | Daily and per-run caps on agent work, plus the kill switch. Models are matched to the job: the strongest for planning and review, a faster one for building, the cheapest for status reports and research. Hosting and services stay on free tiers, so it adds no spend beyond my existing tools. The **Payoff** panel measures whether it is paying off (PR open-to-merge time, before and after the Factory) and states its own sample sizes. |

### What an engineer or a team can take from it

The value is in the patterns, and none of them depend on my stack:

- **Put humans at the gates, not in the middle.** Agents do the work; a person decides what enters the pipeline and what ships.
- **Separate duties.** Whoever builds does not review, and whoever reviews does not edit. The same principle you would use for people.
- **Bound the autonomy.** Caps, a bounded review loop and a kill switch turn "an agent might run away" into a risk with a limit.
- **Make the agents legible.** If you cannot see who is doing what, you cannot trust the output. Observability is part of the system, not an afterthought.
- **Measure the claim.** "Agents make us faster" is a hypothesis. The Payoff panel tests it with before-and-after data and shows the sample size.
- **Treat model output and ticket text as untrusted.** Both can carry instructions meant for the agent, so they get cleaned and never drive links or actions.

## The loop

```mermaid
flowchart LR
    P["Plan<br/>Planner · Recon"] --> A["Approve<br/>Commander"]
    A --> B["Build<br/>Breacher + Teams"]
    B --> R["Review<br/>Sentinel + Teams"]
    R -- "findings, up to 3 rounds" --> B
    R --> M["Merge<br/>Commander"]
    M --> D["Done<br/>Overwatch"]
    D -. "next idea" .-> P
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/agents-dark.png">
  <img alt="The Factory's agents: Commander, Overwatch, Planner, Recon, Breacher, Teams, Sentinel and Operators, each with its role and its limit" src="docs/screenshots/agents-light.png">
</picture>

Every agent card ends with its limit ("Never touches main", "Never edits what it reviews", "Never installs anything"). Those limits are the design: each role is allowed to do one job.

### Watch one project being built

Add `?project=<name>` to the URL (for example `?project=frisco`), or pick a project in the focus bar at the top of the page. The page then opens with that project's **live pipeline**: the six stages left to right as a funnel, every agent that works each stage (Teams included), the tickets sitting in each stage with the agent holding them, your two gates outlined, the review loop back to Build, Overwatch across the whole run, and a "happening now" list of what moved most recently. The build loop and the floor count only that project. Any project row can be minimised with its header. The Factory's own row comes last, because the products it builds come first. The parameter only ever selects a registry project, and an unknown one shows every project with a notice.

## How War Room is built

War Room is a hexagonal (ports and adapters) modular monolith in one Next.js app. Outside data enters through one adapter per system, is validated by a schema, shaped by pure functions and drawn by components that do no I/O.

```mermaid
flowchart LR
    G["GitHub API"] --> H["GitHubHttp<br/>read-only, ETag cache"]
    H --> S["Zod schema<br/>safeParse"]
    S --> T["Plain types"]
    T --> L["Loader<br/>Source: ok or unavailable"]
    L --> D["Domain<br/>pure functions"]
    D --> C["Components<br/>render only"]
```

The rules are **enforced by tests, not by good intentions**: `src/architecture.test.ts` fails the build if a layer imports something it should not, and `src/read-only.test.ts` fails on any write to the outside world.

### Decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| **Read-only, no exception.** No Server Action, no `PUT`, `PATCH` or `DELETE`, one read-only token. | A dashboard that can act becomes an attack surface and a source of surprise. Nothing on this page can change anything. | No buttons. Changes go through a pull request in the Factory repo. |
| **Hexagonal layers, enforced by a test.** | Systems rot when rules live only in a document. The test keeps the boundaries true as the app grows. | A new layer or folder needs a deliberate change to the test. |
| **Validate every external document with Zod.** A shape error names the path, never the values. | The outside world changes without telling you. Fail at the edge, with a useful message, and leak nothing. | A schema per response to write and keep current. |
| **Failures are visible states.** Each source settles to `ok` or `unavailable`. | A broken source should produce a clear notice, never a crashed page or a silently empty panel. | Every panel needs an unavailable state. |
| **Stale-while-error, but only for transient faults.** On a network error, rate limit or 5xx it serves the last good board with a "stale since…" banner. A 401, 403, 404 or a shape error is never hidden behind old data. | Keep working through a blip, but never mask a real configuration or code fault. | Server memory holds the last good board; a cold start has none and shows the notice. |
| **Untrusted text by default.** One cleaner strips control, bidi, zero-width and tag characters. Links are built from the repo and a ticket number, never from text. | Ticket titles are written by others and by agents, so they can carry hidden or hostile content. | Some exotic characters never render. |
| **One adapter per external system, behind loader seams.** | The work queue has already moved once, from another tracker to GitHub Issues. It took five small PRs: the read-only client and new adapters landed first behind the existing seams, then one PR switched over and removed the old adapter. | A thin layer of indirection. |
| **Fixture mode and a fail-closed demo.** The real adapters run over a fake `fetch` that serves recorded responses. Locally it is `WAR_ROOM_FIXTURES=1`, never honoured in Vercel. The public demo uses `WAR_ROOM_DEMO=1`, which refuses to start if a GitHub token is configured, and the page always says it is sample data. | Anyone can see or run the app with no token and no network, the browser smoke test in CI uses the same path, and a demo can never sit beside real credentials. | Fixtures must be kept in sync with real responses. |
| **No database, a 60 s loader cache and ETag caching.** | GitHub is the source of truth. Nothing to migrate, back up or secure, and it fits a free tier. | The page can be up to a minute behind. |

### Not doing

A focused tool, not a platform. It deliberately has no writes, no database, no user accounts, no AI inside the app, no multi-user features, and no autonomous behaviour of its own. It observes; it does not act.

## Review it in five minutes

No account, token or setup is needed to see it. Sample data runs through the real adapters (with a recorded stand-in for GitHub), so what you see is the real code path.

**Option 1: the live demo.** [war-room-demo-salty17.vercel.app](https://war-room-demo-salty17.vercel.app) opens in any browser, no sign-in. It is a separate deployment that has no GitHub token at all; the app refuses to start in demo mode if one is ever added.

**Option 2: run the code in your browser.** [![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/saltylvn/the-war-room) Needs a free GitHub account. The container installs, builds and serves the app on sample data, then opens it in a preview tab (first start takes a few minutes).

**Option 3: on your machine** (Node 24 or newer):

```bash
git clone https://github.com/saltylvn/the-war-room.git
cd the-war-room
npm ci
WAR_ROOM_FIXTURES=1 npm run dev
```

Then open `http://localhost:3000` in your browser. Titles and numbers are sample data.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/projects-dark.png">
  <img alt="The Projects panel: tickets for one project move left to right through Plan, Approve, Build, Review, Merge and Done. A green outline marks a ticket that needs the Commander, with the reason beside it" src="docs/screenshots/projects-light.png">
</picture>

Each project is a row and tickets move left to right. A green outline means the ticket is waiting for me, with the hold reason beside it.

### Where to look

| If you want to see… | Open |
|---|---|
| The rules that keep the layers apart (try adding an import from `adapters` into `domain` and run the check) | `src/architecture.test.ts` |
| The proof that nothing can write | `src/read-only.test.ts` |
| The one read-only client: timeouts, ETag cache, typed errors, token redaction | `src/adapters/github/http.ts` |
| Validation at the boundary | `src/adapters/github/` (`schema.ts` files) |
| Failure handling and the stale fallback | `src/data/load-dashboard.ts` |
| Untrusted-text handling | `src/domain/safe-text.ts` |
| Pure domain logic with tests beside it | `src/domain/` |
| The full design | [`docs/architecture.md`](docs/architecture.md) |

```bash
npm run check   # lint, strict typecheck, tests: the same command CI runs
```

To point it at a real GitHub queue instead, copy `.env.example` to `.env.local`, set `GITHUB_TOKEN` (read-only, see [Tokens](#tokens-one-read-only)) and run `npm run dev`.

## Quality bar

`npm run check` (lint, strict TypeScript, tests) is the single check command. CI runs it, then the production build and a Playwright browser smoke test against fixture data. GitHub Actions are pinned to full commit SHAs, and Dependabot opens weekly grouped dependency updates (`.github/dependabot.yml`).

```bash
npm run check   # lint, typecheck, tests
npm run build
npx playwright install chromium --only-shell   # once
npm run test:ui # browser smoke test: builds, serves fixture data, needs no tokens
```

## Where the data comes from

Everything comes from GitHub, through one read-only client (`src/adapters/github/http.ts`):

- **The work queue is GitHub Issues on `saltylvn/the-factory`** (a private repo). A ticket is an issue, shown as `GH-<n>`. Its state is a `state:*` label (`backlog`, `todo`, `in-progress`, `in-review`, `needs-commander`), its project a `project:<name>` label, its priority an optional `priority:urgent|high|medium|low` label. An open issue that breaks these rules (no state, two states, no project, a bad or second priority) is left off and counted in a short note under Projects, as the Factory's own `queue-github.sh` skips it.
- **Three log issues are not tickets:** #188 the dispatch log (run metrics, builds today), #189 the decision log (the kill switch's last report), #190 the eval log.
- **Factory settings** are `ops/factory-settings.md` in the same repo, read from the default branch. The Settings panel only shows them; they change by a pull request in the Factory repo.
- **Guardrails** come from four Factory config files on the default branch: `ops/dispatch.env` (merge gate, identity mode), `ops/factory.json` (caps, each stage's model and time limit), `ops/sprint.env` (sprint caps and their end date) and `ops/risky-paths.txt` (the risky-change list). The Guardrails panel and the policy tile under each pipeline stage show what those files say today and link to them; if any file can't be read or parsed, the rails it sets read "unknown", never a guess.
- **PRs, CI and merged history** come from the watched repos (`src/config/repos.ts`).
- **If GitHub can't be reached** (network error, rate limit or a 5xx) the page keeps the last good board in server memory and says "Stale: GitHub unreachable since ...". With no good board yet, or after a restart, it shows the "unavailable" notice.

## Tokens (one, read-only)

`GITHUB_TOKEN` is the only secret. It is read on the server only (`src/adapters/github/http.ts`), never in a client component, never logged. Use a fine-grained token, read-only:

- on `saltylvn/the-factory`: **Issues** (the queue and the log issues) and **Contents** (the settings file);
- on the watched repos (the Factory repo included): **Pull requests**, **Commit statuses** and **Actions** (Metadata is automatic). Fine-grained tokens can't read check runs, so CI comes from Actions workflow runs. The Payoff panel reads merged PR history over GraphQL with the same token (Pull requests read; up to 24 points a load, cached 15 minutes).

A 401 or 403 shows as a configuration error that names the missing permission (never the token). In Vercel, set it as a Sensitive variable.

## The previous tracker

Until phase 7 the queue lived in a different tracker, read by its own adapter. Its last adapter is kept in git history at the tag `linear-adapter-last` (`git show linear-adapter-last:src/adapters/linear/linear-adapter.ts`). It could come back as **one adapter behind the loader seams** (`src/data/load-dashboard.ts` takes `tickets`, `buildsToday`, `killSwitch`, `settings` and `runs` as functions) plus its own contract test against recorded responses; nothing else in the app would change. Nothing in `app`, `lib`, `src` or `e2e` names it now (`src/architecture.test.ts`).

## Stack

Next.js 16 (App Router) · React 19 · TypeScript 6 strict · Tailwind v4 · Zod · Vitest · Playwright · deployed on Vercel (Hobby). Full layer rules, the data flow and a worked example of adding a panel are in [`docs/architecture.md`](docs/architecture.md).

---

Built by Tyler Clark ([@saltylvn](https://github.com/saltylvn)). A personal project: it shows how I design and build with agents, and is not a product. [MIT licensed](LICENSE).
