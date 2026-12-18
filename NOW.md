# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–5 simulation (`feat/m2-forensics-sim`, `feat/m3-player-view`, `feat/m4-social`, `feat/sim-evidence-receipt`, `feat/m5-adaptive-adversary`) and Station Watch UI (`codex/station-watch`) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium).
**Legacy:** Frozen Python prototype kept in repo root as design reference only.

## Verified Baseline
- `npm run typecheck` (`tsconfig.sim.json` headless + full `tsconfig.json`): PASS
- `npm test` (91/91 unit tests + 1,000-game Monte Carlo × 6 modes, 0 crashes, 0 `TURN_LIMIT`): PASS
- `npm run build` (Vite production bundle): PASS
- `npm run test:e2e` (7/7 Playwright Chromium E2E tests): PASS
- **Classic / Baseline bot (1,000 runs):** **27.6%** wins (276/1000) | Avg **28.1** turns (5–80) | Losses: `MACREADY_DEAD` 44.5%, `MACREADY_ASSIMILATED` 17.6%, `FROZEN_OUTPOST` 10.3%
- **Classic / Forensics bot (1,000 runs):** **25.7%** wins (257/1000) | Avg **29.4** turns (1–110) | `0` `TURN_LIMIT`
- **Classic / Fair bot (`PlayerView` only, 1,000 runs):** **25.0%** wins (250/1000) | Avg **29.3** turns (1–91) | `0` `TURN_LIMIT`
- **Classic / Fair + Social bot (1,000 runs):** **23.9%** wins (239/1000) | Avg **29.6** turns (1–94) | `0` `TURN_LIMIT`
- **Adaptive Things / Baseline bot (1,000 runs):** **28.0%** wins (280/1000) | Avg **23.9** turns (5–78) | `0` `TURN_LIMIT`
- **Adaptive Things / Fair + Social bot (1,000 runs):** **26.9%** wins (269/1000) | Avg **24.2** turns (6–81) | `MACREADY_ASSIMILATED` 39.5% > `MACREADY_DEAD` 29.7%, `0` `TURN_LIMIT`

## Current Modules on `main`
- `src/sim/`: 20×20 Outpost 31 map, 10 rooms, 12-node vent lattice, thermal decay, 8 crew, deterministic Mulberry32 + `resolve2d6`, copper-wire blood test (`bloodTest.ts`), forensics (`forensics.ts`: breath vapor, slip tells, `INTERROGATE`, `SELF`/`WITNESS`/`TESTIMONY` contradictions), spoiler-free `PlayerView` (`perception.ts`: redacted log, last-seen, blood verdicts, `evidenceScore`, `contradictions[]`, `vaporClears[]`, `buildEvidenceReceipt`, room-visit fog of war), social dynamics (`social.ts`: trust matrix, `ACCUSE`/`RELEASE`, restraint, mutiny/`MACREADY_RESTRAINED`), adaptive adversary (`adversary.ts`: opt-in `SimConfig.adversary = 'adaptive'`, hive memory, wire/cold avoidance, pack convergence + ambush, disciplined lies), versioned save/load (`save.ts`: schema v4 with v1–v3 migration to classic), `engine.ts`, `bot.ts`.
- `index.html`, `src/ui/`: 1982 green/amber CRT terminal (20×20 map, room scans, public case files, replay tapes, incident reports, `Question` / `INTERROGATE` unlocked, 6-page field manual).
- `tests/sim/`, `tests/e2e/crt.spec.ts`: 91 Vitest unit/Monte Carlo tests + 7 Playwright E2E tests wired into GitHub Actions CI.

## Next Up (UI Integration for M3–M5)
- **ChatGPT / Codex (`src/ui/`, `index.html` only):** Render from `getPlayerView()` instead of raw `SimState` (remove omniscient positions, raw engine `suspicion%`, and hand-rolled spoiler filter in favor of `view.log`); use `buildEvidenceReceipt(dossier)` for the evidence receipt UI; keep `INTERROGATE` and add `ACCUSE` and `RELEASE` controls; display `evidenceScore`, `restrained` status, and `crewMood`/`mutiny`; wire save/load to `serializeState`/`deserializeState` (v4); optionally add an "Adaptive Things" difficulty toggle passing `{ adversary: 'adaptive' }` to `createGame`.
- **Antigravity:** Review and merge Codex's `PlayerView`/social UI PR and expand Playwright E2E coverage for fog-of-war, `ACCUSE`/`RELEASE`, `crewMood`, evidence receipts, adaptive toggle, and v4 save/load.
