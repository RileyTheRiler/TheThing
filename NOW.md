# The Sick Rose — current Unity work

**Start here** · [Unity project](Unity/Project/) on `RileyTheRiler/TheThing` → `main`
**Target** · Unity 6000.7.0f1 (ea2b73bb28cf), C#, Windows x64 Mono
**Source** · [Assets/Rose](Unity/Project/Assets/Rose/) · [Build guide](Unity/README.md) · [Agent ownership](AGENTS.md)

## Playable today
- The Field Rec Room rehearsal follows a recording, a privacy decision and a return conversation, with a paused caption journal (`J` / Pause → Journal) and `ObservationLog.ReplaceFrom` public evidence reader (PR #321 `56d6f32`, PR #322 `0a9385b`: preserves older selection on refresh, hides raw event IDs; smoke-only example frame until live wiring). The Windows player uses its own local bookmark and preferences.
- The player still runs the one-room rehearsal. [Phase 2](Unity/Phase2.md) adds a separate headless C# simulation with sampled Classic replay coverage, Classic observations matched to pinned M17 (PR #319 `5a198fc`), and `Rose.Simulation.ClassicSession` implementing `Rose.Public.ISession` (PR #323 `3fc2557`).
- Start new branches from `origin/main` after `git fetch origin --prune`. The old drafts include divergent browser history.

## Next work
1. **Live journal wiring (Codex)**: Wire `Rose.Simulation.ClassicSession` (`Rose.Public.ISession`) frames into `ObservationLog.ReplaceFrom` without breaking the Field rehearsal isolation, then verify both clean Windows cycles.
2. Extend remaining Classic command and replay coverage in `Unity/Project/Assets/Rose/Simulation` and `Unity/Reference`. Preserve the sampled cases, both random streams, hidden-state isolation and save continuity. See the [remaining gaps](Unity/Phase2.md#remaining-scope).
3. Keep the [five-player trial](Unity/Trial.md) separate from automated checks. The trial is pending. Phase 2 can proceed independently. Real-time expansion and Phase 3 are out of scope.

## Verification
- From the repository root use PowerShell 7. Run `./Unity/Tools/Audit.ps1` and `./Unity/Tools/Test.ps1 -Portable -ExploreRoom` for the cross-platform checks.
- The baseline passes 10 shared checks (including `ClassicSession`), 303,601 route pairs, 79 dialogue paths and 11,388 reloads. The M17 comparison (fixture v3, PR #319 + PR #323) covers 3,101 rows, 136 strict frames across nine scenarios, and 24 live sessions (688 turns).
- On Windows, run `./Unity/Reference/Run.ps1 -Capture` for M17 comparisons and `./Unity/Tools/Verify.ps1` for two clean player cycles. Verify generation, 11 Edit Mode tests, 1 Play Mode test, build and smoke launch in each.
- [Windows verification](Unity/Verification.md#windows-verification-on-main) passed on `3efd4de` (PR #318, run `85af08e7`), `44ec604` (PR #321 `56d6f32`, run `032a0f78`), `81033fd` (PR #322 `0a9385b`, run `b2f4a644`) and `f5b96b5` (PR #323 `3fc2557`, run `3b93699f`). Both clean cycles passed generation and regeneration, Edit Mode tests, 1/1 Play Mode test, Windows x64 build and graphical smoke launches (`ROSE_JOURNAL_OK`). Keep artifacts and private traces local.

## Other versions
- The [HTML reference](Reference/HTML/) is an isolated Vite project for comparison. Its 355 Vitest checks and 55 Playwright tests describe the browser only. The pre-move snapshot is tagged `html-reference-pre-unity`.
- `Unity/Reference` reads an older pinned Git revision for parity. It does not import the HTML app or its saves into the player. The Python prototype remains frozen.
