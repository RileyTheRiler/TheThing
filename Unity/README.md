# The Sick Rose · Rec Room · Field view

Extract the entire Windows ZIP and open **Rose.exe**. MacReady wears orange. The Windows player remembers its own take and settings locally. The original M19 player keeps its separate save.

| Action | Controls |
| --- | --- |
| Walk | WASD, arrows, click the floor or drag from the orange coat. Release to stop steering. |
| Interact | Click a person or device, choose a line, or press its number. E takes the opening favor or a sole action. Tab moves focus and Enter chooses. |
| Cancel | Walk to interrupt an approach. Esc stops a route, backs out of tape confirmation or opens pause. |
| Pause | Space or the pause button. Losing focus or rotating the layout pauses until explicit resume. |
| Preferences | M mutes. While paused, use V for reduced motion, L for larger text and B for lower volume. |
| New take | Pause, choose New take, then confirm. Press Esc to keep the current take. Alt+F4 closes the player. |

## Survival chapter

Run `.\Rose.exe -roseStorm` for the opening of the survival game, planned to last about half an hour. MacReady has four hours before supper, one storm night and one breakfast. The chapter keeps its own save. The Rec Room, the Classic watch and Palmer's night don't change.

- **Before supper** walk between ten rooms, talk to the crew and look at anything marked `?`. Talking and looking are free. Work takes an hour.
- **Supper and the blackout** decide who eats, then who comes outside with you, who minds the engine, who sits in the hall and who sleeps. People can refuse.
- **Outside** every step costs warmth, and the bag holds a few things. The rope is the way home.
- **In the morning** count what's left and compare accounts. A medical kit treats somebody or pays for one blood test.
- **At breakfast** accuse someone, test someone or tell the crew you don't know. The last page says what really happened.

Number keys choose, **Tab** moves, **Enter** confirms, **C** opens the casebook, **Esc** pauses. The player saves after every choice. Each new game draws a different secret. This mode has no sound yet.

## Classic watch

The development watch runs separately from the Field rehearsal. In PowerShell, open the extracted player folder and run `.\Rose.exe -roseClassic`. Launching `Rose.exe` without the flag still opens the Rec Room.

- Choose an offered action by clicking it, pressing its number, or using Tab and Enter. Left and right change action pages. Each accepted action advances one turn.
- Look for **Observe Garry** or **Question Garry** when offered. A quiet observation can coincide with a station report. Only discoveries enter the journal.
- Press **J** to pause and read evidence. The first turn on an entry tells when it happened. **Noted** gives the turn when MacReady learned about it. Use the arrows to browse, Esc to return to pause, or Space to resume.
- The player saves after each action. If an older Classic save is incompatible, the watch opens as a guest. Even restarting the guest watch leaves that save intact.

### Blackout

Run `.\Rose.exe -roseClassic -roseBlackout` for a temporary watch that leaves your saves alone. Pick **STORE** on the map, walk to Storage and take a drum. Carry it to **GEN**. Pouring fuel and restarting the generator are separate actions. A restart can fail and leave the option available for another try.

Use **M** to switch between the watch and the map. The map shows the latest station reports. Open **J** for the full journal, including messages that arrived together. When power is out a nearby crew member can bring word in person. If nobody was there, the crew may discover a death at the next head count.

## Five-player trial · pending

Use the [facilitator sheet](Trial.md). Run `Rose.exe -roseTrial` once per participant. Each launch starts fresh and leaves personal takes alone. Let each first-time player discover the controls unaided. Keep the walkthrough and package notes out of sight. No telemetry or automatic scoring.

<details>
<summary>Developer walkthrough after the trial</summary>

1. Hold the cover, start the tape, keep rolling and promise privacy. Cue the tape, back out, then let Norris answer. Step outside, return, watch the test and take the glove.
2. Repeat with the same promise and play the tape to Garry. Return to Palmer. Compare declining the promise on another run.
3. Stop the tape early or test the lamp immediately. The switch is absent from the take. Report the fault and help with the tag on return.
</details>

## Reproduce on Windows x64

