# AGENTS — The Sick Rose

Build *The Sick Rose* (1982 terminal systemic thriller at U.S. Outpost 31) with Vite + TypeScript + Vitest + Playwright. Read `NOW.md` first.

## Architecture Rules
- `src/sim/` MUST stay 100% headless TypeScript: zero DOM/browser/UI imports (enforced by `tsconfig.sim.json`) and deterministic `SeededRng` only.
- `src/ui/` and `index.html` MUST be strictly a view layer over `src/sim/` (no game rules, RNG, or 2d6 math in UI code).
- Keep `NOW.md` under 50 lines and `AGENTS.md` under 40 lines.
- Legacy Python files (`main.py`, `server.py`, `src/systems/`, etc.) are frozen reference only; do not extend or scan them (excluded via `.ignore` / `.claudeignore`; active code is strictly `src/sim/`, `src/ui/`, `index.html`, `tests/sim/`, `tests/e2e/`).

## 3-Tool Ownership (No Collisions)
- **Claude (Systems & Simulation):** Owns `src/sim/`, `tests/sim/`, Monte Carlo harness, and save/load schema. Hands off `src/ui/`, `index.html`, CSS/CRT styling, and `NOW.md`.
- **ChatGPT (1982 CRT Terminal UI):** Owns `index.html`, `src/ui/` (`.ts`/`.css`), phosphor/scanline styling, ASCII map layout, and audit visuals. Hands off `src/sim/`, game rules, RNG/2d6 math, and `NOW.md`.
- **Antigravity (Reviewer & Integrator):** Owns `NOW.md`, `AGENTS.md`, `.github/workflows/`, `tests/e2e/`, local Vitest + Playwright verification, and merging PRs to `main`.

## Verification Before Merge
1. `npm run typecheck` — passes both headless `tsconfig.sim.json` and full `tsconfig.json`.
2. `npm test` — all unit tests and seeded Monte Carlo runs pass with zero crashes/loops.
3. Flag any PR crossing ownership boundaries (Claude editing `src/ui/` or ChatGPT editing `src/sim/`).

## Handoff Rule
- Whenever another tool or reviewer needs to act, always give the user a ready-to-paste prompt naming the owner, relevant branch or PR, scope, verification steps, and completion criteria.
