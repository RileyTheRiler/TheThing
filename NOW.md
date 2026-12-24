# The Sick Rose — current Unity work

**Start here** · [Unity project](Unity/Project/) on `RileyTheRiler/TheThing` → `main`
**Target** · Unity 6000.7.0f1 (ea2b73bb28cf), C#, Windows x64 Mono
**Source** · [Assets/Rose](Unity/Project/Assets/Rose/) · [Build guide](Unity/README.md) · [Agent ownership](AGENTS.md)
**Storage policy** · Google Drive is primary for assets, exports, builds and backups; GitHub is authoritative for code and PRs. Prefer cloud environments and GitHub Actions. Never create local repos, folders, builds, caches or temp files without explicit approval (with reason and space estimate), and never delete existing local files without permission.

## Playable today
- The Field Rec Room remains the default. It follows a recording, a privacy decision and a return conversation. Its paused caption log, bookmark and preferences stay separate from the Classic watch.
- Start the [Classic watch](Unity/README.md#classic-watch) with `Rose.exe -roseClassic`. Question a crew member or observe them, then press `J` to review evidence. Arrow keys move between entries and Space resumes play. Reading costs no turns.
- [Phase 2](Unity/Phase2.md) uses `Rose.Simulation.ClassicSession` through `Rose.Public.ISession`. The journal now shows public observations, conflicting accounts, physical clues and the outcome after all final-turn discoveries (PRs #324–#327). The current save format is `rose-classic/3`. Loading an incompatible save starts a temporary guest watch and preserves the old slot.
- Start new branches from `origin/main` after `git fetch origin --prune`. The old drafts include divergent browser history.

## Next work
1. Extend Classic replay coverage for the remaining station reports, including generator restoration, fuel, runner reports and crew cold warnings.
2. Complete the [remaining commands and outcomes](Unity/Phase2.md#remaining-scope). Preserve both random streams, hidden-state isolation and save continuity.
3. Keep the [five-player trial](Unity/Trial.md) separate from automated checks. The trial is pending. Phase 2 can proceed independently. Real-time expansion and Phase 3 are out of scope.

## Verification
- Prefer GitHub Actions (`.github/workflows/ci.yml` and `pr-check.yml`) for `Audit.ps1`, `Test.ps1 -Portable -ExploreRoom`, `Unity/Reference/Run.ps1 -Capture` and guardrails. Ask for approval with a disk-space estimate before running local Unity builds.
- `main` through PR #345 (`72087af` / `c3ff2d7`) passed `Audit.ps1` (78 GUIDs), `Test.ps1 -Portable -ExploreRoom` (10 shared checks, 303,601 route pairs, 79 dialogue paths, 11,388 reloads) and `Unity/Reference/Run.ps1 -Capture` (9,416 M17 rows, 789 strict frames across 32 scenarios, 24 live sessions, 60 MacReady watches, 40 living crew sessions, staged nights, 60 random nights, 4/200 careless and 116/200 careful wins).
- [Windows verification](Unity/Verification.md#windows-verification-on-main) passed on `c3ff2d7` (run `56756ce0`, covering PRs #329–#345, #348, #320): both clean cycles passed generation/regeneration (195 inputs), 11/11 Edit Mode, 1/1 Play Mode, Windows x64 Mono build and graphical smoke launch (`ROSE_JOURNAL_OK`, `ROSE_NIGHT_OK`, exit 0). `Rose.exe -roseClassic` passed play/save/quit/resume (`rose-classic/5`, 0 errors). Verified ZIP archived in Google Drive (`The-Sick-Rose-Win64-56756ce0-c3ff2d7.zip`, SHA-256 `202243A265DA11B528A29E4A20FE6F72B54CA7103162E20F7394F9DA462FCA21`). Keep local artifacts and private traces out of Git.

## Other versions
- The [HTML reference](Reference/HTML/) is an isolated Vite project for comparison. Its 355 Vitest checks and 55 Playwright tests describe the browser only. The pre-move snapshot is tagged `html-reference-pre-unity`.
- `Unity/Reference` reads an older pinned Git revision for parity. It does not import the HTML app or its saves into the player. The Python prototype remains frozen.
