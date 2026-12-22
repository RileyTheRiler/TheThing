# Phase 1 · Field Rec Room

## Role and boundaries

This is the single-room rehearsal from GDD page 12. The creator preferred the M16 Field look and gameplay over the initial 2.5D treatment. The player therefore draws the supplied 2D room, crew, portraits and actions on a fixed canvas. The generated M19 geometry remains editable and is excluded from the runtime camera. The two layouts use a 900 × 512 landscape canvas and a 390 × 844 portrait canvas. This revision does not import the browser simulation or advance to Phase 2.

## Runtime

- **Rehearsal** owns the public caption, named source, available choices, actor positions for each choice, recording, switch, call and return. A recording carries the switch and admission only if it was still running. A separate confirmation sends the tape. A promise changes Palmer's response. The recipient initiates the return exchange.
- **RoomWalk** validates movement and approaches on a 35 × 25 grid inside this room. A route can use either side of the table or the strip behind the seats. Steps cannot cross blocked corners. A manual step, a new destination or pause drops the pending choice. The action is checked again after arrival. There is no station clock.
- **Bootstrap** samples keyboard, clicks and drag steering. It interpolates accepted steps at ten ticks per second. RoomView draws visible state and FieldBoard shows a single report with its legal replies. The view tracks focus and presentation timing. No timing requirement is imposed on reading.
- **RoomSound** separates room tone, the cassette motor, steps and one-shot events. RoomFoley generates deterministic mono samples locally. Mute and focus loss stop all channels. Resume restores only sustained sounds. The reduced motion option keeps the key information in captions and stable prop poses.
- **Storage** uses the Field product's PlayerPrefs profile. A bookmark holds accepted R1 commands and the last valid row. Replay accepts the old M19 hang-up position only while decoding its history. The opening, pause, actions and exit use stable positions. In-flight routes are deliberately discarded. Invalid data opens a guest take and stays protected until an explicit replacement. The trial flag ignores preferences and skips gameplay writes.

## Local art provenance

The creator's existing project supplies the M16 artwork at `295ae285107cbbbb3c379f203ecebcdcdcee5a43`. The same WebP inputs are present at `ff630bb`. PNG copies are stored as Unity TextAssets in `Project/Assets/Resources/`. No original browser file is modified. Use is limited to this local project. Authorship and external redistribution rights have not been independently established.

| Source under src/ui | Unity use |
| --- | --- |
| quarters.webp | Lower-right Rec Room tile |
| faces.webp | Speaker portraits for MacReady, Palmer, Garry and Norris |
| parkas.webp | Side poses with the original Field connected-matte treatment |
| rest.webp, north.webp, south.webp, stride.webp | Planted and directional walking poses |

The Rec Room props, controls, gestures and generated audio are authored in Unity source. Consolas is requested from Windows at runtime. No typeface is redistributed. Keep packaging separate from any publication decision.

## Historical M18 design
# Phase 0 boundaries

The design inputs are the Game Design and Technical Design proposals 0.1 dated 21 December 2026. Preserve M17 Open Stride at `c82f6cf1c7b0013d400a42362a61362108bc55d3` and its M16 Field ancestor `295ae285107cbbbb3c379f203ecebcdcdcee5a43`. Browser roles and save v10 stay unchanged. No browser assets, game scripts or reference traces enter the player.

## Authority and privacy

Public contains only snapshots and requests. Simulation may consume Public and remains free of Unity, clocks, files, devices and network calls. Presentation can see Public only. Shell has access to Presentation and Public. Persistence is a separate adapter for the simulation checkpoint. Keep future privileged session wiring outside the views.

A command carries a tick, sequence, stable ID and target. The future scheduler must recheck cost, available action, target, position and consent at commit. A request can be rejected without a draw or elapsed time. There is no scheduler or rules implementation yet. Reserve separate rule identifiers for the browser reference and the new real-time campaign. Later parity work should compare ordered commands, outcomes, rejections, state and public output after every step. Include the distinction between a zero seed and restoring a zero stream. Never use presentation randomness to consume a simulation draw.

Occurrence and observation are distinct. Only publish permitted participants, audience, source, direction and caption. Use dated sightings without tracking hidden movement. Keep private notebook material out of broadcasts. Visible objects, offered controls, route, caption, focus order and sound must derive from the same public frame. Compare two worlds with different secrets and identical observations when a world exists. Until then the shared tests cover snapshot isolation and one-shot delivery.

## Narrative and input

Validate neutral topic graphs against a known command set, eligible speakers and exhausted topics. Reject dangling references, unreachable nodes and unavailable fallback chains. No authored exchange ships. A future author supplies data. Only the simulation may authorize effects. Record actual sound reach, promises heard, consent, live power and the audience at each interruption. Preserve another lead if a recording or witness is missing. Give urgent help priority.

The controls adapter maps WASD, E, Space, J, Esc, click, tap, drag and release. Remapping refuses collisions. Focus loss, app pause and orientation changes cancel steering and latch pause until explicit resume. Keep reading and dismissal free. Future UI must restore focus, preserve keyboard access, offer 44 logical pixel targets, and separate display size from time. Test 30/60/120 fps input histories at 10 ticks per second before tuning the proposed four station seconds per active second.

## Rendering, access and sound

The empty scene has a fixed orthographic 3D camera, one listener and the bootstrap. UniversalRendererData uses Forward. Use warm and cold light only with visible cause. Reserve phosphor effects for equipment. Test small portrait, landscape and desktop layouts, static framing, reduced motion, larger type and high contrast when there is content. Preferences are data in this phase. There is no settings screen.

Independent linear music, effects and voice levels support mute and mono downmix. Captions survive mute. Publish speech, direction and significant silence without implying hidden danger. Suppress any cue at or below the restored delivery cursor. Real audio routing, device controls and human listening checks await content.

## Offline storage

The small binary preparation checkpoint includes format, rules, tick, sequence, delivery cursor and two raw stream states. Its SHA-256 digest detects damage. A single writer validates a temporary file before same-directory replacement and keeps a previous good .bak. A damaged primary blocks another save. Read the backup separately and preserve both for recovery. Never load browser saves here.

Before campaign use, introduce a new schema for stable ticks, active jobs, remaining costs, queue ordering, memories, public notebook, pending choices and all random streams. Compare uninterrupted play with mid-job and mid-question resumes. Reconstruct the scene without replaying delivered events.

## Provenance and next gate

All project source is local Phase 0 work. Unity supplies the Editor, renderer, framework, input package and transitive dependencies listed in the lock under their respective package licenses. There are no imported art, music, voice, font, model or narrative assets. Record author, source, permitted use, changes and local path before adding any. Keep runtime offline and services at zero spend.

A passing empty build authorizes no expansion on its own. Require explicit direction before a Rec Room rehearsal. The next design gate is the five-player uncoached trial on GDD page 12. Browser parity and campaign mechanics remain later work.
