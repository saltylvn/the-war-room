# War Room

**Factory · Agentic Build System.** A personal, for-fun build that shows how the [Factory](https://github.com/saltylvn/factory) is built and how it runs: who's on what ticket, the backlog, and every PR with its CI, live on one page. Read-only.

Next.js (App Router) · TypeScript strict · Tailwind v4 · Vitest · deployed on Vercel (Hobby, protected).

## Run it
```bash
npm ci
cp .env.example .env.local   # read-only tokens; never commit them (chmod 600)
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

## Tokens (read-only, plus one write key)
- `LINEAR_API_KEY`: Linear personal API key, Read access.
- `GITHUB_TOKEN`: fine-grained token on the watched repos with **Pull requests**, **Commit statuses** and **Actions** read-only (Metadata is automatic). Fine-grained tokens can't read check runs, so CI comes from Actions workflow runs. The Payoff panel reads merged PR history over GraphQL with the same token (Pull requests read; up to 24 points a load, cached 15 minutes).
- `LINEAR_SETTINGS_KEY` (optional, Vercel Sensitive): Linear key that can write only the "Factory settings" doc and comment on the Factory project (`src/adapters/linear/settings-adapter.ts`). Unset means the Setup panel is read-only.
