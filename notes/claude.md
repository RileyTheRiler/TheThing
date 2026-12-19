# Claude Notes — Systems & Simulation (`src/sim/`, `tests/sim/`)

Durable lessons and conventions for *The Sick Rose* simulation work. Only Claude edits this file.

## Hard Constraints
- `src/sim/` must remain 100% headless TypeScript (`tsc -p tsconfig.sim.json --noEmit` enforces zero DOM/browser imports) and deterministic via `SeededRng` only.
- `PlayerView` (`src/sim/perception.ts`) must stay strictly spoiler-free: never leak `isInfected`, assimilation internals, or hidden adversary state.
- Any persisted state change requires bumping the save schema version in `src/sim/save.ts` and preserving clean migrations from v1 through the latest version (currently **v9**: v8 added `environment`, v9 added `forensics.physical`).
- Whenever a simulation change shifts Monte Carlo win rates, update `PINNED_WINS` in `tests/sim/monte_carlo.test.ts` and flag the new numbers in your handoff so Antigravity updates the baseline table in `NOW.md`.
- Delete scratch folders (e.g., `tests/sim/_tmp/`) before committing.
- Zero-spend rule: never add paid API keys, paid LLM/media endpoints, or network calls.

## Environmental Forensics (save v9)
- Physical clues (`recordPhysicalClues` in `forensics.ts`) read only what MacReady can see: who stands where, the single fresh print under someone standing alone (tread + heading), and fresh vent/tampering evidence on their tile. Never `infected`, never a print's `makerId` (except `TrackView.mine`, his own boots).
- Soundness rests on "every NPC moves at most one step per turn" and "humans never vent". If either changes, revisit the clue rules: a truthful human must never get a PHYSICAL contradiction (tested over 120 fair-bot games).
- Following everyone's footprints cost the fair bot ~4 win points (it walks into isolation); it is opt-in (`BotOptions.trails`). Fresh vent/tampering/blood evidence leads are on by default.
- Clue weight 40 let the random bot solo-restrain the last Thing early and stall to TURN_LIMIT; keep VENT_EXIT/TAMPERING_SCENE below `SOLO_RESTRAIN_EVIDENCE - EVIDENCE_UNTESTED_BASE` (now 25).
- New events reuse existing types (clues are `OBSERVE`, physical contradictions are `CONTRADICTION`) so the UI's exhaustive records still compile. Door tactics go through `chooseFairBotStep` (returns `PlayerAction`); `chooseFairBotAction` still returns `Action`.

## Verification Before Handoff
1. `npm run typecheck`
2. `npm test`
3. `node scripts/check-zero-spend.mjs`

## Backlog Ideas (Adapted from Studio GameKit)
- **Organic per-pair room check-ins (`social.ts`):** Track once-per-day/window pair check-ins when two crew share a room so observations/rumors spread organically between visits without spamming trust deltas, persisting cleanly in the save schema.
- **Scripted group summon ("Rec Room / Blood Test Gathering"):** Optional high-tension action that calls living crew toward a focal room (e.g., Rec Room or Lab) for a group blood test or council, with clear compliance/refusal signals feeding suspicion.
