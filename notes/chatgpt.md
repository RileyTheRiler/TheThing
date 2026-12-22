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
- Pass only the current step's new public watch entries to the deck. Anchor tags to visible doorway ends, evidence with `visibleNow`, or the rendered crew hit boxes. Never pin an anonymous broadcast to a person.
- Draw tags before the parkas and reserve space for names. Keep at most two tags on narrow maps or three on wider maps. Use one expiry repaint and keep reduced-motion tags still.
- Match an `OBSERVE` to a physical clue by subject, turn and exact public detail. Use the matching dossier contradiction to distinguish physical conflicts from testimony. Keep ranked evidence in the crew file once.
- The v10 check-in publishes one subject ID. Cross-link the second person only for the explicit two-name check-in message in `watch.ts`. If its wording changes, keep it as an ordinary social observation until a structured second ID is available.
- For a quick check, start Normal / Classic with Incident ID 40. Wait twice for Copper's vent trace, then once more for the Rec Room check-in. Press T and compare Social and Physical under either display mode.

## Verification Before Handoff
1. `npm run typecheck`
2. `npm run build`
3. `node scripts/check-zero-spend.mjs`

## Overhead ambience
- Paint room light below visibility and cast layers. Keep storm drift on the existing turn clock and frost inside the canvas bounds.
- Route one-shots through the effects gain, separate from music. Only user controls may start or resume audio. Ignore routine telemetry and reserve the shutdown drop for the public power transition.
