# ChatGPT notes · The Sick Rose

## Unity · Field Rec Room

- Keep the room on the existing Field canvases, 900 × 512 and 390 × 844. Read `NOW.md` and `Unity/Architecture.md` first. The terminal notes below describe the archived browser project.
- The passage is the reverse angle during `SceneBeat.Passage`. Its hatch uses the sole existing return offer. Keep the glove's hit area on its moving sprite and draw approach markers from the current offered targets.
- The recording is private until a player explicitly sends it. Keep Back first on the confirmation panel, preserve the short input guard, and keep the active keyboard highlight independent of a stationary mouse.
- Share the wind envelope between audio and the window panes. Keep weather independent of story time. Verify reduced motion, mute, pause, restored bookmarks, the smoke capture's fixed weather and all three Windows layouts.
- Rotate around local pivots before applying the room or panel matrix. Check both the bench and portrait reels at fractional zoom. Keep single-line labels separate from wrapping captions and draw flipped crew names after the gestures.
- Reset the interpolation clock at the smoke handoff to scripted ticks. The Windows scripts move 14 images from the player. The passage, journal, receipt and other watch captures go directly beside each `launch.log`. Compare the route and passage between clean cycles.
- Launch `-roseClassic`, `-roseClassic -roseLiving`, `-roseClassic -roseHearing` and `-roseNight` separately. Smoke keeps the room loaded. Standalone watches have neither room art nor a walk. Keep flat keys, wrapped labels and page focus in watch mode. Check page two after moving the pointer and after pausing.

### Artwork · 22 December 2026

Codex generated the following original PNG sheets with OpenAI image generation for this project's Field rehearsal, using the supplied M16 room and in-project previews for visual continuity. Store each intact PNG as a Unity TextAsset in `Unity/Project/Assets/Resources/` with its paired `.meta`. `FieldArt` selects sprites in top-left pixel coordinates. No external runtime service is needed. Keep this art with the project under the same local use and distribution guidance as the [Field sources](../Unity/Architecture.md#local-art-provenance).

| Sheet | Use |
| --- | --- |
| `passage.bytes` | Reverse view of the hatch, steel wall, frosted windows and radiator |
| `hardware.bytes` | Workbench, recorder, test lamp, hatch and intercom |
| `keepsakes.bytes` | Tape label from Palmer's daughter, Norris's signed tag, wool glove and handset |
| `repair.bytes` | Roll of cloth tape, two torn strips, battery cover and pencil used to sign the tag |

The moving reels, fabric, light, snow, station badge, panel and sound are generated locally in C#. The existing actor, portrait and room sheets remain unchanged.

## Unity · Storm

- The bucket run shares the stove's one burn. Only paid work earns the pots and supper, so walking or reopening a save cannot produce water. Move the pails with the visible job. Keep the earned plate beside keeping or eating the tin so layout never decides whose promise gets broken.
- In a new v5 watch, only paid work moves the first afternoon's crew. Reading is free. Preserve v1–v4 posts and the original replay boundary so a saved conversation still has someone at the other end.
- Put the two markers on the overhead pipe and the steel by the red lamp. Both sounds must fit the same blind account. The coffee call can earn public backing without naming a witness. The choice tests trust, never identity.
- Keep the returned supper in the count once. Preserve the observation in the casebook, but require both interviews before offering the mug as a contradiction. MacReady helped move the food, so its disappearance alone proves nothing.
- Show the cost of spending the last kit while the player can still choose. Use the same wound and heating conditions for the warning and the outcome so a player who prepared can trust the advice.
- In The Frozen Line, the first keeper accepts a job at noon. Charge fuel when the player routes heat at supper, so a drum hauled home on the first night can protect both rooms. Keep water beside the other public stores.
- Reserve the cost of the walk home before offering a load. Splitting the rope saves warmth but loses a witness. Attribute the rack account to the partner when MacReady was in the hut.
- Keep the two sickbeds clear of the radiator target, and names clear of MacReady on both canvases. Old arrival saves continue at the pledge in a separate slot so opening the chapter cannot erase the original or show the ending early.
- Version 4 preserves the length of an imported command history. Never extend that boundary. Only recorded outcomes need old rules. An interrupted original test resumes with an inconclusive dish so reopening cannot identify anyone.
- A splint saves Palmer and leaves him able to draw a map. It cannot heal a fracture overnight. Use the same duty checks for the climb and both wheels. Compare both voices before handing over the key. Charge the far worker's breakfast once and distinguish saved pots from a working tap.
- Use actual exposure at the bypass so insulation and bedside care count. Let the pot go round before the pump questions. Fuchs can lose heat after a kept promise, and only comments on the boots if he had a bunk. Reading the exchange spends nothing.
- Show the price on every supper card and the full condition on focus so a long injury list never hides the cost. The volunteer remembers the tin, but it buys no promises. A man who cannot climb may still turn a wheel. Save urgency for real risk to crew or water.
- Keep abstention at breakfast and the sealed tin at supper on the first page so declining never looks impossible. Reserve the last exchange for replies and track lines through reflow. Resolve pagination before room markers and keep Tab in charge of the hint until the pointer moves. A wrong cost can throw away a whole afternoon.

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

