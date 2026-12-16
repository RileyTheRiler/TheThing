# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestone 2 CRT UI (`feat/m2-crt-ui`) + Playwright E2E merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium).
**Legacy:** Frozen Python prototype kept in repo root as design reference only.

## Verified Baseline
- `npm run typecheck` (`tsconfig.sim.json` headless + full `tsconfig.json`): PASS
- `npm test` (8/8 unit + 500-game Monte Carlo, zero crashes, zero stalls): PASS
- `npm run build` (Vite production bundle): PASS
- `npm run test:e2e` (6/6 Playwright Chromium E2E tests): PASS
- Human Win Rate: **25.4%** (127/500) | Avg Turns: **29.0** (min 5, max 77)
- Losses: `MACREADY_DEAD` 47.0%, `MACREADY_ASSIMILATED` 16.4%, `FROZEN_OUTPOST` 11.2%

## Current Modules on `main`
- `src/sim/`: 20×20 Outpost 31 map, 10 rooms, 12-node vent lattice, thermal decay, 8 crew, deterministic Mulberry32 + `resolve2d6`, copper-wire blood test, engine, bot.
- `index.html`, `src/ui/`: 1982 green/amber CRT terminal (20×20 grid, telemetry, crew manifest, copper-wire meter, spoiler-free log, 6-page field manual, keyboard shortcuts).
- `tests/e2e/crt.spec.ts`: Playwright E2E suite wired into GitHub Actions CI.

## Next Up (Milestone 2 Completion)
- **Claude (`feat/m2-forensics-sim` — in progress):** Linguistic forensics, biological tells, interrogation actions, save/load JSON schema, and expanded 1,000-run Monte Carlo bounds.
- **ChatGPT (`src/ui/`, `index.html`):** After Claude merges, surface interrogation/forensics and save/load controls in the CRT UI.
- **Antigravity:** Review and verify `feat/m2-forensics-sim`, expand Playwright E2E coverage, and merge to `main`.
