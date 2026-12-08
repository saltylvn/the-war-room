# War Room

**Factory · Agentic Build System.** War Room is the Commander's personal, for-fun build: one page that shows how the Factory is built, how it runs and everything involved (agents, tickets, PRs, CI). It is for oversight and learning, not a product. Design docs live in Linear (project War Room).
Defaults: `~/Builder/playbook/stack/default-stack.md`. Record only what differs here.
Architecture (layers, data flow, rules, adding a panel): `docs/architecture.md`, enforced by `src/architecture.test.ts`.

## Differences from the defaults
- No database, no auth library, no AI: read-only Linear and GitHub data, server-side tokens only.
- GitHub CI comes from Actions workflow runs (fine-grained tokens can't read check runs). Token permissions: README "Tokens".
- Look: the Factory images (`~/Builder/projects/_sandbox/linkedin/`, e.g. `factory.png`). Atlas greys and hairlines on a dot-grid canvas, plus one colour per agent: Commander green, Overwatch ink, Planner yellow, Recon purple, Breacher blue, Sentinel red, Operators pink; Teams take a lighter tint of their lead (blue-tint under Breacher, red-tint under Sentinel). Stages are neutral. Fonts: Aspekta (text, headings 300/500) and DM Mono (ids, labels), self-hosted in `app/fonts`.
- Tokens live in `lib/tokens.ts` and `app/globals.css`; `lib/tokens.test.ts` checks contrast (WCAG AA) and that the two match. Agent → colour is one function, `agentColor` in `src/domain/stage-color.ts`.
- Fills are never text on light surfaces: text on a fill uses `--on-color`; alert text uses `--red-ink`.

## Checks
`npm run check` is the one check command (lint, typecheck, tests); CI runs it, then `npm run build`, on every PR. `npm run test:ui` is the Playwright smoke test (Chromium headless shell, `e2e/*.spec.ts`), served with fixture data via `WAR_ROOM_FIXTURES=1` (never on in Vercel); CI runs it in the `ui` job.
