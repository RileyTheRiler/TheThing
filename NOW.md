# The Sick Rose — current Unity work

**Start here** · [Unity project](Unity/Project/) on `RileyTheRiler/TheThing` → `main`
**Target** · Unity 6000.7.0f1 (ea2b73bb28cf), C#, Windows x64 Mono
**Source** · [Assets/Rose](Unity/Project/Assets/Rose/) · [Build guide](Unity/README.md) · [Agent ownership](AGENTS.md)
**Storage policy** · Google Drive is primary for assets, exports, builds and backups; GitHub is authoritative for code and PRs. Prefer cloud environments and GitHub Actions. Never create local repos, folders, builds, caches or temp files without explicit approval (with reason and space estimate), and never delete existing local files without permission.

## Playable today
- The Field Rec Room remains the default. It follows a recording, a privacy decision and a return conversation. Its paused caption log, bookmark and preferences stay separate from the Classic watch.
- Start the [Classic watch](Unity/README.md#classic-watch) with `Rose.exe -roseClassic` (or `-roseClassic -roseBlackout` for the fuel/generator drill). Question or observe crew, press `M` for the map, and `J` to review evidence. Reading costs no turns.
- [Phase 2](Unity/Phase2.md) uses `Rose.Simulation.ClassicSession` through `Rose.Public.ISession`. Station reports (generator restoration, fuel drums, runner reports, crew cold warnings), blood tests, accusations, restraints, radio repair, smashed doors and living-crew / one-night Palmer rules are on `main`. The current Classic save format is `rose-classic/5` (nights: `rose-night/2`). Loading an incompatible save starts a temporary guest watch and preserves the old slot.
- Start new branches from `origin/main` after `git fetch origin --prune`. The old drafts include divergent browser history.

## Next work
1. Integrate open UI and testimony PRs (#349 main menu, #351 watch report, #353 crew evidence, #355 claim turn, #356 witness follow-up) once verified and authorized.
2. Complete the [remaining commands and outcomes](Unity/Phase2.md#remaining-scope). Preserve both random streams, hidden-state isolation and save continuity.
3. Keep the [five-player trial](Unity/Trial.md) separate from automated checks. The trial is pending. Phase 2 can proceed independently. Real-time expansion and Phase 3 are out of scope.

## Verification
- Prefer GitHub Actions (`.github/workflows/ci.yml` and `pr-check.yml`) for `Audit.ps1`, `Test.ps1 -Portable -ExploreRoom`, `Unity/Reference/Run.ps1 -Capture` (fixed on `main` at `877b490`) and guardrails. Ask for approval with a disk-space estimate before running local Unity builds.
- [Windows verification](Unity/Verification.md#windows-verification-on-main) passed on **PR #352 (`7446075`, run `1f7087a6`)**: both clean cycles passed generation/regeneration (195 inputs), 12/12 Edit Mode (`ClassicSession`, `StationReports`), 1/1 Play Mode, Windows x64 Mono build and graphical smoke launch (16 markers including `ROSE_BLACKOUT_OK`, `ROSE_STATION_REPORTS_OK`, `ROSE_JOURNAL_OK`), 101 GUIDs, 11 shared checks, 303,601 route pairs, 79 dialogue paths, 11,388 reloads, and M17 fixture v9 (9,416 rows, 789 strict frames across 32 scenarios).
- Run `56756ce0` (`c3ff2d7`) also passed both clean cycles plus `Rose.exe -roseClassic` play/save/quit/resume (`rose-classic/5`); verified ZIP archived in Google Drive (`The-Sick-Rose-Win64-56756ce0-c3ff2d7.zip`, SHA-256 `202243A265DA11B528A29E4A20FE6F72B54CA7103162E20F7394F9DA462FCA21`). Keep local artifacts and private traces out of Git.

## Other versions
- The [HTML reference](Reference/HTML/) is an isolated Vite project for comparison. Its 355 Vitest checks and 55 Playwright tests describe the browser only. The pre-move snapshot is tagged `html-reference-pre-unity`.
- `Unity/Reference` reads an older pinned Git revision for parity. It does not import the HTML app or its saves into the player. The Python prototype remains frozen.
