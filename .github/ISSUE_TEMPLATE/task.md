---
name: Agent Task
about: Track off-computer work for Claude, ChatGPT/Codex, or Antigravity
title: ""
labels: ""
assignees: ""
---

## Owner
- [ ] Claude (`Public`, `Simulation`, `Persistence`, `Unity/Reference`)
- [ ] ChatGPT / Codex (`Presentation`, `Shell`, `Assets/Resources`)
- [ ] Antigravity (`Editor`, `EditTests`, `PlayTests`, `Unity/Tools`, CI, integration, `NOW.md`)

## Base
Start from `origin/main` after `git fetch origin --prune` and check `origin/main:NOW.md` + open PRs.

## Scope & Contract
<!-- Describe exact requirements, contracts, and out-of-scope boundaries. -->

## Verification & Done When
- [ ] `pwsh -File ./Unity/Tools/Audit.ps1`
- [ ] `pwsh -File ./Unity/Tools/Test.ps1 -Portable -ExploreRoom`
- [ ] `node scripts/check-pr-guardrails.mjs --branch <branch> --base origin/main`
- [ ] Windows `./Unity/Tools/Verify.ps1` (if applicable) — record commit + run ID
- [ ] CI green on PR and PR includes `Closes #<this-issue>`
