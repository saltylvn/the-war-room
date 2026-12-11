# War Room

**Factory · Agentic Build System.** A personal, for-fun build that shows how the [Factory](https://github.com/saltylvn/the-factory) is built and how it runs: who's on what ticket, the backlog, and every PR with its CI, live on one page. Read-only, except the Setup panel's one write (the Factory settings doc).

Next.js (App Router) · TypeScript strict · Tailwind v4 · Vitest · deployed on Vercel (Hobby). Vercel's Standard Protection covers preview URLs, not the production domain, so the one write is gated by `SETUP_PASSPHRASE` in the Server Action itself.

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
- `LINEAR_SETTINGS_KEY` (optional, Vercel Sensitive): Linear key used to write the "Factory settings" doc and comment on the Factory project. Linear keys can't be limited to one doc, so only the code (`src/adapters/linear/settings-adapter.ts`, `src/one-write.test.ts`) keeps it to that write. Unset means the Setup panel is read-only.
- `SETUP_PASSPHRASE` (optional, Vercel Sensitive): the passphrase the Setup panel asks for before saving; checked on the server (timing-safe), never sent to the browser or logged. Unset means the Setup panel is read-only.
