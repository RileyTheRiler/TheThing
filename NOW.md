# NOW — The Sick Rose (U.S. Outpost 31)

**Status:** Milestones 2–11 complete + M12 organic per-pair room check-ins (`claude/m12-social-and-timeout`, save v10), Monte Carlo batch timeouts (`feat/monte-carlo-stability`), M12 Living Station UI (`codex/m12-living-station-ui`), PR #313 headless transfer contracts (`topology.ts`, `contracts.ts`), Ambient Life CRT UI (`visuals/ambient-life-crt`: `ambient.ts`), PR #314 observer boundary & save recovery (`observer.ts`, `saveSlot.ts`), PR #315 Outpost 31 narrative, overhead lighting/weather & procedural receiver audio (`codex/narrative-gameplay-polish`: `narrative.ts`, `lightRooms`, `weather`, `createReceiver`), and PR #317 local/station `<= -15°C` frost & plain/no-crt rim (`codex/ambient-overhead-and-audio`) merged on `main`.
**Stack:** Vite + TypeScript + Vitest + Playwright (Chromium) | **Save Schema:** **v10** (v1–v9 migrate cleanly) | **Legacy:** Frozen Python reference excluded via `.ignore`/`.claudeignore`.

## Verified Baseline
- `node scripts/check-pr-guardrails.mjs` (doc limits, zero-spend, PR ownership): PASS | `npm run typecheck` (`tsconfig.sim.json` + full): PASS | `npm run build`: PASS
- `npm test` (355/355 unit tests across 28 files + 13,000 pinned Monte Carlo games, 0 stalls): PASS | `npm run test:e2e` (55/55 Playwright): PASS
- Balance changes must update `PINNED_WINS` in `tests/sim/monte_carlo.test.ts` and this table together:
```text
batch                                  win%  avgT  p50  p90   dead  assim  frozen  tied  heli+/- stall
classic / baseline                    26.1%  26.6   25   44  39.9%  15.6%   18.4%  0.0%      0/0     0
classic / forensics                   27.2%  25.6   25   43  33.5%  23.3%   16.0%  0.0%      0/0     0
classic / fair                        27.3%  28.1   25   50  40.1%  24.7%    7.9%  0.0%      0/0     0
classic / fair+social                 26.0%  28.4   25   51  40.8%  25.3%    7.9%  0.0%      0/0     0
classic / fair+social+rescue          25.7%  29.5   25   53  38.7%  26.1%    9.3%  0.1%     16/1     0
classic / fair+social+cautious        25.8%  28.4   25   51  41.8%  24.3%    8.1%  0.0%      0/0     0
classic / random                       9.7%  22.2   20   41  20.7%   8.7%   12.2% 48.6%      1/1     0
adaptive / baseline                   29.6%  24.8   24   41  36.4%  22.9%   11.1%  0.0%      0/0     0
adaptive / fair+social                26.6%  24.9   19   46  36.4%  32.8%    4.2%  0.0%      0/0     0
adaptive / fair+social+rescue         26.6%  25.3   19   47  36.2%  32.7%    4.2%  0.1%     13/2     0
preset easy / fair+social+rescue      54.7%  29.6   23   63  21.8%  18.4%    4.7%  0.0%     28/4     0
preset normal / fair+social+rescue    25.7%  29.5   25   53  38.7%  26.1%    9.3%  0.1%     16/1     0
preset hard / fair+social+rescue      11.4%  21.6   17   37  44.9%  34.9%    8.6%  0.0%      4/2     0
```

## Current Modules on `main`
- `src/sim/`: 20×20 map w/ walls/20 doorways/furniture (`map.ts`), derived topology graph (`topology.ts`: rooms/passages/doors/ducts, sound reach), private ground-truth transfer contracts (`contracts.ts`: ticks, 7 event types, expiring triggers, actor order, directed trust), player-safe observer frame (`observer.ts`: `observe()` w/ evidence provenance), two-generation save recovery (`saveSlot.ts`: SHA-256 generations, not wired to UI yet), environment sim (`environment.ts`: doors, shortest-path BFS, line-of-sight, footprints, physical evidence, discovery-order `publicEvidenceId`, `ENVIRONMENT.md`), thermal decay & hypothermia outlook, 8 crew, Mulberry32 + `resolve2d6`, blood test, forensics (`forensics.ts`: alibis, contradictions incl. `PHYSICAL`, public `PhysicalClues`), spoiler-free `PlayerView` + `doors` + `evidence` + `tracks` + `inReach` + `deathReports` + `PHYSICAL`/`TRACKS` receipts (`perception.ts`), social trust/restraint/mutiny + M12 per-pair room check-ins (`social.ts`), adaptive Things w/ endgame hunt, station fuel/radio/blizzards/rescue, balance harness, strict save/load v10 (`save.ts`), `engine.ts`, `bot.ts` (evidence detours, opt-in `trails`, 1-HP door-lock tactics).
- `index.html`, `src/ui/`: World-focused overhead pixel-art station (`deck.ts`, `station.ts`, `traces.ts`, `field.ts`, `activity.ts`, `channels.ts`, `ambient.ts`, `narrative.ts`, wide/split `#layout` HUD + `#field-status` + `.receiver` `#crew-trust` mood/mutiny strip, witnessed world-space tags w/ no replay on load, walls/furniture/doors `#door-actions` + CRT `.sill`, LOS fog, footprints w/ `mine` ring & `.track.mine`, `◆`/`◇` evidence markers, `#traces`/`#field-report` dialog, `inReach` targeting, directional walk/idle sprites, 8 portraits, WebP atlases, footsteps & adaptive WebAudio `music.ts` w/ `createReceiver`, tungsten/cyan `lightRooms` + corner frost/blizzard `weather`, `#display` CRT toggle) + 1982 CRT terminal (`getPlayerView()`, green/amber scanlines & vignette, ~500ms cursor blink, live power-outage glitch gating, `#station-trend`/`#local-trend` & `#ambient-telemetry` equip/acoustic strip, `#station-menu` `#crt-effects`/`#reduced-motion`/`#plain`/`#sound` toggles, `ALL`/`SOCIAL`/`PHYSICAL`/`SYSTEM` filters across event log/timeline/crew file, cross-linked check-in participants, ranked receipts incl. `PHYSICAL`/`TRACKS`/`PHYSICAL CONTRADICTION`, `T` timeline, M10 alerts, 16-step tour + `#guidance`, `Incident ID`, presets + Adaptive override, v10 save/load, mobile layout, 6-page manual).
- `tests/sim/`, `tests/e2e/`, `scripts/`, `notes/`: 355 Vitest tests (28 files) + 55 Playwright E2E tests (`crt.spec.ts`, `station-watch.spec.ts`, `timeline.spec.ts`, `tutorial.spec.ts`, `m10-death-hypothermia.spec.ts`, `overhead.spec.ts`, `environment-ui.spec.ts`, `m12-living-station.spec.ts`, `ambient-life-crt.spec.ts`), `check-zero-spend.mjs`, `check-pr-guardrails.mjs` (`.github/workflows/pr-check.yml`), and per-role notes (`claude.md`, `chatgpt.md` w/ locked Style Guide, `integrator.md`).

## Next Up
- **M12 next slice (Claude + ChatGPT coordinated):** Scripted group summon ("Rec Room / Blood Test Gathering") — adds a new `Action['type']` so Claude (`src/sim/`) and ChatGPT (`src/ui/main.ts` exhaustive `Action['type']` record) must coordinate; also add a per-test timeout to `tests/sim/rescue.test.ts:420` (can touch 5s under parallel load).
