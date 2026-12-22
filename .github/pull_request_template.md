## Summary
<!-- What changed and why. Link the GitHub Issue this closes. -->
Closes #

- **Owner**: Claude / ChatGPT (Codex) / Antigravity
- **Base**: Branched from `origin/main` after `git fetch origin --prune`
- **Scope**: <!-- e.g. Presentation/Shell, Simulation/Reference, or Integration/Tools -->

## Verification
- [ ] `pwsh -File ./Unity/Tools/Audit.ps1`
- [ ] `pwsh -File ./Unity/Tools/Test.ps1 -Portable -ExploreRoom`
- [ ] `node scripts/check-pr-guardrails.mjs --branch <branch> --base origin/main`
- [ ] Windows `./Unity/Tools/Verify.ps1` (if player/Unity runtime changed) — Commit: `_______`, Run ID: `_______`
- [ ] M17 `./Unity/Reference/Run.ps1 -Capture` (if simulation/reference changed)

## Sync checklist
- [ ] Checked `origin/main:NOW.md` and open PRs before editing
- [ ] Stayed within ownership boundaries in `AGENTS.md`
- [ ] After merge: update `NOW.md` (Antigravity) and remove local branch/worktree
