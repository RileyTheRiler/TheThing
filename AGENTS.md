# The Sick Rose — Unity development

GitHub (`RileyTheRiler/TheThing`, `origin/main`, PRs and Issues) is the single source of truth—never trust stale local checkouts, old worktrees or chat history.
Before planning or editing, run `git fetch origin --prune`, read `git show origin/main:NOW.md` and check `git log -n 5 origin/main` (plus `gh pr list` / `gh issue list` when `gh` is available) so you never duplicate merged work.
Start every new branch or worktree from `origin/main`. Check the branch, working tree and `Unity/Project/ProjectSettings/ProjectVersion.txt` before editing. Preserve anyone else's changes.

## Source and boundaries
- The game lives in `Unity/Project`. Use C# under `Assets/Rose`, pinned Unity 6000.7.0f1 and Windows x64 Mono. Read `Unity/README.md` for generation and build steps.
- Keep gameplay deterministic in `Rose.Simulation`. Keep rules, random streams and private state out of presentation. Use the immutable `Rose.Public` contracts for commands, events and visible state.
- Keep simulation and persistence free of Unity dependencies. Preserve replay order, save validation, privacy, accessibility and offline operation. Use no paid services or runtime network calls.
- `Unity/Reference` compares C# with pinned M17 observations. `Reference/HTML` is the separate browser reference. Work on HTML only when expressly requested. Keep browser saves and dependencies out of the player.
- Leave the frozen Python prototype alone. Do not scan or extend it. Historical notes and old branches describe earlier targets.
- Keep `.meta` files with assets. Keep generated projects, players, local fixtures, logs and licenses out of Git.

## Ownership
- **Claude** handles `Public`, `Simulation`, `Persistence` and `Unity/Reference`. Coordinate public contract changes with presentation.
- **ChatGPT / Codex** handles `Presentation`, `Shell` and `Assets/Resources`, including visuals, controls, captions, sound and accessibility.
- **Antigravity** handles `Editor`, `EditTests`, `PlayTests`, packages, project settings, `Unity/Tools`, repository guidance, CI, verification and integration.
- Keep durable lessons in your own `notes/claude.md`, `notes/chatgpt.md` or `notes/integrator.md`. Keep AGENTS under 40 lines and NOW under 50.

## Verification and handoff
- From the repository root run `pwsh -File ./Unity/Tools/Audit.ps1` and `pwsh -File ./Unity/Tools/Test.ps1 -Portable -ExploreRoom` for source checks.
- Run `node scripts/check-pr-guardrails.mjs --branch <branch> --base origin/main`. For simulation changes follow `Unity/Phase2.md` and check both resumed and uninterrupted paths.
- Verify player changes on Windows with `./Unity/Tools/Verify.ps1`. Record the commit and run ID for both clean cycles. Report portable, Editor, player and human results separately.
- Run browser checks from `Reference/HTML` for browser changes. They verify the browser reference only.
- Track off-computer work in GitHub Issues (`Closes #<num>` in PRs). When a PR merges to `main`, update `NOW.md` (Antigravity) and delete merged branches and finished local worktrees.
- When another tool needs to act, give a ready-to-paste prompt naming the owner, GitHub Issue/PR, `origin/main` base, scope, verification steps and completion criteria.