## Unity · Field Notes
- J opens the paused notebook. P pins the current entry. Browse with arrows, the five-entry index, Page Up or Page Down. Home goes to the newest entry and End to the oldest. Tab swaps the two cards. P clears the pin, Esc returns to pause and Space resumes.
- Read only the active observation log. Keep pins in memory, retain them by observer-local event number across refreshes and clear them on reset or when the report disappears. Show both event and discovery turns. Keep rehearsal captions separate from evidence.
- The original Antarctic stationery illustration was generated for this project with ImageGen. `Resources/field-notes.bytes` is the unchanged PNG. Preserve the aspect ratio of the lower 40 percent. Use plain paper behind both cards during comparison.
- In the smoke player check `ROSE_NOTEBOOK_OK` for pin, swap, unpin and silent review, then `ROSE_JOURNAL_OK` for history replacement. Review the small landscape and portrait views with large text.
- A correct viewport and both success markers can coexist with `ROSE_CAPTION_OVERFLOW`. Check the launch log for that error at every size. Use the actual font to measure shortcuts and index excerpts including the ellipsis. Keep full captions on the cards.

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

## Unity · Classic watch
- Pause Classic and press `V` for **Thin Ice** or launch `Rose.exe -roseClassic -roseThinIce`. Question a witness or listen with `.` and see who stays. Tab changes who you face. Read the original notes with `E` and `R`. A shared turn labels the time both people mention, never a verdict. Pause and use `N` to switch between the two witnesses and Garry, `R R` to retry or `V` to return to a suspended watch. Look for `ROSE_ENCOUNTER_OK` and the captures `thin-ice`, `reported-place`, `two-accounts`, `alibi-challenge`, `keeping-clear` and `ambush`.
- When a dated account names a single room, `P` previews that place. `P` or Esc returns to the accounts. `M` adopts the route on the map and `G` orders a walk. Keep the existing plan until the player chooses. Treat a named place as a lead. It says nothing about where a speaker is now.
- In a living watch, an encounter should stop a walk and offer a response immediately. Esc leaves it for free. Pause and press `N` to mute these interruptions for the watch. Never replay an interruption on load. A remark about the person you observed can land on the same turn as a quiet look. Only MacReady's direct observation, slip or breath receipt counts as a look.
- Launch `Rose.exe -roseClassic` for the development watch. Default and trial launches stay in the Rec Room. Choose a numbered action, click it or use Tab and Enter. Left and right change pages. `J` pauses for evidence, arrows browse reports and Space resumes.
- Each public frame contains the entire journal. Replace it on load, restore and accepted turns. For a look, check only the newly added reports for the target in `Participants`. A simultaneous power cut belongs in evidence. “Nothing stands out.” is temporary feedback about the person.
- Keep the watch slot separate from the rehearsal bookmark. Never print the save or use a real profile in smoke tests. An incompatible slot stays protected through guest actions and restarts.
- Pause Classic and press `K` for **Cut Loose**, or launch `Rose.exe -roseClassic -roseCutLoose`. Each of the four emergencies starts partway through a separate living watch. `N` cycles through them, `R R` retries just this one. From another screen, pause and press `I` to return to the decision. Pause and press `K` to leave all four and restore a suspended watch.
- In a living crew file, `K` opens the same view for someone you can untie. `1` and `2` open the original reports. Compare the dates. `O` looks, `Q` asks, `U` proposes release and `Y` confirms. Keep `X` for a named fight. Only the guest cases offer `V` to stand by for up to three ordinary waits. Stop on a new report or a change in sight or available actions.
- Check `ROSE_TRUST_OK` and the eight Cut Loose captures, including `crisis-map`. Compare the first decision with `O V O` after a retry. The two breath reports can differ. After the final turn, `E` switches between the previous and final reports when they differ. This costs no time and preserves journal pins. The session owns all outcomes, including what happens after a release.
- At the ropes, keep the selected person in focus. A simultaneous report belongs in the journal and must never open a second encounter behind the decision. Try `O V U Y M` in the first case. The map should open immediately. Space then `I` returns to the same turn. Ordinary encounter alerts still apply after leaving the ropes.
- Pause Classic and press `H` for **The Chair** or launch `Rose.exe -roseClassic -roseHearing`. These guest cases join two live watches after 13 and 10 ordinary waits. Pause and press `N` to switch cases, `R R` to retry the current one or `H` to return to a suspended watch. Leaving discards both cases.
- Launch `Rose.exe -roseClassic -roseLiving` to start or resume the crew watch in its own slot. `I` switches between crew files and actions. Use Tab or a portrait to select someone, arrows to read and `F` to follow the other side. Link a named source to a participant, never a name in quoted speech. Keep dated warnings as past observations.
- In a living crew file, `H` toggles personal history. Turn back with Left and open the top encounter in Field Notes with `E`. Pin it with `P`, resume with Space, pick another encounter and open it to compare. Escape goes back to accounts. No time passes. Rebuild the timeline from attributed reports and actions on load. A refusal, a search or a person keeping their distance is a dated observation. Never calculate their feelings or read another observer's memory. Check `ROSE_HISTORY_OK` for the journal link and restored encounters.
- Follow live offers for questions (`Q`), observation (`O`), tests (`B`), accusations (`C`) and release (`U`). Wait with period. A confrontation can offer attack (`X`) in place of observation, with a different key. Confirm a charge, release, attack or new test with `Y`. Escape, pause or focus loss cancels the offer. Check `ROSE_CREW_OK` for both cases and a separate living journal round trip.
- In Classic, press `I` to investigate. Tab or a number selects a crew member. Left and right browse reports. `F` follows a shared report to the other person. Only an offered question (`Q`) or observation (`O`) spends a turn in this view. `Esc` or `I` returns to actions.
- Launch `Rose.exe -roseClassic -rosePractice` for a repeatable, unsaved case. Try `Q Q Q Tab Q F`, then read back to the first reply. Taking another action ends the hints and keeps the watch playable. Pause and restart to try again. The practice flag alone leaves the Rec Room unchanged.
- Keep the first response visible when more events arrive. Pair reports by discovery turn (`Observed`), retaining both dates for delayed clues. In ordinary Classic, only `Participants` links people. Never infer a witness from the words of an alibi. The smoke check follows Copper’s disagreement with Garry, asks a follow-up and restores the watch when Copper has left.
- In Classic, `M` switches between the map and actions. WASD walks in either view. On the map use arrows, period to wait, numbers 1–4 for nearby actions and Tab for the next page. `I` opens the crew file. Returning to the map costs no turns.
- Pick a room on the map or press `P` and use the arrows. The amber line previews the walk. `V` compares entrances. For Radio Run, leave a turn for the call when reporting time to spare. Walking estimates assume a clear route. Only current public offers establish whether a step or a call is possible.
- `G` walks to the room, `E` takes one step and Esc stops. Stop for new reports, contact, local tasks, a blocked path, the last call opportunity or the end of the watch. Return to local actions on arrival. Never queue a vent trip, door change, repair or transmission. Pause, loss of focus and reloading cancel movement. Keep plans out of saves and evidence. Check `ROSE_ROUTE_OK` and the walk plan and arrival captures.
- Pause Classic with Space and press `T` for Radio Run or `B` for Blackout. Pause and repeat that shortcut to leave the guest run and restore the suspended watch. For a standalone drill use `Rose.exe -roseClassic -roseRadioRun` or `Rose.exe -roseClassic -roseBlackout`. Restart repeats the case. Neither drill owns a save slot.
- In Radio Run, weigh a call by turn 10 against the danger of a contaminated landing. `Y` sends the offered call. Escape, pause or focus loss cancels it. In Blackout, find the drum in Storage, reach the Generator and try a restart. A snag or a failed restart is a spent turn. The station publishes the ending.
- The map is a printed directory. Rebuild its trail from first-person travel receipts in the full public history while `Frame.Route` is empty. Keep a missing or unrecognised vent destination off the trail. Take controls from `Frame.Actions`, never from the diagram. Show the last public power report and the player’s drum, never a projected gauge. Check `ROSE_RADIO_OK` and `ROSE_BLACKOUT_OK` alongside the journal and investigation smoke markers.

