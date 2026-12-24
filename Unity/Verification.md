# Windows verification on main

## Phase 2 · Generator, fuel and station reports

**24 December 2026** · [PR #352](https://github.com/RileyTheRiler/TheThing/pull/352) · [tested commit `7446075`](https://github.com/RileyTheRiler/TheThing/commit/744607536f35a2f530a8067db36784a632d77f7c) · Run `1f7087a6`

Unity 6000.7.0f1 built two Windows x64 Mono players from the same 195 project inputs. The results below cover the station branch before the Palmer changes in [PR #350](https://github.com/RileyTheRiler/TheThing/pull/350).

| Check | Cycle 1 | Cycle 2 |
| --- | --- | --- |
| Scene generation and repeat generation | Passed | Passed |
| Edit Mode and Play Mode | 12/12 and 1/1 | 12/12 and 1/1 |
| Windows build | 0 errors, 126,315,581 bytes | 0 errors, 126,315,585 bytes |
| Graphical smoke launch at 960×540 | Passed, exit 0 | Passed, exit 0 |

Both players emitted all 16 smoke markers, including `ROSE_BLACKOUT_OK`, `ROSE_STATION_REPORTS_OK` and `ROSE_JOURNAL_OK`. All 55 screenshots matched across the two launches. Copper’s cold warning appeared on turn 20 alongside an intercom report. Palmer delivered a runner report during the blackout on turn 26. The map and journal agreed, with no caption overflow.

- The source audit checked 101 asset GUIDs, assembly boundaries and package pins. All 11 shared tests passed. Room exploration covered 303,601 route pairs, 79 dialogue paths and 11,388 reloads.
- `StationReports` checked drum pickup, a rejected duplicate, refuelling, a failed restart followed by a successful one, anonymous restoration, head counts and the low and empty tank warnings. Each reload preserved the available actions and journal order.
- [M17 fixture v9](Phase2.md#strict-replay) passed 9,416 comparison rows and 789 strict frames across 32 scenarios. Classic, living crew and night replays passed on the tested commit.

An earlier interrupted run is excluded. Additional window sizes, ZIP extraction, physical touch and the [five-player trial](Trial.md) were outside this run.

## Phase 2 · Classic watch and live journal

**23 December 2026** · [Integration PR #327](https://github.com/RileyTheRiler/TheThing/pull/327) · [Tested commit `fc3d375`](https://github.com/RileyTheRiler/TheThing/commit/fc3d375c71103759a29b9421b152c6b046e4a379) · Run `c40eb050`

Unity 6000.7.0f1 built the Windows x64 Mono player twice from the same 101 project inputs. The checked-in `Verify.ps1` required `ClassicSession` and `ROSE_JOURNAL_OK` in both clean cycles.

| Check | Cycle 1 | Cycle 2 |
| --- | --- | --- |
| Scene generation and repeat generation | Passed | Passed |
| Edit Mode and Play Mode | 11/11 and 1/1 | 11/11 and 1/1 |
| Windows build | 0 errors, 113,284,194 bytes | 0 errors, 113,284,186 bytes |
| Graphical smoke launch at 960×540 | Passed, exit 0 | Passed, exit 0 |

All 18 captures matched across the clean builds. The second player passed at 390×844, 800×480 and 1280×720. The extracted ZIP matched all 192 runtime files and reproduced all 18 captures at 1280×720. All six launches emitted the five required markers without a caption overflow. The first launch logged a Mono thread warning during shutdown after all markers. The warning did not recur. All six launches exited 0.

- The source audit verified 54 asset GUIDs, assembly boundaries and package pins. All ten shared checks passed. Room exploration covered 303,601 route pairs, 79 dialogue paths and 11,388 reloads.
- [M17 fixture v5](Phase2.md#strict-replay) passed 4,637 comparison rows, 303 strict frames across 17 scenarios and 24 live sessions over 557 turns.
- The journal checks cover a quiet look during a power cut, a retained selection, a restored watch, incompatible saves and a final-turn vent clue. In a separate comparison across 1,024 seeded watches, all outcomes appeared after the final clues. Action choices, saves and the contents of all 27,141 entries were unchanged.

Use the [Windows build guide](README.md#reproduce-on-windows-x64) to reproduce this run. Keep artifacts and private traces local. Physical touch and the [five-player trial](Trial.md) remain unmeasured.

Windows ZIP SHA-256 `689DF44D7D962C352A7812F3D20BC2A687154D0B03003766DCB05BA89361E6C3`

## Prior journal and session runs

Earlier Windows runs covered the paused caption journal (PR #321, `44ec604`, run `032a0f78`), retained selection (PR #322, `81033fd`, run `b2f4a644`) and the session adapter (PR #323, `f5b96b5`, run `3b93699f`).

## Earlier Field verification

**Passed on 22 December 2026** · Run `85af08e7` · [PR #318](https://github.com/RileyTheRiler/TheThing/pull/318) · [Tested commit `3efd4de`](https://github.com/RileyTheRiler/TheThing/commit/3efd4de1b02b19a7ae79775052a27635bc37c469)

Unity 6000.7.0f1 (`ea2b73bb28cf`) built the Field Rec Room rehearsal for Windows x64 Mono. Both graphical launches used the NVIDIA GeForce RTX 5050 Laptop GPU.

## Clean Windows cycles

| Check | Cycle 1 | Cycle 2 |
| --- | --- | --- |
| Scene generation and repeat generation | Passed | Passed |
| Edit Mode | 10/10 | 10/10 |
| Play Mode | 1/1 | 1/1 |
| Windows x64 build | 0 errors, 113,244,502 bytes | 0 errors, 113,244,498 bytes |
| Graphical smoke launch at 960×540 | Passed, exit 0 | Passed, exit 0 |

Both cycles used identical source inputs and independent project libraries. Regeneration preserved the scene assets within each cycle. Both launches confirmed approach, playback, field rendering and muted resume. The two opening captures matched byte for byte. The second player also passed the window layout checks at 390×844, 800×480 and 1280×720.

## Shared checks and simulation coverage

- The assembly and package audit passed, including 50 GUIDs. All nine shared checks passed. Room exploration covered 303,601 route pairs, 79 dialogue paths and 11,388 bookmark reloads.
- The separate headless M17 comparison passed 1,895 rows and 81 strict frames across six scenarios. A temporary file lock interrupted fixture preparation. Replaying the captured fixture succeeded on retry.
- [Phase 2 coverage gaps](Phase2.md#remaining-scope) remain open. The [five-player trial](Trial.md) is pending. Window checks do not establish physical touch usability or subjective audio quality.

Follow the [Windows build guide](README.md) to reproduce the checks. Evidence stays local under `Unity/Artifacts/85af08e7/`. Each numbered folder contains the test XML, logs, screenshots and player. The verified second executable is `2/Player/Rose.exe`. The reports below describe earlier revisions.

# Phase 1 · Field Rec Room · Local verification

**Base** `ff630bbbd91a42c7d0c803d18c6d9d687fdbec87` on `codex/m19-rec-room`. This is a local working-tree build. Its input hashes identify the playable revision. Evidence stays in the ignored `Unity/Artifacts/916aa167/` directory. No browser changes, integration, remote operations or Phase 2 work.

[Player](Artifacts/916aa167/Play/Rose.exe) · [Fresh take](Artifacts/916aa167/Fresh-trial.lnk) · [Windows ZIP](Artifacts/916aa167/The-Sick-Rose-Phase-1-Win64.zip) · [Trial sheet](Trial.md) · [Opening](Artifacts/916aa167/2/room.png) · [Phone-shaped window](Artifacts/916aa167/390x844/room.png) · [Sound sample](Artifacts/916aa167/foley.wav)

## Page 12 review

The Game Design and Technical Design proposals, the earlier M19 verification and the five-player plan set the scope. The creator preferred M16's look and gameplay. This revision uses the existing 2D Field artwork, free walking, click and drag steering, and a single speaker panel. The generated M19 room geometry remains available in the Editor. The passage is still a captioned departure and return. The [architecture notes](Architecture.md) list the art sources and save boundaries.

| Beat | What the player can do | Evidence |
| --- | --- | --- |
| Help Palmer | Walk or click to approach. Ask about the tape or hold the battery cover. The lid changes when secured. | [Recorder](Artifacts/916aa167/2/recording.png) |
| Witness the fault | Leave the tape running or stop early. Norris braces the switch. The two clicks and admission can only play back on a full take. | [Lamp](Artifacts/916aa167/2/switch.png) |
| Promise or decline | Answer Palmer, then take Garry's call. A full take allows three replies. The cue screen identifies the audience and recalls a promise if given. Back comes first. | [Call](Artifacts/916aa167/2/call.png) · [Confirmation](Artifacts/916aa167/2/confirm.png) |
| Leave and return | Hang up at the intercom and separately choose the door. The affected person speaks first. Palmer responds differently when a promise was broken. Reporting only the fault leads to a signed tag. | [Return](Artifacts/916aa167/2/palmer.png) · [Tag](Artifacts/916aa167/2/tag.png) |
| Give Norris the line | See the handoff, return for a barehanded retry and take or leave the glove. | [Handset](Artifacts/916aa167/2/handset.png) · [Offer](Artifacts/916aa167/2/offer.png) · [Glove](Artifacts/916aa167/2/glove.png) |

## Verification

Run the commands in [README](README.md) with Unity 6000.7.0f1 on Windows. Local package inputs and the installed Editor were used. The runtime has no online dependency. The audit passed the assembly boundaries, package pins and 46 GUIDs. All nine standalone checks passed, including a common walking script driven by the production step accumulator at 5, 30, 60 and 120 fps. Actual device frame rates remain unmeasured.

| Clean cycle | Input files | Repeat generation | Edit Mode | Play Mode | Windows x64 Mono | Player |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 85 | Stable | 10/10 | 1/1 | Strict, zero errors | Exit 0 |
| 2 | 85 | Stable | 10/10 | 1/1 | Strict, zero errors | Exit 0 |

All 14 corresponding 960 × 540 captures matched byte for byte. Each smoke player walked to Palmer in real time, interrupted a pending choice and advanced the remaining paths in accelerated ticks. Both exercised backing out of playback, a broken promise, a muted glove replay through a temporary PlayerPrefs key, and a stopped tape with a signed tag. Additional Windows launches at 390 × 844, 800 × 480 and 1280 × 720 passed the same checks and caption bounds. The Direct3D 12 log reported an unsuccessful info queue query (0x80004002). The first 1280 × 720 check also logged a Mono thread abort warning during shutdown after both success markers. Rendering, frame capture and exits succeeded.

[Extra validation](Artifacts/916aa167/extra.txt) reached all four interaction spots from each of 551 walkable cells. The 2,204 routes included 38,032 legal steps with a maximum length of 44. Dialogue exploration covered 79 complete paths with at most one return from tape confirmation. It checked 11,388 position and state reloads, including manual steps and the battery cover. The first harness is preserved as `RecRoomValidation.cs` in the run folder.

**Repeatable coverage.** The [extended check](Tools/ExploreRoom.cs) runs with `./Unity/Tools/Test.ps1 -ExploreRoom` outside the Editor. Its [results](Artifacts/916aa167/explore.txt) cover all 303,601 ordered pairs of open cells, including staying put. All 5,655,470 steps were legal. Every path matched an independently computed minimum tick count, with a longest route of 47. The same 79 dialogue paths and 11,388 reloads passed. This optional coverage and the report were added after packaging. The 85 [project inputs](Artifacts/916aa167/2/inputs.txt) remain unchanged.

**Interactive review.** In a separate 1152 × 656 trial session, I muted the player, held the cover with the pointer, recorded the fault, promised privacy and answered via CALL. Pressing 1 twice cued and backed out. Clicking Cue and pressing 2 played the tape. Hanging up at the wall and returning through the door elicited Palmer’s broken-promise line and turn away. Tested pause, large text, reduced motion and low volume. The trial closed with exit 0. An earlier Field iteration also completed the handset route with actual pointer and keyboard input, including drag, Tab, Esc and clicking the glove. The final automated checks repeat that branch.

Two locally rendered audio mixes were auditioned. The attached WAV is a 16-second listening sequence rendered offline from the selected generator. It includes the step, tape motor, switch, intercom and playback motif. Spoken lines are captioned. Physical touch, sound quality on other speakers and timing by independent first-time players remain unverified.

## Packaged player

The ZIP contains 192 runtime files from clean cycle 2 plus README.txt. All file hashes matched on extraction. The extracted player [ran at 1280 × 720](Artifacts/916aa167/UnpackedTest/launch.log), completed every smoke marker, reproduced all 14 corresponding frames and exited 0. The Mono shutdown warning did not recur. The local Fresh-trial shortcut points to the extracted player with `-roseTrial`. It stays outside the ZIP.

ZIP SHA-256 `4833A809C3C2B2323733DDB91E0FA5E6B1958CAE300DBB722D7EF452EB1DA767`

A [local source snapshot](Artifacts/916aa167/Source/) preserves the project seed, tools and notes alongside the evidence. The original M19 and previous Field ZIP hashes still match the earlier reports.

**Trial gate.** None of the developer or automated checks counts as a human trial. The goals of 4/5 unaided replies, 3/5 personal reasons and 4/5 causal explanations are still pending. Remain in the one-room rehearsal.


## Previous local reports

# Phase 1 Field revision on ff630bb

Local run b41c386d under Unity/Artifacts. The ZIP hash is A81C6C584A5D73791BF83688F7F968F92080E727F53634F01E74BCC0C9FBDC7C.

Audit passed 33 GUIDs and assembly and package checks. Verify passed all six standalone groups. Both clean imports passed repeat generation, 7 Edit Mode and 1 Play Mode tests each, strict Windows x64 Mono builds and standalone launches. Each player validated the art dimensions and walked to Palmer in real time before advancing the broadcast and muted save/reload glove paths with accelerated commands. Opening captures were inspected at 960 by 540. Package checked the two input lists and archived runtime files. Earlier 022af18a and fc3d7815 runs stopped on input changes and are excluded.

GDD page 12 review. The playable sequence covers Palmer’s recording, the switch failure, privacy decision, three replies when captured, departure and the affected person initiating the return. The early stop now clears REC and removes playback. The glove can be taken or left. The Field art and click movement follow player preference. Movement remains within the front aisle and the passage is captioned. Gestures are simple sprite poses and props. The scene waits for player choices and has no verified five-minute duration.

The README trial sheet remains blank. The 4/5 unaided reply, 3/5 personal reason and 4/5 causal recall gates are unmeasured. No subjective audio, manual input, phone or performance signoff for this revision. Remain in Phase 1.

# M19 Rec Room · local evidence

Base 39dcad103d53cf30e9a048f5e10634b69d881e2c. Run 1519be5e under Unity/Artifacts. The ZIP lists the base and source hashes because packaging preceded the local commit.

PowerShell 7 from the worktree root

    Unity/Tools/Audit.ps1
    Unity/Tools/Verify.ps1
    Unity/Tools/Package.ps1 -Run 1519be5e
    git diff --check
    git diff 39dcad103d53cf30e9a048f5e10634b69d881e2c HEAD -- . ':(exclude)Unity/**'

Audit passed with 29 GUIDs. Verify runs Test.ps1 with the bundled Mono compiler. All six groups passed. Each clean project passed repeat-generation hashes, seven Edit Mode tests and one Play Mode test. Both strict Windows x64 Mono builds succeeded with zero reported errors. Both players completed broadcast and muted handset paths including replay from a temporary PlayerPrefs key. The 960x540 opening captures matched byte for byte. Inspected the scene visually. Separate interactive check used Space, clicked Ask about tape, exited, resumed at Palmer in the other build and reset the test take with Space and R twice.

The first import failed writing temporary assets. Retried with fewer workers. Hidden launches timed out and the early capture caught startup fade. Final verification launches visibly and waits through startup. Do not minimize the player during smoke tests.

Package verified 191 runtime files. ZIP SHA-256 B1F0B1444759A14F9BAA16CD7D832956AC423A25138ED633700526BD7ABBC32A.

Physical touch, phone layouts, subjective audio, performance and five human trials remain unverified. See README for the trial protocol.
# M18 local verification · 21 December 2026

## Revision and scope

Ran on Windows in a new sibling worktree. M17 remains the fallback. No browser build or browser test results are claimed for this pass. Both supplied DOCX proposals were read before NOW.md, AGENTS.md and notes/chatgpt.md at the pinned revision.

```powershell
git ls-remote origin refs/heads/codex/m17-open-stride refs/heads/codex/m18-unity-preparation
git fetch --no-tags origin refs/heads/codex/m17-open-stride
git rev-parse FETCH_HEAD
git merge-base --is-ancestor 295ae285107cbbbb3c379f203ecebcdcdcee5a43 c82f6cf1c7b0013d400a42362a61362108bc55d3
git worktree add -b codex/m18-unity-preparation ../TheThing-m18 c82f6cf1c7b0013d400a42362a61362108bc55d3
Set-Location ../TheThing-m18
git diff --exit-code c82f6cf1c7b0013d400a42362a61362108bc55d3 -- . ':(exclude)Unity'
git status --porcelain --untracked-files=all -- . ':(exclude)Unity'
```

Remote and fetched M17 matched exactly. The remote query returned no M18 ref. Ancestry and outside-Unity diff exited 0. No outside paths appeared in M18 status. The other worktrees were left in place.

## Host findings

- Unity Hub 4.0.4.65535. Unity.exe product version 6000.7.0f1_ea2b73bb28cf. The standalone licensing client reported no license with --showEntitlements. The running Editor connected to Hub and identified Unity Personal. No manual activation or license change was performed.
- Windows x64 Mono development and release variations installed. No Windows IL2CPP variation observed. The target used here is StandaloneWindows64 Mono.
- `dotnet --list-sdks` returned no system SDK. `dotnet --list-runtimes` showed .NET and Windows Desktop 8.0.20 and 9.0.23. Editor Data/DotNetSdk/dotnet.exe reported 10.0.303. System PATH had no csc, mcs, mono or msbuild. Editor Mono 6.13.0 and Roslyn csc 3.7.0 compiled the standalone tests as C# 8.
- Direct pins include URP 17.7.0, Input System 6.7.0 and Test Framework 1.9.0. The installed framework command-line parser was checked for runTests, testPlatform, assemblyNames and testResults. The package is available for future input wiring. The empty scene uses lifecycle callbacks and the controls adapter. No physical input mapping, touch or accessibility UI is claimed.
- The initial long-path import reported shader import failures. A PowerShell marker check also used incorrect positional arguments. Both were corrected. The runs below used isolated short temporary paths and explicit marker parameters. No earlier attempt counted.

## Commands and evidence

```powershell
./Unity/Tools/Audit.ps1
./Unity/Tools/Test.ps1
./Unity/Tools/Verify.ps1
./Unity/Tools/Package.ps1 -Run 1891b0ab
```

Verify invokes Test before opening Unity. Audit passed the assembly dependency checks, 28 GUID checks and direct pins. Standalone passed Input, Audio, Presentation, Topics and Save. The two clean imports used identical sets of 50 files matching the source seed. The SHA-256 of each inputs.txt was `652FFFDC5E037947B02C6687A249DC9532F9C7FBF695FC3536BE3B53062E6095`.

The local evidence root is `Unity/Artifacts/1891b0ab`. The two numbered folders contain results.txt with actual arguments and exit codes, generate.log, repeat.log, EditMode.xml, PlayMode.xml, test logs, build.log, launch.log, an editable Project and the player. These files are local and ignored by Git. Recreate them with Verify on another machine and use its new run ID for Package. Package excludes Unity diagnostic backups and checks every archived runtime file against the second player.

| Check | Clean copy 1 | Clean copy 2 |
| --- | --- | --- |
| Generate and verify again | Pass, unchanged assets | Pass, unchanged assets |
| Edit Mode | 6/6 | 6/6 |
| Play Mode | 1/1 | 1/1 |
| Windows x64 Mono | Succeeded, zero errors | Succeeded, zero errors |
| Standalone frame | Direct3D 12, exit 0 | Direct3D 12, exit 0 |

The build reports recorded 105,202,528 and 105,202,536 bytes respectively. The smoke test ran on an NVIDIA GeForce RTX 5050 Laptop GPU. This checks startup and frame completion only. It does not measure legibility, frame rate, subjective audio, physical touch, campaign behavior or parity. No Editor test assembly or NUnit dependency belongs in the runtime package. Independent generation can issue different asset GUIDs across clean projects. The guarantee here is stable regeneration within each project and equivalent behavior across two builds.

## Continuation

> Codex, as Unity owner, resume M18 in the local TheThing-m18 worktree on codex/m18-unity-preparation. Read Unity/README.md, Architecture.md and Verification.md. Confirm M17 ancestry and an empty diff outside Unity/. Preserve the two verified players. Use Audit, Test and Verify for any changes and package only a passing new run. Stop at Phase 0 unless I explicitly authorize the Rec Room. No agents, legacy Python, browser changes, merges or pushes.
