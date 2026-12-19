# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–10 simulation (`M2`–`M10`, PRs #299, #300, #302, M10) and Station Watch M3–M7 UI (PRs #295–#297, #301, #303 timeline, #304 Vercel Vite, #305 guided tutorial, #306 first-watch live guidance & Incident IDs) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium) | **Save Schema:** **v7** (v1–v6 migrate cleanly) | **Legacy:** Frozen Python reference excluded via `.ignore`/`.claudeignore`.

## Verified Baseline
- `npm run typecheck` (`tsconfig.sim.json` headless + full `tsconfig.json`): PASS | `npm run build`: PASS
- `npm test` (225/225 unit tests + 13,000 pinned Monte Carlo games, 0 stalls): PASS | `npm run test:e2e` (37/37 Playwright): PASS
- Balance changes must update `PINNED_WINS` in `tests/sim/monte_carlo.test.ts` and this table together:
```text
batch                                  win%  avgT  p50  p90   dead  assim  frozen  tied  heli+/- stall
classic / baseline                    26.6%  27.6   26   46  42.5%  11.7%   19.2%  0.0%      0/0     0
classic / forensics                   23.1%  28.0   26   50  38.8%  23.1%   15.0%  0.0%      0/0     0
classic / fair                        23.4%  28.6   27   48  41.2%  25.9%    9.5%  0.0%      0/0     0
classic / fair+social                 24.0%  29.2   27   50  40.6%  26.0%    9.4%  0.0%      0/0     0
classic / fair+social+rescue          24.0%  30.4   27   54  38.3%  26.4%    9.7%  0.0%    15/16     0
classic / fair+social+cautious        23.6%  29.4   28   50  41.5%  25.4%    9.5%  0.0%      0/0     0
classic / random                       6.2%  19.2   18   33  17.6%   8.0%    8.8% 59.4%      0/0     0
adaptive / baseline                   27.9%  24.1   22   41  35.8%  26.9%    9.4%  0.0%      0/0     0
adaptive / fair+social                25.3%  24.5   21   44  35.6%  33.5%    5.6%  0.0%      0/0     0
adaptive / fair+social+rescue         25.4%  25.0   21   44  35.2%  33.6%    5.7%  0.1%      6/0     0
preset easy / fair+social+rescue      55.5%  28.2   25   55  22.3%  17.0%    4.4%  0.0%     12/8     0
preset normal / fair+social+rescue    24.0%  30.4   27   54  38.3%  26.4%    9.7%  0.0%    15/16     0
preset hard / fair+social+rescue      12.3%  23.2   19   43  41.1%  40.6%    5.9%  0.0%      5/1     0
```

## Current Modules on `main`
- `src/sim/`: 20×20 map, 10 rooms, 12 vents, thermal decay & hypothermia warnings/outlook, 8 crew, Mulberry32 + `resolve2d6`, blood test (`bloodTest.ts`), forensics (`forensics.ts`), spoiler-free `PlayerView` + `buildEvidenceReceipt` + public `deathReports` (`perception.ts`), social trust/restraint/solo restraint/mutiny (`social.ts`), adaptive Things (`adversary.ts`), station fuel/radio/blizzards (`station.ts`), radio rescue/`getAvailableActions`/`getEndgameReport`/`DIFFICULTY_PRESETS` (`gameloop.ts`), headless balance harness (`harness.ts`), save/load v7 (`save.ts`), `engine.ts`, `bot.ts`.
- `index.html`, `src/ui/`: 1982 CRT terminal (`getPlayerView()`, ranked receipts, `T` timeline + crew trace & same-turn context, 16-step guided tour + live `#guidance` (`guided`/`hints`/`off`, gradual reading reveal, post-test Hints only), `Incident ID` under collapsible `#incident-options`, `INTERROGATE`/`ACCUSE`/`RELEASE`, `#gauges` + `F`/`U`/`R`/`P`/`K` via `getAvailableActions`, presets + Adaptive override, `getEndgameReport`, v7 save/load, recovery, mobile layout, 6-page manual).
- `tests/sim/`, `tests/e2e/`: 225 Vitest tests (18 files) + 37 Playwright E2E tests (`crt.spec.ts`, `station-watch.spec.ts`, `timeline.spec.ts`, `tutorial.spec.ts`).

## Next Up
- **Codex (`src/ui/` only):** Render M10 `view.deathReports` (discoverer/method/location, witness list, cause only when witnessed) and `view.hypothermia` (strike countdown, lethal-for-MacReady alert, per-crew `THERMAL` warnings).
- **Playtesting:** Playtest the first watch end-to-end (live guidance, gradual readings reveal, post-test Hints only, Incident IDs, mobile layout).