## Unity · Palmer's Night
- Launch `Rose.exe -roseNight`. `F` follows Norris's last lead or offers a crew lead when his trail goes cold. Pick a room or press `M`, change destinations with the arrows and walk with `G`. Use `V` for vents, doors and power. `B` waits for a change. Walking and waiting use current offers one at a time. Stop for contact, a report, a change in risk or the last turn. Esc, pause, notes and losing focus cancel the order. After an interruption `M` previews the same room again.
- `P` opens Crew. Select a row to map a dated report, including after the takeover. T00 is a starting post. Clear the pin whenever `TryLocate` fails. Tab changes speakers in the field. `T` talks, `H` recalls a dated reply and `I` invites Norris. `X` checks odds and witnesses before `Y` commits. Reveal MacReady's case with `C` only after the night ends.
- Use the question's observation turn to date the alibi. Keep the original in the log. A direct question takes priority over an intercom report, which takes priority over ordinary news. The station hears an intercom answer or refusal. Any other command refuses. Cutting power silences the intercom.
- Pause with Space. `L` changes text size and `V` reduces motion during walks. Keep these preferences and the `palmer-night` slot separate from the other watches. Restore `rose-night/2` through the session. Leave an older or damaged slot intact and keep the night in memory if a write fails, including on restart.
- Check `ROSE_NIGHT_OK` in both launch logs. Seed 57 goes north from the Mess Hall, vents to Radio and steps east. TALK and INVITE raise the forecast from 28% to 42% and the takeover wins at dawn. Seed 1 checks a crew alarm, a restored T14 question about T04, refusal and blackout. Seed 2 checks an immediate generator repair and a separate search of an empty post. Seed 20 checks a guest alibi about T11. Inspect the contact, crew, power and question captures.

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

## UI and visual development discipline

1. **Before editing**, state measurable visual, accessibility and privacy criteria. Pick a target frame for new scenes. Flag ambiguity and scope creep. No extra features, panels, invented clues or simulation RNG in effects.
2. **Fix one visible fault per pass.** For the CRT, Unity and any future cutaway, number each pass and fix the worst defect first. Compare the same scene and size so regressions have one likely cause. For motion, inspect a one-second burst of Playwright or player frames. Run the full Playwright suite for substantial browser changes. Keep tiny checks light.
3. **Review adversarially.** Start fresh from the brief, code and captures before reading a verdict. Check hidden state in UI, DOM and ARIA, keyboard focus, panel overlap, mobile overflow, reduced motion and contrast. Stop after three fix and recheck rounds total. Escalate serious failures with exact frames.
4. **Preserve intent.** Record each design rule and its rationale here. Respect these decisions across sessions.
5. **Keep notes concise and current.** Close each task or session with a Handoff Summary under ten lines covering changes, visual and test evidence, rationale and unresolved issues.
