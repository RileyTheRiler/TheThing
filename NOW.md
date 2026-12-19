# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–10 + Environmental Simulation (`feat/environment-sim`, save v8) + Environmental Forensics (`feat/env-forensics`: physical clues, `PHYSICAL` contradictions, fair-bot evidence leads & door-lock tactics, save v9) and Station Watch + Overhead Immersion UI (`codex/overhead-m10`, `codex/overhead-polish`, `codex/immersion`) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium) | **Save Schema:** **v9** (v1–v8 migrate cleanly) | **Legacy:** Frozen Python reference excluded via `.ignore`/`.claudeignore`.

## Verified Baseline
- `node scripts/check-pr-guardrails.mjs` (doc limits, zero-spend, PR ownership): PASS | `npm run typecheck` (`tsconfig.sim.json` + full): PASS | `npm run build`: PASS
- `npm test` (275/275 unit tests + 13,000 pinned Monte Carlo games, 0 stalls): PASS | `npm run test:e2e` (45/45 Playwright): PASS
- Balance changes must update `PINNED_WINS` in `tests/sim/monte_carlo.test.ts` and this table together:
```text
batch                                  win%  avgT  p50  p90   dead  assim  frozen  tied  heli+/- stall
classic / baseline                    26.1%  26.6   25   44  39.9%  15.6%   18.4%  0.0%      0/0     0
classic / forensics                   27.2%  25.6   25   43  33.5%  23.3%   16.0%  0.0%      0/0     0
classic / fair                        27.3%  28.1   25   50  40.1%  24.7%    7.9%  0.0%      0/0     0
classic / fair+social                 26.2%  28.5   25   51  40.8%  25.1%    7.9%  0.0%      0/0     0
classic / fair+social+rescue          25.6%  29.5   25   53  38.7%  26.1%    9.3%  0.1%     15/2     0
classic / fair+social+cautious        26.0%  28.4   25   51  41.5%  24.4%    8.1%  0.0%      0/0     0
classic / random                       9.7%  22.4   20   41  20.9%   8.7%   12.4% 48.2%      1/1     0
adaptive / baseline                   29.6%  24.8   24   41  36.4%  22.9%   11.1%  0.0%      0/0     0
adaptive / fair+social                26.6%  24.9   19   46  36.4%  32.8%    4.2%  0.0%      0/0     0
adaptive / fair+social+rescue         26.6%  25.3   19   47  36.1%  32.7%    4.2%  0.1%     13/3     0
preset easy / fair+social+rescue      54.6%  29.5   23   62  21.7%  18.5%    4.8%  0.0%     25/4     0
preset normal / fair+social+rescue    25.6%  29.5   25   53  38.7%  26.1%    9.3%  0.1%     15/2     0
preset hard / fair+social+rescue      11.5%  21.6   17   37  44.9%  34.8%    8.6%  0.0%      5/2     0
```

## Current Modules on `main`
- `src/sim/`: 20×20 map w/ walls/20 doorways/furniture (`map.ts`), environment sim (`environment.ts`: doors, shortest-path BFS, line-of-sight, footprints, physical evidence, `ENVIRONMENT.md`), thermal decay & hypothermia outlook, 8 crew, Mulberry32 + `resolve2d6`, blood test, forensics (`forensics.ts`: alibis, contradictions incl. `PHYSICAL`, public `PhysicalClues`), spoiler-free `PlayerView` + `doors` + `evidence` + `tracks` + `inReach` + `deathReports` + `PHYSICAL`/`TRACKS` receipts (`perception.ts`), social trust/restraint/mutiny, adaptive Things w/ endgame hunt, station fuel/radio/blizzards/rescue, balance harness, save/load v9 (`save.ts`), `engine.ts`, `bot.ts` (evidence detours, opt-in `trails`, 1-HP door-lock tactics).
- `index.html`, `src/ui/`: World-focused overhead pixel-art station (`deck.ts`, wide/split `#layout` HUD + `#field-status`, directional walk/idle sprites `stride/north/south/rest.webp`, 8 Crew File portraits `faces.webp`, WebP room/parka atlases ~2.88 MB total, footsteps & adaptive WebAudio `music.ts`, blizzard/power-outage lighting, `#display` CRT toggle) + 1982 CRT terminal (`getPlayerView()`, ranked receipts, `T` timeline, M10 alerts, overhead-aware 16-step tour + live `#guidance`, `Incident ID`, presets + Adaptive override, v9 save/load, mobile layout, 6-page manual).
- `tests/sim/`, `tests/e2e/`, `scripts/`, `notes/`: 275 Vitest tests (20 files) + 45 Playwright E2E tests (`crt.spec.ts`, `station-watch.spec.ts`, `timeline.spec.ts`, `tutorial.spec.ts`, `m10-death-hypothermia.spec.ts`, `overhead.spec.ts`), `check-zero-spend.mjs`, `check-pr-guardrails.mjs` (`.github/workflows/pr-check.yml`), and per-role notes (`claude.md`, `chatgpt.md` w/ locked Style Guide, `integrator.md`).

## Next Up
- **ChatGPT (`index.html`, `src/ui/`):** Read `src/sim/ENVIRONMENT.md` and wire doors (`getDoorActions` / `PlayerView.doors`), walls/thresholds (drop bottom-row south thresholds on Kennel/Hangar/Generator), line-of-sight fog (`visibleTiles`), footprints (`tracks` w/ `mine`), physical evidence markers (`evidence`), `physicalClues` / `PHYSICAL` & `TRACKS` receipts, and `inReach` targeting into `deck.ts` and the HUD strictly from `PlayerView` / `getEnvironmentView`.
