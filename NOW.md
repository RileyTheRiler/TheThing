# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–8 simulation (`M2`–`M8`, including `station.ts`, `gameloop.ts`, `harness.ts`) and Station Watch M3–M5 UI (PRs #295, #296) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium) | **Save Schema:** **v6** (v1–v5 migrate cleanly) | **Legacy:** Frozen Python reference only.

## Verified Baseline
- `npm run typecheck` (`tsconfig.sim.json` headless + full `tsconfig.json`): PASS | `npm run build`: PASS
- `npm test` (124/124 unit tests + 11,000 pinned Monte Carlo games, 0 stalls): PASS | `npm run test:e2e` (21/21 Playwright): PASS
- Balance changes must update `PINNED_WINS` in `tests/sim/monte_carlo.test.ts` and this table together:
```text
batch                                  win%  avgT  p50  p90   dead  assim  frozen  tied  heli+/- stall
classic / baseline                    25.8%  27.1   25   46  39.2%  16.7%   18.3%  0.0%      0/0     0
classic / forensics                   22.4%  27.3   25   49  36.4%  27.1%   14.1%  0.0%      0/0     0
classic / fair                        22.7%  28.0   26   48  38.0%  31.2%    8.1%  0.0%      0/0     0
classic / fair+social                 23.5%  28.2   26   49  37.3%  31.1%    8.1%  0.0%      0/0     0
classic / fair+social+rescue          23.2%  28.5   26   50  36.9%  31.4%    8.1%  0.0%      6/4     0
adaptive / baseline                   27.3%  23.6   21   41  30.5%  34.0%    8.2%  0.0%      0/0     0
adaptive / fair+social                25.1%  23.8   20   43  31.8%  38.1%    5.0%  0.0%      0/0     0
adaptive / fair+social+rescue         24.8%  23.9   20   43  31.7%  38.3%    5.1%  0.1%      1/0     0
preset easy / fair+social+rescue      54.5%  27.4   25   52  20.7%  20.0%    4.2%  0.0%      5/6     0
preset normal / fair+social+rescue    23.2%  28.5   26   50  36.9%  31.4%    8.1%  0.0%      6/4     0
preset hard / fair+social+rescue      10.7%  22.1   18   41  34.9%  49.0%    5.4%  0.0%      2/0     0
```

## Current Modules on `main`
- `src/sim/`: 20×20 Outpost 31 map, 10 rooms, 12 vents, thermal decay, 8 crew, deterministic Mulberry32 + `resolve2d6`, copper-wire blood test (`bloodTest.ts`), forensics (`forensics.ts`), spoiler-free `PlayerView` + `buildEvidenceReceipt` (`perception.ts`), social trust/restraint/mutiny (`social.ts`), opt-in adaptive Things (`adversary.ts`), station fuel/radio/blizzards (`station.ts`), radio rescue/`getAvailableActions`/`getEndgameReport`/`DIFFICULTY_PRESETS` (`gameloop.ts`), headless balance harness (`harness.ts`), save/load v6 (`save.ts`), `engine.ts`, `bot.ts`.
- `index.html`, `src/ui/`: 1982 CRT terminal (`getPlayerView()`, ranked receipts, `INTERROGATE`/`ACCUSE`/`RELEASE`, `crewMood`/`mutiny`, Adaptive Things toggle, v6-compatible save/load, mobile layout, 6-page manual).
- `tests/sim/`, `tests/e2e/`: 124 Vitest tests (10 files) + 21 Playwright E2E tests (`crt.spec.ts`, `station-watch.spec.ts`).

## Next Up
- **ChatGPT / Codex (`src/ui/`, `index.html` only):** Integrate M6–M7 UI (fuel/drums/blizzard/radio status, `FETCH_FUEL`/`REFUEL`/`REPAIR_RADIO`/`CALL_RESCUE`, difficulty presets, `getEndgameReport` post-game reveal & `endDetail` rescue dispatches).
- **Claude (`src/sim/`, `tests/sim/` only):** Milestone 9 balance tuning (`feat/m9-balance-tuning`), updating `PINNED_WINS` deliberately.
- **Antigravity:** Review and merge Codex's M6–M7 UI PR and Claude's M9 tuning branch, expanding E2E for fuel/radio/rescue/presets.
