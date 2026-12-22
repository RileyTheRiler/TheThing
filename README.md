# The Sick Rose

An Antarctic survival thriller set at U.S. Outpost 31 in 1982. In the playable Rec Room rehearsal, a recording can settle a dispute or break a promise. Who hears it changes what happens when you return.

**[Unity is the main project](Unity/Project/)** · [Current work](NOW.md) · [Contributor instructions](AGENTS.md)

Use the `main` branch of `RileyTheRiler/TheThing`. The source project targets **Unity 6000.7.0f1** with Windows x64 Mono. The C# simulation is being extended alongside the playable scene. [Phase 2](Unity/Phase2.md) tracks which commands and outcomes match the earlier game.

## Build and play on Windows

1. Install the [pinned Editor](Unity/Project/ProjectSettings/ProjectVersion.txt) with Windows x64 Mono support. Start Unity Hub with an active license. Use PowerShell 7 on a desktop with a working GPU.
2. From the repository root, run the following commands. The verification script generates the scene from the checked-in project in two clean copies, runs the Editor tests, builds the player and smoke-tests it.

```powershell
./Unity/Tools/Audit.ps1
./Unity/Tools/Verify.ps1
```

3. Use the run ID printed by the script. Launch `Unity/Artifacts/<run>/2/Player/Rose.exe` to play. To inspect the generated scene in Unity Hub, open a short local copy of `Unity/Artifacts/<run>/2/Project`. Keep the source tree free of generated files.

Walk with WASD, the arrow keys or a click. Select a person or device to interact. Space pauses and Esc backs out. See the [controls, packaging and verification guide](Unity/README.md).

## Check the C# sources on any supported desktop

With PowerShell 7, run these checks without launching the Editor.

```powershell
pwsh -File ./Unity/Tools/Audit.ps1
pwsh -File ./Unity/Tools/Test.ps1 -Portable -ExploreRoom
```

They check assembly boundaries, package versions, asset IDs, simulation, saves, movement and dialogue. A Windows player build requires the separate verification run above.

## Project map

| Location | Purpose |
| --- | --- |
| [Unity/Project/Assets/Rose](Unity/Project/Assets/Rose/) | Runtime C#, Editor generation and Unity tests |
| [Unity/Tools](Unity/Tools/) | Audits, C# checks, Windows build and packaging |
| [Unity/Reference](Unity/Reference/) | Development-only replay comparisons against a pinned revision |
| [Reference/HTML](Reference/HTML/) | Standalone historical browser game and its tests |

The [HTML snapshot before the move](https://github.com/RileyTheRiler/TheThing/tree/html-reference-pre-unity) is preserved on GitHub. Browser tapes stay in the browser. The older Python prototype is archived.
