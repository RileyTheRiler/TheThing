# ChatGPT Notes — 1982 CRT & Overhead UI (`index.html`, `src/ui/`)

Durable lessons, visual style lock, and conventions for *The Sick Rose* UI work. Only ChatGPT edits this file.

## Locked 1-Paragraph Style Guide (Reuse Verbatim on Every Asset Brief)
> *The Sick Rose* pairs a 1982 Antarctic telemetry terminal (`#88faaa` green / `#ffbf54` amber phosphor monospace, subtle 2px scanlines, dark `#04110c` / `#140d04` glass, uppercase military-industrial telemetry chrome) with a crisp 96px-tile top-down pixel-art station (`deck.ts`, compressed WebP atlases) set in claustrophobic sub-zero U.S. Outpost 31: weathered steel floors, hazard-striped south door thresholds (`#de963b` on `#091523`), icy teal steel vents (`#81c3ce` / `#a1ffef`), high-contrast parka silhouettes for instant crew readability at tablet/mobile scale, and moody power-outage darkness broken only by warm tungsten pools and cold cyan emergency highlights.

## 3-Pass Visual Update Order (Rooms & Environment Cues)
When adding new room visuals or `feat/environment-sim` cues to `deck.ts` / HUD:
1. **Base Architecture & Walkability Clarity:** Keep `ROOMS`, `VENTS`, and thresholds strictly driven by `src/sim/map.ts` (never invent layout geometry in UI); verify thresholds and corridor sightlines remain legible at desktop, tablet, and mobile sizes.
2. **Ambient Environmental Cues:** Layer 2–3 restrained, readable signals before touching cast UI (e.g., power-outage lighting pools, frost/blizzard drift, flickering generator/lamp glow, thermal warning tints) without obscuring tiles or tanking frame rate.
3. **Cast, Interaction & HUD Hooks:** Keep top-sprite canvas picking accurate, preserve 44px minimum mobile touch targets (including `#display` toggle), keep WebP atlases compressed, and wire actions solely through `getPlayerView()` and `getAvailableActions()`.

## Hard Constraints
- Strict view layer over `src/sim/`: zero game rules, RNG, or 2d6 math in `src/ui/` or `index.html`.
- Never edit `src/sim/`, `tests/sim/`, `NOW.md`, `AGENTS.md`, `.github/workflows/`, `tests/e2e/`, or other roles' notes.
- Zero-spend rule: zero paid API keys, paid media/LLM endpoints, or external runtime API calls.

## Living Station UI (M12)
- Use new public entries for this turn only. Anchor pulses to lit doors, visible evidence or rendered parkas. Anonymous reports stay on the radio. Never replay tags or one-shot audio on load.
- Reserve parka, name and evidence bounds before drawing up to two narrow-screen tags or three wide. Stop drawing at 1.35 s. Reduced motion gets one still frame and one expiry repaint. Keep WebAudio opt-in.
- A route uses `findPath`, visible tiles and `stepBlocker` for every edge. A click can spend one available step. A dashed map reference is a public record, cleared by the next command. Never draw a historical parka.
- Match physical observations by subject, turn and exact detail. Use the dossier for conflict provenance. Filter the single ranked receipt in place. Cross-file a v10 check-in only for its explicit two-name message until a second ID is supplied.
- Keep readings in memory from the start or resume turn. Only `state.ended === true` permits the report, event archive and hive lessons. Mark missing positions unavailable. Confirm conversions against the final identity report.
- Check Normal / Classic ID 40 at T02 (Copper) and T03 (check-in). Normal / Adaptive ID 1 with Wait ends at T36. Compare the resisted T03 ambush with T06 in reconstruction.

## Verification Before Handoff
- Run `npm run typecheck`, `npm run build`, `npm test` and `npm run test:e2e`. Check portrait, landscape, split, CRT and reduced motion with temporary probes outside the checkout.
- Run `node scripts/check-zero-spend.mjs` and `node scripts/check-pr-guardrails.mjs --branch <feature> --base origin/main`.

## Proposed Unity pilot before narrative expansion

Keep the web game playable. Start in a separate Unity workspace outside OneDrive on `codex/unity-pilot`, with its own instructions assigning ChatGPT the C# core, story content, presentation, build scripts and tests. Existing web ownership stays in force. Record the exact reference commit and preserve pending UI work separately before selecting assets. Use only owned or licensed assets and keep spend at zero.

1. Verify the activated Editor can create a blank project in batch mode. Pin the tested Editor and package versions. Commit Assets with .meta files, Packages and ProjectSettings. Exclude generated caches and builds. Provide one PowerShell entry point for scene generation, Edit Mode and Play Mode tests, a Windows build and a launch check. Require passing test reports, a fresh executable and a captured frame from a graphics-enabled run.
2. Start with one overhead room, two crew and one disputed alibi. On a power cut, the player can challenge a witness publicly or speak privately. Reuse the same seeded setup for both choices. Show a different response at the next gathering based on who heard the accusation. Preserve the choice and witness list on reload. Test an absent witness and a dead speaker. Lighting, portraits and subtitles must never reveal hidden infection.
3. Keep story conditions, stable IDs, choices and consequences in validated data and pure C# with no UnityEngine references. Drive presentation from a public view and legal actions. Generate scene wiring in editor code so a clean checkout works without Inspector edits. Reject missing dialogue targets and duplicate IDs. Test both branches without rendering.
4. Before porting existing systems, capture a reference run using createGame(seed, config), getPlayerView, getAvailableActions and step. Save the ordered actions and public output after every turn, including a serializeState / deserializeState checkpoint. Compare C# output at the first differing turn. Keep private state in test fixtures only. Test RNG draw order, visibility and save continuation separately. Treat v1–v10 import as unverified until fixture tests pass.
5. Proceed with a full port only if the scene improves how players perceive witnesses and consequences, a second dialogue branch can ship without manual scene work, and the build and replay checks pass. Otherwise retain the web renderer and reuse the narrative design. Keep intentional design changes separate from parity fixes.
