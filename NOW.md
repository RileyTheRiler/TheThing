# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestone 1 (Headless Core + Monte Carlo Harness) merged on `main`.
**Stack:** Vite + TypeScript + Vitest (+ Playwright ready for Milestone 2).
**Legacy:** Frozen Python prototype kept in repo root as design reference only.

## Verified Baseline (500 Seeded Bot Games, 375 ms)
- `npm run typecheck` (`tsconfig.sim.json` headless + full `tsconfig.json`): PASS
- `npm test` (8/8 tests, zero crashes, zero `TURN_LIMIT` stalls): PASS
- Human Win Rate: **25.4%** (127/500) | Avg Turns: **29.0** (min 5, max 77)
- Losses: `MACREADY_DEAD` 47.0%, `MACREADY_ASSIMILATED` 16.4%, `FROZEN_OUTPOST` 11.2%

## Headless Core (`src/sim/`)
- `map.ts`: 20×20 Outpost 31 grid, 10 rooms, 12-node vent lattice, thermal decay.
- `crew.ts`: 8 crew (MacReady, Childs, Blair, Garry, Copper, Palmer, Norris, Fuchs).
- `rng.ts`: Deterministic Mulberry32 `SeededRng` + `resolve2d6`.
- `bloodTest.ts`, `engine.ts`, `bot.ts`: Copper-wire test, assimilation, sabotage/repair, combat, bot.

## Next Up (Milestone 2 — Parallel Handoff)
- **ChatGPT (`src/ui/`, `index.html`):** 1982 monochrome CRT terminal rendering `src/sim/` (20×20 ASCII map, thermal/status panel, blood-test controls, event log).
- **Claude (`src/sim/`, `tests/sim/`):** Linguistic forensics, biological tells, interrogation actions, save/load JSON schema, and expanded 1,000-run Monte Carlo bounds.
- **Antigravity:** Review PRs on feature branches, add Playwright E2E (`tests/e2e/`), and merge to `main`.
