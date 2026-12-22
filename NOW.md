# The Sick Rose — current Unity work

**Start here** · [Unity project](Unity/Project/) on `RileyTheRiler/TheThing` → `main`
**Target** · Unity 6000.7.0f1 (ea2b73bb28cf), C#, Windows x64 Mono
**Source** · [Assets/Rose](Unity/Project/Assets/Rose/) · [Build guide](Unity/README.md) · [Agent ownership](AGENTS.md)

## Playable today
- The Field Rec Room rehearsal follows a recording, a privacy decision and a return conversation, with a paused caption journal (`J` / Pause → Journal) and `ObservationLog.ReplaceFrom` public evidence reader (PR #321 `56d6f32`, PR #322 `0a9385b`: preserves older selection on refresh, hides raw event IDs; smoke-only example frame until live wiring). The Windows player uses its own local bookmark and preferences.
- The player still runs the one-room rehearsal. [Phase 2](Unity/Phase2.md) adds a separate headless C# simulation with sampled Classic replay coverage, including Classic observations matched to pinned M17 (PR #319 `5a198fc`).
- Start every new branch from `origin/main` after `git fetch origin --prune`. Check open GitHub PRs and Issues before starting work.

## Next work
1. **In flight (`origin/claude/phase2-isession-adapter`)**: Claude supplies an `ISession` adapter so presentation can consume live Phase 2 frames without leaking rules or breaking rehearsal isolation.
2. **After `ISession` merges**: ChatGPT/Codex wires live evidence into `ObservationLog.ReplaceFrom` and verifies both clean Windows cycles.
3. Extend remaining Classic command and replay coverage in `Unity/Project/Assets/Rose/Simulation` and `Unity/Reference`. Preserve the sampled cases, both random streams, hidden-state isolation and save continuity. See the [remaining gaps](Unity/Phase2.md#remaining-scope).
4. Keep the [five-player trial](Unity/Trial.md) separate from automated checks. The trial is pending. Phase 2 can proceed independently. Real-time expansion and Phase 3 are out of scope.

## Verification
- From the repository root use PowerShell 7. Run `./Unity/Tools/Audit.ps1` and `./Unity/Tools/Test.ps1 -Portable -ExploreRoom` for the cross-platform checks.
- The imported baseline passes 9 shared checks, 303,601 route pairs, 79 dialogue paths and 11,388 reloads. The M17 comparison (fixture v3, PR #319) covers 3,101 rows and 136 strict frames across nine scenarios.
- On Windows, run `./Unity/Reference/Run.ps1 -Capture` for M17 comparisons and `./Unity/Tools/Verify.ps1` for two clean player cycles. Verify generation, 10 Edit Mode tests, 1 Play Mode test, build and smoke launch in each.
- [Windows verification](Unity/Verification.md#windows-verification-on-main) passed on `3efd4de` (PR #318, run `85af08e7`), `44ec604` (PR #321 `56d6f32`, run `032a0f78`) and `81033fd` (PR #322 `0a9385b`, run `b2f4a644`). Both clean cycles passed generation and regeneration, 10/10 Edit Mode tests, 1/1 Play Mode test, Windows x64 build and all five graphical smoke launches (`ROSE_JOURNAL_OK` across both 960×540 cycles plus 390×844, 800×480 and 1280×720). Keep artifacts and private traces local.

## Other versions
- The [HTML reference](Reference/HTML/) is an isolated Vite project for comparison. Its 355 Vitest checks and 55 Playwright tests describe the browser only. The pre-move snapshot is tagged `html-reference-pre-unity`.
- `Unity/Reference` reads an older pinned Git revision for parity. It does not import the HTML app or its saves into the player. The Python prototype remains frozen.
