# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–9 simulation (`M2`–`M9`, PRs #299, #300, #302 rejected-wire cooling parity) and Station Watch M3–M7 UI (PRs #295, #296, #297, #301 `getAvailableActions` Question parity, #303 investigation timeline) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium) | **Save Schema:** **v6** (v1–v5 migrate cleanly) | **Legacy:** Frozen Python reference excluded via `.ignore`/`.claudeignore`.

## Verified Baseline
- `npm run typecheck` (`tsconfig.sim.json` headless + full `tsconfig.json`): PASS | `npm run build`: PASS
- `npm test` (205/205 unit tests + 13,000 pinned Monte Carlo games, 0 stalls): PASS | `npm run test:e2e` (31/31 Playwright): PASS
- Balance changes must update `PINNED_WINS` in `tests/sim/monte_carlo.test.ts` and this table together:
```text
batch                                  win%  avgT  p50  p90   dead  assim  frozen  tied  heli+/- stall
classic / baseline                    26.5%  27.6   26   46  42.6%  11.7%   19.2%  0.0%      0/0     0
classic / forensics                   22.9%  27.9   26   50  39.6%  22.6%   14.9%  0.0%      0/0     0
classic / fair                        23.4%  28.6   27   48  41.2%  26.1%    9.3%  0.0%      0/0     0
classic / fair+social                 24.1%  29.2   27   50  40.8%  26.0%    9.1%  0.0%      0/0     0
classic / fair+social+rescue          24.0%  30.3   27   54  38.7%  26.4%    9.3%  0.0%    14/16     0
classic / fair+social+cautious        23.7%  29.4   28   50  41.7%  25.4%    9.2%  0.0%      0/0     0
classic / random                       6.2%  19.2   18   33  17.6%   8.0%    8.8% 59.4%      0/0     0
adaptive / baseline                   27.9%  24.1   22   41  35.9%  26.7%    9.5%  0.0%      0/0     0
adaptive / fair+social                25.3%  24.5   21   44  35.8%  33.4%    5.5%  0.0%      0/0     0
adaptive / fair+social+rescue         25.4%  24.9   21   44  35.4%  33.5%    5.6%  0.1%      6/0     0
preset easy / fair+social+rescue      55.5%  28.2   25   56  22.4%  16.9%    4.4%  0.0%     12/8     0
preset normal / fair+social+rescue    24.0%  30.3   27   54  38.7%  26.4%    9.3%  0.0%    14/16     0
preset hard / fair+social+rescue      12.3%  23.1   19   43  41.0%  40.7%    5.9%  0.0%      5/1     0
```

## Current Modules on `main`
- `src/sim/`: 20×20 map, 10 rooms, 12 vents, thermal decay, 8 crew, Mulberry32 + `resolve2d6`, blood test (`bloodTest.ts`), forensics (`forensics.ts`), spoiler-free `PlayerView` + `buildEvidenceReceipt` (`perception.ts`), social trust/restraint/solo restraint/mutiny (`social.ts`), adaptive Things (`adversary.ts`), station fuel/radio/blizzards (`station.ts`), radio rescue/`getAvailableActions`/`getEndgameReport`/`DIFFICULTY_PRESETS` (`gameloop.ts`), headless balance harness (`harness.ts`), save/load v6 (`save.ts`), `engine.ts`, `bot.ts`.
- `index.html`, `src/ui/`: 1982 CRT terminal (`getPlayerView()`, ranked receipts, `T` investigation timeline + crew trace & same-turn context, `INTERROGATE`/`ACCUSE`/`RELEASE`, station `#gauges` + `F`/`U`/`R`/`P`/`K` commands via `getAvailableActions`, `easy`/`normal`/`hard` presets + Adaptive Things override, post-game `getEndgameReport` declassified manifest/score/rescue verdicts, v6 save/load, recovery, mobile layout, 6-page manual).
- `tests/sim/`, `tests/e2e/`: 205 Vitest tests (16 files) + 31 Playwright E2E tests (`crt.spec.ts`, `station-watch.spec.ts`, `timeline.spec.ts`).

## Next Up
- **Next milestone / triage:** Awaiting next scoped simulation (`src/sim/`, `tests/sim/`) or CRT UI (`index.html`, `src/ui/`) task on `main`.
- **Antigravity:** Maintain CI, E2E regressions, and ownership checks for incoming PRs.
