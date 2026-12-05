# War Room

Private, one-page mission control for the Factory's Special Ops agents. Design: the OPORD in Linear (project War Room).
Defaults: `~/Builder/playbook/stack/default-stack.md`. Record only what differs here.

## Differences from the defaults
- No database, no auth library, no AI: read-only Linear and GitHub data, server-side tokens only.
- Palette: the Atlas look plus military green, military tan and an orange accent. Tokens live in `lib/tokens.ts` and `app/globals.css`; `lib/tokens.test.ts` checks contrast (WCAG AA) and that the two match.
- Tan and orange are never small text on light surfaces; use `--orange-ink` for orange text.

## Checks
`npm run check` (lint, typecheck, tests) and `npm run build`. CI runs all four on every PR.
