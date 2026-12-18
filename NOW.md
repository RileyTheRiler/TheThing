# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–4 simulation (`feat/m2-forensics-sim`, `feat/m3-player-view`, `feat/m4-social`) and Station Watch UI (`codex/station-watch`) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium).
**Legacy:** Frozen Python prototype kept in repo root as design reference only.

## Verified Baseline
- `npm run typecheck` (`tsconfig.sim.json` headless + full `tsconfig.json`): PASS
- `npm test` (74/74 unit tests + 1,000-game Monte Carlo × 4 modes, 0 crashes, 0 `TURN_LIMIT`): PASS
- `npm run build` (Vite production bundle): PASS
- `npm run test:e2e` (7/7 Playwright Chromium E2E tests): PASS
- **Baseline bot (1,000 runs):** **27.6%** wins (276/1000) | Avg **28.1** turns (5–80) | Losses: `MACREADY_DEAD` 44.5%, `MACREADY_ASSIMILATED` 17.6%, `FROZEN_OUTPOST` 10.3%
- **Forensics bot (1,000 runs):** **25.7%** wins (257/1000) | Avg **29.4** turns (1–110) | `0` `TURN_LIMIT`
- **Fair bot / `PlayerView` only (1,000 runs):** **25.7%** wins (257/1000) | Avg **29.4** turns (1–88) | `0` `TURN_LIMIT`
- **Fair + Social bot (1,000 runs):** **25.0%** wins (250/1000) | Avg **29.6** turns (1–94) | `0` `TURN_LIMIT`

## Current Modules on `main`
- `src/sim/`: 20×20 Outpost 31 map, 10 rooms, 12-node vent lattice, thermal decay, 8 crew, deterministic Mulberry32 + `resolve2d6`, copper-wire blood test (`bloodTest.ts`), forensics (`forensics.ts`: breath vapor, slip tells, `INTERROGATE`, `SELF`/`WITNESS`/`TESTIMONY` contradictions), spoiler-free `PlayerView` (`perception.ts`: redacted log, last-seen, blood verdicts, `evidenceScore`, room-visit fog of war), social dynamics (`social.ts`: trust matrix, `ACCUSE`/`RELEASE`, restraint, mutiny/`MACREADY_RESTRAINED`), versioned save/load (`save.ts`: schema v3 with v1/v2 migration + validation), `engine.ts`, `bot.ts`.
- `index.html`, `src/ui/`: 1982 green/amber CRT terminal (20×20 map, room scans, public case files, replay tapes, incident reports, `Question` / `INTERROGATE` unlocked, 6-page field manual).
- `tests/sim/`, `tests/e2e/crt.spec.ts`: 74 Vitest unit/Monte Carlo tests + Playwright E2E suite wired into GitHub Actions CI.

## Next Up (UI Integration for M3–M4)
- **ChatGPT (`src/ui/`, `index.html` only):** Render from `getPlayerView()` instead of raw `SimState` (remove omniscient positions, raw engine `suspicion%`, and hand-rolled spoiler filter in favor of `view.log`); keep `INTERROGATE` and add `ACCUSE` and `RELEASE` controls; display `evidenceScore`, `restrained` status, and `crewMood`/`mutiny`; wire save/load to `serializeState`/`deserializeState`.
- **Antigravity:** Review and merge ChatGPT's `PlayerView`/social UI PR and expand Playwright E2E coverage for fog-of-war, `ACCUSE`/`RELEASE`, `crewMood`, and v3 save/load.
