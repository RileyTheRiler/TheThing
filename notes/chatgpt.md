# ChatGPT notes · The Sick Rose

## Unity · Field Rec Room

- Keep the room on the existing Field canvases, 900 × 512 and 390 × 844. Read `NOW.md` and `Unity/Architecture.md` first. The terminal notes below describe the archived browser project.
- The passage is the reverse angle during `SceneBeat.Passage`. Its hatch uses the sole existing return offer. Keep the glove's hit area on its moving sprite and draw approach markers from the current offered targets.
- The recording is private until a player explicitly sends it. Keep Back first on the confirmation panel, preserve the short input guard, and keep the active keyboard highlight independent of a stationary mouse.
- Share the wind envelope between audio and the window panes. Keep weather independent of story time. Verify reduced motion, mute, pause, restored bookmarks, the smoke capture's fixed weather and all three Windows layouts.
- Rotate around local pivots before applying the room or panel matrix. Check both the bench and portrait reels at fractional zoom. Keep single-line labels separate from wrapping captions and draw flipped crew names after the gestures.
- Reset the interpolation clock at the smoke handoff to scripted ticks. With the Windows scripts, `passage.png`, `journal-<size>.png` and `receipt-<size>.png` go beside each `launch.log`. Compare all 17 captures between clean cycles.

### Artwork · 22 December 2026

Codex generated the following original PNG sheets with OpenAI image generation for this project's Field rehearsal, using the supplied M16 room and in-project previews for visual continuity. Store each intact PNG as a Unity TextAsset in `Unity/Project/Assets/Resources/` with its paired `.meta`. `FieldArt` selects sprites in top-left pixel coordinates. No external runtime service is needed. Keep this art with the project under the same local use and distribution guidance as the [Field sources](../Unity/Architecture.md#local-art-provenance).

| Sheet | Use |
| --- | --- |
| `passage.bytes` | Reverse view of the hatch, steel wall, frosted windows and radiator |
| `hardware.bytes` | Workbench, recorder, test lamp, hatch and intercom |
| `keepsakes.bytes` | Tape label from Palmer's daughter, Norris's signed tag, wool glove and handset |
| `repair.bytes` | Roll of cloth tape, two torn strips, battery cover and pencil used to sign the tag |

The moving reels, fabric, light, snow, station badge, panel and sound are generated locally in C#. The existing actor, portrait and room sheets remain unchanged.

## HTML reference · 1982 CRT & overhead UI (`index.html`, `src/ui/`)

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

## Overhead ambience
- Use the colder public temperature for frost, including exactly -15 C. Keep the rim inside the canvas in plain mode and storm drift on the turn clock.
- Register ambient hooks once in createReceiver. Its shared gain and cue priority prevent duplicate shutdown sounds. Only user controls may start or resume audio.