Use PowerShell 7 from the repository root on the main branch. Start Unity Hub with an active license. The pinned Windows Editor is 6000.7.0f1 (ea2b73bb28cf) with Windows x64 Mono support. Pass `-Editor 'D:\...\Editor'` for a nonstandard installation. The Editor directory contains Unity.exe. Keep TEMP short, with space for a clean Library, shader cache and two complete players. Use an interactive desktop with a working GPU.

```powershell
./Unity/Tools/Audit.ps1
./Unity/Tools/Test.ps1
./Unity/Tools/Verify.ps1
```

Test compiles four separate DLLs and runs eleven shared checks using Unity's bundled Mono and C# compiler. It needs no Editor session, SDK restore or test service. For the optional all-pairs walk and dialogue check, run `./Unity/Tools/Test.ps1 -ExploreRoom`. It verifies distances, corners, manual steps, outcomes and bookmark reloads without starting Unity. Verify runs all eleven shared checks by default. It prints an evidence directory under `Unity/Artifacts/<run>`. Each numbered pass starts with just Assets, Packages and ProjectSettings from Project. Inputs are hashed and compared before the second import. Each pass gets an independent Library in a short temporary directory. Machine-wide Unity caches may be warm.

1. Generate the Rec Room prefab and scene twice with `Rose.Editor.Preparation.Generate`. A second call validates the existing scene and refuses to replace it. Compare generated asset hashes. Check all direct package versions against the resolved lock.
2. Run `-runTests -testPlatform EditMode` and `PlayMode` separately. The installed framework supports `-assemblyNames` and `-testResults`. Leave `-quit` off these two calls. Check exit status, XML and every expected test name. Expect 12 Edit Mode tests including `ClassicSession` and `StationReports` and one Play Mode test.
3. Build with `-executeMethod Rose.Editor.Preparation.Build -quit`. The ROSE_PLAYER variable points to a new folder. Require a successful Windows x64 strict clean build report with zero errors.
4. Launch the standalone player with `-roseSmoke` and graphics enabled. Wait through the end of a frame, verify the orthographic camera, pipeline and graphics device, then check the approach, three reply paths, muted restore and screenshots. Require all markers including `ROSE_BLACKOUT_OK`, `ROSE_STATION_REPORTS_OK` and `ROSE_JOURNAL_OK`, then exit 0. Check the `blackout`, `refuel`, `cold-warning` and `runner` captures at each size. Normal launches stay open.
5. Keep the editable generated Project, complete Player folder, input hashes, test XML and logs per cycle. The script removes only its successful scratch Library. Failed runs retain their diagnostics. Always start a fresh run after changing inputs.

Use a short local copy of a successful generated Project to explore in Hub. The source Project is a generation seed. Opening it directly may add settings or caches. Keep generated work separate. Treat logs as local because Unity can include paths, account and machine details. Never distribute logs, developer fixtures, backups or licensing data with a player.

For additional viewport evidence, use the completed run ID from Verify. CheckLayout runs the Windows player in a separate window. It does not emulate a phone or test physical touch. Each size writes its own images and log.

```powershell
$run = '<run>'
./Unity/Tools/CheckLayout.ps1 -Run $run -Size 390x844
./Unity/Tools/CheckLayout.ps1 -Run $run -Size 800x480
./Unity/Tools/CheckLayout.ps1 -Run $run -Size 1280x720
./Unity/Tools/Package.ps1 -Run $run
```

## Source map

| Path | Responsibility |
| --- | --- |
| Project/Assets/Rose/Public | Immutable view, event, intent submission and session contracts |
| Simulation | Headless rehearsal, walk grid, Classic simulation and live session |
| Presentation | Fixed-step clock, procedural sound, bindings and output preferences |
| Persistence | Offline checkpoint encoding, validation and backup rotation |
| Shell | Field graphics, Classic watch, journal, controls, audio and smoke checks |
| Editor | Scene, URP assets, build settings and player generation |
| EditTests and PlayTests | Editor contracts and runtime smoke test |
| Project/Packages | Direct pins and Editor-resolved lock |
| Tools | Build orchestration and independent command-line checks |

See [Architecture](Architecture.md) for phase boundaries and [Verification](Verification.md) for local evidence.
