# The Sick Rose — current Unity work

**Start here** · [Unity project](Unity/Project/) on `RileyTheRiler/TheThing` → `main`
**Target** · Unity 6000.7.0f1 (ea2b73bb28cf), C#, Windows x64 Mono
**Source** · [Assets/Rose](Unity/Project/Assets/Rose/) · [Build guide](Unity/README.md) · [Agent ownership](AGENTS.md)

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
- From the repository root use PowerShell 7. Run `./Unity/Tools/Audit.ps1` and `./Unity/Tools/Test.ps1 -Portable -ExploreRoom` for the cross-platform checks.
- The baseline passes 10 shared checks including `ClassicSession`, 303,601 route pairs, 79 dialogue paths and 11,388 reloads. M17 fixture v5 covers 4,637 rows, 303 strict frames across 17 scenarios, and 24 live sessions over 557 turns.
- On Windows, run `./Unity/Reference/Run.ps1 -Capture` for M17 comparisons and `./Unity/Tools/Verify.ps1` for two clean player cycles. Verify generation, 11 Edit Mode tests, 1 Play Mode test, build and smoke launch in each.
- [Windows verification](Unity/Verification.md#windows-verification-on-main) passed on `fc3d375` in PR #327, run `c40eb050`. Both clean cycles passed generation and regeneration, 11/11 Edit Mode tests, 1/1 Play Mode test, Windows x64 Mono build and graphical smoke launch with `ROSE_JOURNAL_OK`. Keep artifacts and private traces local.

## Other versions
- The [HTML reference](Reference/HTML/) is an isolated Vite project for comparison. Its 355 Vitest checks and 55 Playwright tests describe the browser only. The pre-move snapshot is tagged `html-reference-pre-unity`.
- `Unity/Reference` reads an older pinned Git revision for parity. It does not import the HTML app or its saves into the player. The Python prototype remains frozen.
