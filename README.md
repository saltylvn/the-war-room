# War Room

Private mission control for the [Factory](https://github.com/saltylvn/factory)'s Special Ops agents: who's on what mission, the ops board, and every PR with its CI, live on one page.

Next.js (App Router) · TypeScript strict · Tailwind v4 · Vitest · deployed on Vercel (Hobby, protected).

## Run it
```bash
npm ci
cp .env.example .env.local   # read-only tokens; never commit them (chmod 600)
npm run dev
```

## Checks
```bash
npm run check   # lint, typecheck, tests
npm run build
```

## Tokens (read-only)
- `LINEAR_API_KEY`: Linear personal API key, Read access.
- `GITHUB_TOKEN`: fine-grained token on the watched repos with **Pull requests**, **Commit statuses** and **Actions** read-only (Metadata is automatic). Fine-grained tokens can't read check runs, so CI comes from Actions workflow runs.
