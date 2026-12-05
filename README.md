# War Room

Private mission control for the [Factory](https://github.com/saltylvn/factory)'s Special Ops agents: who's on what mission, the ops board, and every PR with its CI, live on one page.

Next.js (App Router) · TypeScript strict · Tailwind v4 · Vitest · deployed on Vercel (Hobby, protected).

## Run it
```bash
npm ci
cp .env.example .env.local   # read-only tokens; never commit them
npm run dev
```

## Checks
```bash
npm run check   # lint, typecheck, tests
npm run build
```
