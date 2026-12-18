# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–5 simulation (`feat/m2-forensics-sim`, `feat/m3-player-view`, `feat/m4-social`, `feat/sim-evidence-receipt`, `feat/m5-adaptive-adversary`) and M3–M4 Station Watch UI (`codex/station-watch`, PR #295) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium).
**Save Schema:** **v4** (`serializeState`/`deserializeState`; v1–v3 saves migrate cleanly to `'classic'`).
**Legacy:** Frozen Python prototype kept in repo root as design reference only.

## Verified Baseline
- `npm run typecheck` (`tsconfig.sim.json` headless + full `tsconfig.json`): PASS
- `npm test` (91/91 unit tests + 1,000-game Monte Carlo × 6 modes, 0 crashes, 0 `TURN_LIMIT`): PASS
- `npm run build` (Vite production bundle): PASS
- `npm run test:e2e` (19/19 Playwright Chromium E2E tests: 7 `crt.spec.ts` + 12 `station-watch.spec.ts`): PASS
- **Classic / Baseline bot (1,000 runs):** **27.6%** wins (276/1000) | Avg **28.1** turns (5–80) | Losses: `MACREADY_DEAD` 44.5%, `MACREADY_ASSIMILATED` 17.6%, `FROZEN_OUTPOST` 10.3%
- **Classic / Forensics bot (1,000 runs):** **25.7%** wins (257/1000) | Avg **29.4** turns (1–110) | `0` `TURN_LIMIT`
- **Classic / Fair bot (`PlayerView` only, 1,000 runs):** **25.0%** wins (250/1000) | Avg **29.3** turns (1–91) | `0` `TURN_LIMIT`
- **Classic / Fair + Social bot (1,000 runs):** **23.9%** wins (239/1000) | Avg **29.6** turns (1–94) | `0` `TURN_LIMIT`
- **Adaptive Things / Baseline bot (1,000 runs):** **28.0%** wins (280/1000) | Avg **23.9** turns (5–78) | `0` `TURN_LIMIT`
- **Adaptive Things / Fair + Social bot (1,000 runs):** **26.9%** wins (269/1000) | Avg **24.2** turns (6–81) | `MACREADY_ASSIMILATED` 39.5% > `MACREADY_DEAD` 29.7%, `0` `TURN_LIMIT`

## Current Modules on `main`
- `src/sim/`: 20×20 Outpost 31 map, 10 rooms, 12-node vent lattice, thermal decay, 8 crew, deterministic Mulberry32 + `resolve2d6`, copper-wire blood test (`bloodTest.ts`), forensics (`forensics.ts`: breath vapor, slip tells, `INTERROGATE`, `SELF`/`WITNESS`/`TESTIMONY` contradictions), spoiler-free `PlayerView` (`perception.ts`: redacted log, last-seen, blood verdicts, `evidenceScore`, `contradictions[]`, `vaporClears[]`, `buildEvidenceReceipt`, room-visit fog of war), social dynamics (`social.ts`: trust matrix, `ACCUSE`/`RELEASE`, restraint, mutiny/`MACREADY_RESTRAINED`), adaptive adversary (`adversary.ts`: opt-in `SimConfig.adversary = 'adaptive'`, hive memory, wire/cold avoidance, pack convergence + ambush, disciplined lies), versioned save/load (`save.ts`: schema v4 with v1–v3 migration to classic), `engine.ts`, `bot.ts`.
- `index.html`, `src/ui/`: 1982 green/amber CRT terminal rendered strictly from `getPlayerView()` (`view.log`, `evidenceScore`, `lastSeen`/`roomVisits` fog of war, `INTERROGATE`/`ACCUSE`/`RELEASE`, restrained status, `crewMood`/`mutiny` + `MACREADY_RESTRAINED` incident report, prioritized receipts, `serializeState`/`deserializeState` save/load, restart recovery, mobile touch targets, select keyboard isolation, 6-page field manual).
- `tests/sim/`, `tests/e2e/`: 91 Vitest unit/Monte Carlo tests + 19 Playwright E2E tests (`crt.spec.ts`, `station-watch.spec.ts`) wired into GitHub Actions CI.

## Remaining Issues & Next Up
- **ChatGPT / Codex (`src/ui/`, `index.html` only):** Migrate `#file` dossier evidence rendering to `buildEvidenceReceipt(dossier)` (using `contradictions[]` and `vaporClears[]` and removing `concerns()` string-parsing for contradictions); update the cosmetic `Local tape · v3` heading label in `index.html` to reflect schema v4 (preserving existing localStorage migration); optionally add an "Adaptive Things" difficulty toggle passing `{ adversary: 'adaptive' }` to `createGame`.
- **Antigravity:** Review Codex's M5 UI follow-up PR and Claude's upcoming M6/M7 simulation branches, expanding Playwright coverage for the Adaptive Things toggle and `buildEvidenceReceipt` UI.
