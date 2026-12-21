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
- Check adjacent `stepBlocker` before sight. An unlocked closed door can admit one step across the sight boundary. Longer previews use `findPath` and visible, unblocked edges. Click once for one step. Reserve enlarged parka targets for touch.
- Match physical observations by subject, turn and exact detail. Use the dossier for conflict provenance. Filter the single ranked receipt in place. Cross-file a v10 check-in only for its explicit two-name message until a second ID is supplied.
- Keep readings in memory from the start or resume turn. Only `state.ended === true` permits the report, event archive and hive lessons. Mark missing positions unavailable. Confirm conversions against the final identity report.
- Check Normal / Classic ID 40 at T02 (Copper) and T03 (check-in). Normal / Adaptive ID 1 with Wait ends at T36. Compare the resisted T03 ambush with T06 in reconstruction.

## Living Outpost UI (M13)
- Use one public sight list for the chart description, crew selection and live markers. A dashed tile comes from a recorded location. Clear it on the next command. Never draw a historical parka.
- `J` opens Notebook. `Z` opens Plan. Keep map and timeline jumps turn-free. Use the shared location record, dossier receipts and stamped public lines. Clear nested views on restart. Keep private notes out of the incident transcript.
- The sample follows the drawn subject, even after selection changes. Dock the original Heat and Apply buttons. Keep the verdict turn on every negative result.
- Use the same opt-in mixer for independent sound and score. Stop motion on hide or reduced motion. Defer canvas work so the CRT still boots if graphics fail.
- Frame a parka one row north, even in landscape. Keep clicks inside the canvas. The pinned plan must fit the deck without shifting commands. Check a south step in Normal / Classic 4 at 844 × 390 and 1366 × 575.
- Check Normal / Classic 4 with Question and separately with B H H A. Test 375 × 812 and 390 × 844 in both map modes, rotate through landscape, then check Station Actions at step 11 in Wide.

## Field operations UI (M14)
- `Z` opens the route plan. `D` inspects a lit tile. Highlight only an offered command. Preview one step through a closed door without disclosing unseen contacts. After a turn recheck the mouse position and discard the old press. Shift at either end means inspection. A held command must keep its original action.
- A known vent or blood stain can refresh out of sight. Stamp a remembered mark only with a recorded sighting. Check Classic 7 via the east corridor vent at T02 and the Radio Room at T03.
- Separate the turn described from the turn filed. Alibis checks the former, Timeline the latter. Sightings are end-of-turn readings. Evidence weights measure concern. Copying a receipt to notes changes no records.
- Keep Tab and native controls usable with game shortcuts off. Share one step readout between the maps, commands and current tile.
- Recheck a tape before replacing or loading it. Keep quick save separate from A–C. Clear views on a watch change. Save lesson flags in `ui.progress`. A quiet turn or room check-in cannot complete Observe. Never persist audio opt-in.
- Link a door operator only from the public event’s `actorId`. Give each public discovery, blocked door and breach the same Key Turns status in both replay layers. Private events stay on the declassified track.
- Keep orders, positions and sightings in memory from start or resume. Capture the subject’s public file before the order. Compare it with the outcome only at debrief. Show public ETA changes even on quiet turns. Label a loaded ETA “On tape”. Connect only consecutive recorded walking steps.
- Keep reachable crew in frame. Place offscreen names only from current sight in follow mode. Check Classic 721 T15 at 320 px, Classic 4 after three Questions and Easy Classic 41 at the radio in a storm.

## Interruptible walking (M15)
- Continuous walk is opt-in. Plan and Station share a preference. Re-read the offered MOVE and step blocker every step. Keep one expiring timer. Never queue a command, resume on focus, unlock or jump automatically.
- Stop on public changes, including quiet sightings. Check only visible contacts at an open threshold. A closed door says nothing about who is beyond it. Keep Stop and the map together on short CRT screens.
- Animate camera, coats, sills and picking in the same frame. Hold the command row steady through outages and target changes. Call out a forced switch for one turn. Check Adaptive 197 at T04.
- Use the speaker and the turn described for a claim. A named companion links only to their own file, recorded position or offered target. Check Classic 7 and 10. Only compare consecutive visible HP readings.
- Check Classic 1 after Observe, Question and holding east to T06. Adaptive 32 on foot toward the Generator stops at T01 and T09. Exercise lost focus, delayed frames, scroll, touch release and reduced motion.

## Field view (M16)
- Open `#field` for the quieter introduction or `#terminal` for the original console. Reuse the map, pad, mixer and tapes. Only the initial welcome can start the recommended incident. Switching views keeps the watch.
- Show one report and offer the next choice. Keep story time separate from disclosure time. Only an explicit walk to a visible speaker may open Talk on quiet arrival. Never redirect a route to follow a moving or unseen person.
- Keep steering and heating under the player’s hand. Recheck each command, stop on a new report and leave Apply to a fresh press. Cue the first visible encounter once. Health strips use consecutive public readings. A file or replay never sounds a fresh hit.
- Check Easy Classic 1158 from Garry’s account to the Lab, Easy Classic 1719 at the radio and Normal Classic 2167 at the Generator. Frame the actual coats above or beside a sheet at the station edges. Test mute, reduced motion and CRT fallback.

## Open stride (M17)
- Drag the orange coat to steer. Choose a room in `Walk to…` to set out. The room name opens the plan for free. `Walk past them` skips only changes of talking distance for that visible group until the next stop. Check Easy Classic 1158 from T35 to T39 and interrupt after one step.
- At a marked grate, keep `Vent exits` in the travel slot through reports and snags. Opening the list is free. Recheck each exit and require a fresh choice for every jump. Check Normal Classic 2 after Wait, then route to the Generator via the vent.
- Keep Observe and Ask in place. A witnessed check-in names two speakers. A claimed companion is testimony. `Look back` uses recorded sightings at the time described. Omit the sketch when the tape lacks that reading.
- Keep hunches private to this watch. Compare each decision with the sealed report only after the watch ends. In a fight, show the reported strikes and total HP changes separately. Check Classic 22 and 209 after Wait and Attack.
- Animate only visible coats over planted boots. Quiet steps, check-ins and imminent cold have distinct musical cues. After a phone interruption a real input can resume a device the player already enabled.
- Keep the warning and return key in the header, clear of the map. At 320×480 on Normal Adaptive 32, walk toward the Generator and step south at T11. Both coats above you must be tappable at T12.

## Verification Before Handoff
- Run `npm run typecheck`, `npm run build`, `npm test` and `npm run test:e2e`. Check portrait, landscape, split, CRT and reduced motion with temporary probes outside the checkout.
- Run `node scripts/check-zero-spend.mjs` and `node scripts/check-pr-guardrails.mjs --branch <feature> --base origin/main`.
