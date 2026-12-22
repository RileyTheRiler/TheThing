# Phase 2 · M17 turn reference
The main branch includes the M20 C# checkpoint from b123fe1. Phase 2 is independent of the pending five-player trial. Preserve the Field rehearsal. Real-time changes and Phase 3 remain out of scope.

1. Freeze versioned offline M17 observations. Require matching unsigned draws, zero restore, dice, shuffle and independent weather progression.
2. Replay ordered inputs in Rose.Simulation and stop at first difference in acceptance, turn, public view, ordered offers or outcome. Require identical resumed and uninterrupted paths and safe rejection of incompatible saves.
3. Sweep the grid, both sides of every threshold, vents, reach, sight and memory. Require hidden-state twins to project identical public data.
4. Extend through testimony, rescue and watch endings. Require complete step comparisons and two clean Unity verification cycles before declaring parity.

## Local reproduction

From the repository root run `./Unity/Reference/Run.ps1 -Capture` using PowerShell 7, Node 26 and Unity 6000.7.0f1. Omit -Capture to replay the frozen local trace. No checkout, browser runtime, package restore or network access is required. The loader reads TypeScript directly from local Git object c82f6cf1c7b0013d400a42362a61362108bc55d3. It rejects a changed digest before replacing the v3 fixture. Pass `-Mono <MonoBleedingEdge folder>` when the Editor is installed elsewhere. The folder needs `bin/mono.exe` and `lib/mono/4.5/csc.exe`.

Keep Artifacts/Reference private. It contains M17 v10 setup saves, random states, observations and development journals. Only static geometry and headless simulation code live in Assets. The Mono runner builds the same Rose.Simulation sources as Unity. Field still uses its existing rehearsal. The reference rules have no clock, device, file or Unity dependencies.

## Strict replay

The driver receives the seed, setup, turn limit and ordered commands. The first snapshot and every subsequent public view are compared in full, including ordered action objects, targets, labels, door options, turn, end reason and detail. The checker derives availability from the prior offers independently of the action result. Both random stream states must agree after each input. A failed vent roll is an accepted attempt. An invalid link is rejected. Both cost a turn while a post-ending command changes nothing.

| M17 scenario | Seed | Inputs | What matched |
| --- | ---: | ---: | --- |
| Grid | 1 | 10 | Ordered vent offers, south door lock, blocked step, unlock, open, cross, turn limit and post-end input |
| Testimony | 1 | 2 | Opening question to Garry, dated reply, companion and next turn |
| Radio setup | 1 | 31 | Relocate to radio and refresh perception, call rescue, combat, reports, human victory on turn 18 before landing, then ignored inputs |
| Snag | 1 | 3 | Failed vent roll then an unlinked destination |
| Crawl | 2 | 3 | Blackout, vent travel to Sleeping Quarters, disturbed grate and exit on foot |
| Wait through cold | 1 | 32 | Sabotage, crew check-ins, ambush, combat, tracks, exposure, blizzard, warning and MacReady death |
| Observe | 1 | 7 | First and repeated look at Garry, an unseen target, MacReady, an unknown name, the last turn and post-end input |
| Scrutiny | 61 | 27 | Observation after questioning and movement, five targets, blackout, breath in the cold, missing breath and slips |
| Exposed | 205 | 21 | Targets already exposed, which M17 accepts without offering, plus breath and rejected targets |

M17 reloads a v10 save at each boundary. C# compares uninterrupted play with an in-memory copy and a versioned disk command journal reconstructed after every step. Invalid journal versions are rejected and earlier checkpoints retained. Isolated C# tests vary unexposed infection flags, stream states and unseen living crew health separately. M17 also checks hidden-state twins. These checks cover the sampled states.

Fixture v3 adds the last three scenarios and 1,206 observation rows. The first six scenarios and 1,895 rows are identical to v2.

The 3,101 comparison rows include 1,206 isolated observations (128 streams with either infection state at four temperatures, then reach, walls, exposed and dead targets), 492 random and weather probes, 400 grid origins with reach and sight masks, 10 grid steps, 160 door operations, 4 sightings, 129 testimony cases, 124 radio and landing probes, and 576 vent pairs across four seeds. Landing probes supply the loose-infection predicate. The 136 strict frames overlap these component checks.

## Remaining scope

No mismatch remains in these nine traces. The earlier first divergence at grid step 1 was missing VENT_MOVE. Later differences included an extra patrol draw, premature evidence expiry, blackout mechanics and witness selection before all deaths had resolved.

This is sampled classic parity. Some offers are projected without implemented command handlers. Attacks initiated by the player, accusation, blood tests, restraints, fuel and repairs need complete command coverage. Observation is complete for Classic. Opening truthful testimony does not cover later questioning, lies or contradictions. A refused opening question should also raise paranoia by 2, and a critical one against a Thing should add a slip. Longer watches still diverge on generator restoration notices, fuel and mechanic top-ups, several physical clues per person, runner reports and crew hypothermia warnings, with or without observation. Full trust, mutiny, adaptive AI, mixed settings, additional ending precedence and actual rescue landings need further replays. Several public fields still use opening defaults. The development journal is not a campaign save or browser save importer.

## Verification history

Run 71de2c40 verified the earlier subset. Run 61195277 passed one cycle before input drift stopped the second when the cold-watch rules changed. Only fresh matching cycles count for this revision. Automated checks do not replace the five independent human trials, which remain unmeasured.
