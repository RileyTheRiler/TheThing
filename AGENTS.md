# AGENTS — The Sick Rose

Build *The Sick Rose* (1982 terminal systemic thriller at U.S. Outpost 31) with Vite + TypeScript + Vitest + Playwright. Read `NOW.md` first.

## Architecture Rules
- `src/sim/` MUST stay 100% headless TypeScript: zero DOM/browser/UI imports (enforced by `tsconfig.sim.json`) and deterministic `SeededRng` only.
- `src/ui/` and `index.html` MUST be strictly a view layer over `src/sim/` (no game rules, RNG, or 2d6 math in UI code).
- Keep `NOW.md` under 50 lines and `AGENTS.md` under 40 lines; record durable per-role lessons in `notes/claude.md`, `notes/chatgpt.md`, or `notes/integrator.md`.
- Legacy Python files (`main.py`, `server.py`, `src/systems/`, etc.) are frozen reference only; do not extend or scan them (excluded via `.ignore` / `.claudeignore`; active code is strictly `src/sim/`, `src/ui/`, `index.html`, `tests/sim/`, `tests/e2e/`).

## 3-Tool Ownership (No Collisions)
- **Claude (Systems & Simulation):** Owns `src/sim/`, `tests/sim/`, `notes/claude.md`, Monte Carlo harness, and save/load schema. Hands off `src/ui/`, `index.html`, CSS/CRT styling, `NOW.md`, and other roles' notes.
- **ChatGPT (1982 CRT Terminal UI):** Owns `index.html`, `src/ui/` (`.ts`/`.css`), `notes/chatgpt.md` (including the locked 1-paragraph Style Guide), phosphor/scanline styling, overhead/ASCII layout, and audit visuals. Hands off `src/sim/`, game rules, RNG/2d6 math, `NOW.md`, and other roles' notes.
- **Antigravity (Reviewer & Integrator):** Owns `NOW.md`, `AGENTS.md`, `.github/workflows/`, `scripts/`, `tests/e2e/`, `notes/integrator.md`, local Vitest + Playwright verification, and merging PRs to `main`.

## Verification Before Merge
1. `node scripts/check-pr-guardrails.mjs` (`check-zero-spend.mjs` + `.github/workflows/pr-check.yml`) — passes ownership boundaries, doc line limits, and $0 spend audit.
2. `npm run typecheck` — passes both headless `tsconfig.sim.json` and full `tsconfig.json`.
3. `npm test` — all unit tests and seeded Monte Carlo runs pass with zero crashes/loops.
4. `npm run test:e2e` — Playwright Chromium suite passes before merge to `main`.

## Handoff Rule
- Whenever another tool or reviewer needs to act, always give the user a ready-to-paste prompt naming the owner, relevant branch or PR, scope, verification steps, and completion criteria.
