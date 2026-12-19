# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–10 + Environmental Simulation (`feat/environment-sim`: walls, doors, furniture, pathfinding, sight, footprints, physical evidence, save v8) and Station Watch + Overhead Immersion UI (`codex/overhead-m10`, `codex/overhead-polish`, `codex/immersion`) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium) | **Save Schema:** **v8** (v1–v7 migrate cleanly) | **Legacy:** Frozen Python reference excluded via `.ignore`/`.claudeignore`.

## Verified Baseline
- `node scripts/check-pr-guardrails.mjs` (doc limits, zero-spend, PR ownership): PASS | `npm run typecheck` (`tsconfig.sim.json` + full): PASS | `npm run build`: PASS
- `npm test` (256/256 unit tests + 13,000 pinned Monte Carlo games, 0 stalls): PASS | `npm run test:e2e` (45/45 Playwright): PASS
- Balance changes must update `PINNED_WINS` in `tests/sim/monte_carlo.test.ts` and this table together:
```text
batch                                  win%  avgT  p50  p90   dead  assim  frozen  tied  heli+/- stall
classic / baseline                    25.7%  26.7   25   44  40.6%  15.4%   18.3%  0.0%      0/0     0
classic / forensics                   26.8%  25.5   24   43  33.9%  23.8%   15.5%  0.0%      0/0     0
classic / fair                        26.4%  28.1   25   50  41.0%  24.9%    7.7%  0.0%      0/0     0
classic / fair+social                 25.9%  28.4   25   51  41.4%  25.1%    7.6%  0.0%      0/0     0
classic / fair+social+rescue          25.6%  29.3   25   53  39.5%  26.0%    8.6%  0.0%     12/3     0
classic / fair+social+cautious        25.8%  28.4   25   52  41.7%  24.7%    7.8%  0.0%      0/0     0
classic / random                       9.8%  22.3   20   41  21.1%   8.6%   12.2% 48.2%      1/1     0
adaptive / baseline                   29.6%  24.9   24   41  36.5%  22.8%   11.1%  0.0%      0/0     0
adaptive / fair+social                26.5%  24.9   19   46  36.8%  32.2%    4.5%  0.0%      0/0     0
adaptive / fair+social+rescue         26.6%  25.3   19   47  36.4%  32.1%    4.5%  0.1%      8/3     0
preset easy / fair+social+rescue      54.5%  29.3   23   63  21.7%  18.8%    4.8%  0.0%     21/2     0
preset normal / fair+social+rescue    25.6%  29.3   25   53  39.5%  26.0%    8.6%  0.0%     12/3     0
preset hard / fair+social+rescue      11.3%  21.2   17   36  43.5%  36.2%    8.9%  0.0%      4/1     0
```

## Current Modules on `main`
- `src/sim/`: 20×20 map w/ walls/20 doorways/furniture (`map.ts`), environment sim (`environment.ts`: doors, shortest-path BFS, line-of-sight, footprints, physical evidence, `ENVIRONMENT.md`), thermal decay & hypothermia outlook, 8 crew, Mulberry32 + `resolve2d6`, blood test, forensics, spoiler-free `PlayerView` + `doors` + `inReach` + `deathReports` (`perception.ts`), social trust/restraint/mutiny, adaptive Things w/ endgame hunt, station fuel/radio/blizzards/rescue, balance harness, save/load v8 (`save.ts`), `engine.ts`, `bot.ts`.
- `index.html`, `src/ui/`: World-focused overhead pixel-art station (`deck.ts`, wide/split `#layout` HUD + `#field-status`, directional walk/idle sprites `stride/north/south/rest.webp`, 8 Crew File portraits `faces.webp`, WebP room/parka atlases ~2.88 MB total, footsteps & adaptive WebAudio `music.ts`, blizzard/power-outage lighting, `#display` CRT toggle) + 1982 CRT terminal (`getPlayerView()`, ranked receipts, `T` timeline, M10 alerts, overhead-aware 16-step tour + live `#guidance`, `Incident ID`, presets + Adaptive override, v8 save/load, mobile layout, 6-page manual).
- `tests/sim/`, `tests/e2e/`, `scripts/`, `notes/`: 256 Vitest tests (19 files) + 45 Playwright E2E tests (`crt.spec.ts`, `station-watch.spec.ts`, `timeline.spec.ts`, `tutorial.spec.ts`, `m10-death-hypothermia.spec.ts`, `overhead.spec.ts`), `check-zero-spend.mjs`, `check-pr-guardrails.mjs` (`.github/workflows/pr-check.yml`), and per-role notes (`claude.md`, `chatgpt.md` w/ locked Style Guide, `integrator.md`).

## Next Up
- **ChatGPT (`index.html`, `src/ui/`):** Read `src/sim/ENVIRONMENT.md` and wire doors (`getDoorActions` / `PlayerView.doors`), walls/thresholds (drop bottom-row south thresholds on Kennel/Hangar/Generator), line-of-sight fog (`visibleTiles`), footprints, physical evidence markers, and `inReach` targeting into `deck.ts` and the HUD strictly from `PlayerView` / `getEnvironmentView`.
