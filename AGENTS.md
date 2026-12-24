# The Sick Rose — Unity development

Read `NOW.md` first. All agents work on the Unity game in `RileyTheRiler/TheThing`.
Start new work from `origin/main`. Check the branch, working tree and `Unity/Project/ProjectSettings/ProjectVersion.txt` before editing. Preserve anyone else's changes.

## Source and boundaries
- The game lives in `Unity/Project`. Use C# under `Assets/Rose`, pinned Unity 6000.7.0f1 and Windows x64 Mono. Read `Unity/README.md` for generation and build steps.
- Keep gameplay deterministic in `Rose.Simulation`. Keep rules, random streams and private state out of presentation. Use the immutable `Rose.Public` contracts for commands, events and visible state.
- Keep simulation and persistence free of Unity dependencies. Preserve replay order, save validation, privacy, accessibility and offline operation. Use no paid services or runtime network calls.
- `Unity/Reference` compares C# with pinned M17 observations. `Reference/HTML` is the separate browser reference. Work on HTML only when expressly requested. Keep browser saves and dependencies out of the player.
- Leave the frozen Python prototype alone. Do not scan or extend it. Historical notes and old branches describe earlier targets.
- Keep `.meta` files with assets. Keep generated projects, players, local fixtures, logs and licenses out of Git.

## Workspace and storage policy
- **Google Drive** is primary storage for documents, assets, exports, builds, backups and project resources. **GitHub** is authoritative for code, branches, PRs and history.
- Work from cloud locations and prefer cloud dev environments and GitHub Actions for builds and tests.
- Do not create local repos, duplicate folders, downloads, builds, dependencies, caches or temp files without explicit user approval (state why and estimate disk space first). Never delete existing local files without explicit permission.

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
- When another tool needs to act, give a ready-to-paste prompt naming the owner, branch or PR, scope, verification steps and completion criteria.
