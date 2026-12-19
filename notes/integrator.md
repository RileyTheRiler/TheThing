# Integrator Notes — Antigravity (Review, E2E, CI & Merges)

Durable lessons and verification guardrails for *The Sick Rose*. Only Antigravity edits this file.

## Owned Paths
- `NOW.md` (< 50 lines), `AGENTS.md` (< 40 lines), `.github/workflows/`, `scripts/`, `tests/e2e/`, `notes/integrator.md`.

## Local Pre-Merge Verification Checklist
1. `node scripts/check-pr-guardrails.mjs --branch <branch> --base main` (ownership boundaries, line limits, zero-spend, no stray temp dirs)
2. `npm run typecheck` (both `tsconfig.sim.json` headless and full `tsconfig.json`)
3. `npm test` (Vitest unit + pinned Monte Carlo suite)
4. `npm run build`
5. `npm run test:e2e` (Playwright Chromium E2E across CRT, Station Watch, Timeline, Tutorial, M10 alerts, Overhead canvas)

## Visual & Layout Verification Notes
- Playwright (`tests/e2e/overhead.spec.ts` and `tests/e2e/crt.spec.ts`) serves as our automated visual/layout check for map rendering, WebP atlas loading, tablet flex layout, and 44px mobile touch targets.
- When reviewing UI branches (`codex/*`, `ui/*`), confirm `src/ui/deck.ts` still derives room/vent geometry from `src/sim/map.ts` and adds no rules or RNG.
- When reviewing sim branches (`claude/*`, `sim/*`), check for stray `tests/sim/_tmp/` directories, verify save migration coverage, and sync `NOW.md` baseline numbers with `tests/sim/monte_carlo.test.ts`.
- Windows PowerShell 5.1 shell note: never use `&&` / `||`; chain with `;` and check `$LASTEXITCODE`.
