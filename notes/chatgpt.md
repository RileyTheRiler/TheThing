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

## Project targets
- The game target is the Unity player. The Rec Room is on `codex/m19-rec-room` (#311). Its follow-up `codex/m20-simulation` (#312) adds partial C# replay coverage under `Unity/Project`. Start with `Unity/README.md` and `Unity/Phase2.md` on M20. The pinned Windows Editor is 6000.7.0f1. Keep generated players and verification artifacts local.
- `main` at `b511070` and `codex/save-slot-ui` are the Vite browser reference. Describe browser and Unity results separately. The Unity player has its own persistence. Never import browser tapes into it.

## Browser save recovery
- Save the complete watch with `SaveSlot.saveText`. Both `rose.watch.v3.0` and `.1` cover the preset, target, vent, flags and notes in the same generation as the simulation. Preview and Load are read-only.
- Keep `rose.watch.v3` as plain JSON for earlier clients. The `.mirror` digest identifies which generation was copied successfully. Only consider a replacement from an older client while the current slot is healthy. Never fall back to the mirror on slot damage or a version mismatch.
- Recheck on Load. If the displayed tape changed, preserve the live watch and show the new turn for review. Try two distinct saves, truncate the latest generation, then confirm the earlier notes and selection are restored. With both generations damaged, Load must remain disabled.

## Living Station UI (M12)
- Pass only the current step's new public watch entries to the deck. Anchor tags to visible doorway ends, evidence with `visibleNow`, or the rendered crew hit boxes. Never pin an anonymous broadcast to a person.
- Draw tags before the parkas and reserve space for names. Keep at most two tags on narrow maps or three on wider maps. Use one expiry repaint and keep reduced-motion tags still.
- Match an `OBSERVE` to a physical clue by subject, turn and exact public detail. Use the matching dossier contradiction to distinguish physical conflicts from testimony. Keep ranked evidence in the crew file once.
- The v10 check-in publishes one subject ID. Cross-link the second person only for the explicit two-name check-in message in `watch.ts`. If its wording changes, keep it as an ordinary social observation until a structured second ID is available.
- For a quick check, start Normal / Classic with Incident ID 40. Wait twice for Copper's vent trace, then once more for the Rec Room check-in. Press T and compare Social and Physical under either display mode.

## Narrative and investigation
- Give the live strip one lead and keep concurrent events in the log. Put HP, automatic target changes and the actual sample name next to the commands. A new target can be selected while the same sample is heating.
- An interview has two dates. Label the turn being discussed separately from the turn the statement was recorded. In a comparison, use only the named participants’ accounts and matching traces available by the dispute turn. Quote each source once per turn group.
- Link a field marker to a crew file only through the exact public evidence ID. Use the discovery event for “Logged” and the named clue’s placement turn for comparisons. Never identify an anonymous print by proximity.
- Keep the declassified manifest separate from the reconstruction. A death notice dates discovery. Give a cause only for a witnessed death. Treat a negative test as a dated sample and a failed ambush as an encounter.
- Reading files, scrolling logs and changing channels cost no turns. Escape returns command keys after a selection. Reset scroll positions, old case text and transient cues on a tape change.

## Light and sound
- Clip equipment pools to rooms. Lay fog and weather below sills, traces and parkas. Advance perimeter drift with the existing turn animation. Freeze it for reduced motion and skip the decorative ice and wind on a clear screen.
- Use one opt-in receiver, one cue per live turn and the shared volume. A power drop wins over other signals. Prime readings silently on load and fade queued sounds on mute, tab hide or watch change.

## Repeatable spot checks (Normal / Classic)
- ID 4, question Garry three times, then compare T01. ID 10, question him four times for two disputes from one interview. ID 9, question Garry twelve times, then Fuchs once and Garry once for conflicting accounts of T11.
- ID 4, B H H A gives a positive result. ID 1982, B H H A gives a negative result. Review the date and compare the incident reports after an attack.
- ID 7, wait three times, select Copper, accuse and release. ID 3, wait to T24 for a blackout in a blizzard. ID 1, check the intercom at T09 and the frost at T25.

## Verification Before Handoff
1. `npm run typecheck`
2. `npm run build`
3. `node scripts/check-zero-spend.mjs`
4. After committing, run `node scripts/check-pr-guardrails.mjs --branch <branch> --base main`. Check the changed file count against `git diff --name-only main...HEAD`.
5. Confirm `npm test` and `npm run test:e2e` pass before merge.
