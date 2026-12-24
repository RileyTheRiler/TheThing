# Integrator Notes — Antigravity (Review, E2E, CI & Merges)

Durable lessons and verification guardrails for *The Sick Rose*. Only Antigravity edits this file.

## Owned Paths
- `NOW.md` (< 50 lines), `AGENTS.md` (< 40 lines), `GEMINI.md`, `.github/workflows/`, `scripts/`, `Unity/Tools/`, `Unity/Project/Assets/Rose/{Editor,EditTests,PlayTests}/`, `Unity/Project/{Packages,ProjectSettings}/`, `notes/integrator.md`.

## Permanent Workspace and Storage Policy
- **Google Drive** is primary storage for documents, assets, exports, builds, backups and project resources. **GitHub** is authoritative for code, branches, PRs and history.
- Work from cloud locations and prefer cloud dev environments and GitHub Actions for builds and tests.
- Never create local repos, worktrees, duplicate folders, downloads, builds, dependencies, caches or temp files without explicit user approval (first explain why and estimate disk space).
- Never delete existing local files without explicit user permission.
- Existing local-disk workflows (`Unity/Tools/Verify.ps1`, `Package.ps1`, `Unity/Reference/Run.ps1`, local `Unity/Artifacts/` and `%LOCALAPPDATA%\Temp\Unity\`) must not be run locally without approval and space estimate until moved to cloud/CI or Drive-backed output.

## Pre-Merge Verification Checklist
1. `node scripts/check-pr-guardrails.mjs --branch <branch> --base origin/main` (ownership boundaries, `AGENTS.md` < 40 lines, `NOW.md` < 50 lines, zero-spend, no stray temp dirs).
2. GitHub Actions CI (`.github/workflows/ci.yml`): `Audit.ps1`, `Test.ps1 -Portable -ExploreRoom`, zero-spend audit.
3. For Unity Editor / Windows player verification (`Verify.ps1`) or M17 reference capture (`Unity/Reference/Run.ps1 -Capture`), prefer cloud/CI when available; otherwise obtain explicit user approval with a disk-space estimate before writing local artifacts.
4. Archive approved Windows builds and exports to Google Drive; never commit builds, logs, fixtures or licenses to Git.
5. Windows PowerShell 5.1 shell note: never use `&&` / `||`; chain with `;` and check `$LASTEXITCODE`.
