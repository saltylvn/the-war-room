# War Room

**Factory · Agentic Build System.** A personal, for-fun build that shows how the [Factory](https://github.com/saltylvn/the-factory) is built and how it runs: who's on what ticket, the backlog, and every PR with its CI, live on one page. Strictly read-only: it reads GitHub and writes nothing anywhere.

Next.js (App Router) · TypeScript strict · Tailwind v4 · Vitest · deployed on Vercel (Hobby). There is no database, no auth library and no Server Action: nothing on the page can change anything.

## Run it
```bash
npm ci
cp .env.example .env.local   # the one read-only token; never commit it (chmod 600)
npm run dev
```

## Checks
`npm run check` is the one check command (lint, typecheck, tests), the same one CI and Breacher run. CI also runs the build.
```bash
npm run check   # lint, typecheck, tests
npm run build
npx playwright install chromium --only-shell   # once
npm run test:ui # browser smoke test: builds, serves fixture data (WAR_ROOM_FIXTURES=1), no tokens
```

## Where the data comes from
Everything comes from GitHub, through one read-only client (`src/adapters/github/http.ts`):
- **The work queue is GitHub Issues on `saltylvn/the-factory`.** A ticket is an issue, shown as `GH-<n>`. Its state is a `state:*` label (`backlog`, `todo`, `in-progress`, `in-review`, `needs-commander`), its project a `project:<name>` label, its priority an optional `priority:urgent|high|medium|low` label. An open issue that breaks these rules (no state, two states, no project, a bad or second priority) is left off and counted in a short note under Projects, as the Factory's own `queue-github.sh` skips it.
- **Three log issues are not tickets:** #188 the dispatch log (run metrics, builds today), #189 the decision log (the kill switch's last report), #190 the eval log.
- **Factory settings** are `ops/factory-settings.md` in the same repo, read from the default branch. The Settings panel only shows them; they change by a pull request in the Factory repo.
- **PRs, CI and merged history** come from the watched repos (`src/config/repos.ts`).
- **If GitHub can't be reached** (network error, rate limit or a 5xx) the page keeps the last good board in server memory and says "Stale: GitHub unreachable since ...". With no good board yet, or after a restart, it shows the "unavailable" notice.

## Tokens (one, read-only)
`GITHUB_TOKEN` is the only secret. It is read on the server only (`src/adapters/github/http.ts`), never in a client component, never logged. Use a fine-grained token, read-only:
- on `saltylvn/the-factory`: **Issues** (the queue and the log issues) and **Contents** (the settings file);
- on the watched repos (the Factory repo included): **Pull requests**, **Commit statuses** and **Actions** (Metadata is automatic). Fine-grained tokens can't read check runs, so CI comes from Actions workflow runs. The Payoff panel reads merged PR history over GraphQL with the same token (Pull requests read; up to 24 points a load, cached 15 minutes).

A 401 or 403 shows as a configuration error that names the missing permission (never the token). In Vercel, set it as a Sensitive variable.

## The previous tracker
Until phase 7 the queue lived in a different tracker, read by `src/adapters/<that tracker>/`. Its last adapter is kept in git history at the tag `linear-adapter-last` (`git show linear-adapter-last:src/adapters/linear/linear-adapter.ts`). It could come back as **one adapter behind the loader seams** (`src/data/load-dashboard.ts` takes `tickets`, `buildsToday`, `killSwitch`, `settings` and `runs` as functions) plus its own contract test against recorded responses; nothing else in the app would change. Nothing in `app`, `lib`, `src` or `e2e` names it now (`src/architecture.test.ts`).
