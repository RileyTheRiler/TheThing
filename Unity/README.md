# The Sick Rose · M18 Unity preparation

The Windows player opens with the 20-second film. Press Escape, Space, Enter or click to skip. Type HELP at the blinking prompt. LOG restores the warning. STATUS checks the link. CLEAR clears the display. This is an interactive terminal shell. The M17 browser checkout remains the playable fallback until a Unity ISession implementation is connected. Use Git LFS for Assets/StreamingAssets/Opening.mp4. The -roseSmoke flag still tests the empty camera. Run the built player with -roseOpeningTest and -roseSkipTest separately to check audio output, handoff and HELP. Each exits with code zero on success.

## Reproduce on Windows x64

Use PowerShell 7 from the M18 worktree root. Start Unity Hub with an active license. The pinned Windows Editor is 6000.7.0f1 (ea2b73bb28cf) with Windows x64 Mono support. Pass `-Editor 'D:\...\Editor'` for a nonstandard installation. The Editor directory contains Unity.exe. Keep TEMP short, with space for a clean Library, shader cache and two complete players. Use an interactive desktop with a working GPU.

```powershell
./Unity/Tools/Audit.ps1
./Unity/Tools/Test.ps1
./Unity/Tools/Verify.ps1
```

Test compiles four separate DLLs and runs five shared checks using Unity's bundled Mono and C# compiler. It needs no Editor session, SDK restore or test service. Verify also runs Test. It prints an evidence directory under `Unity/Artifacts/<run>`. Each numbered pass starts with just Assets, Packages and ProjectSettings from Project. Inputs are hashed and compared before the second import. Each pass gets an independent Library in a short temporary directory. Machine-wide Unity caches may be warm.

1. Generate an empty scene twice with `Rose.Editor.Preparation.Generate`. A second call validates the existing scene and refuses to replace it. Compare generated asset hashes. Check all direct package versions against the resolved lock.
2. Run `-runTests -testPlatform EditMode` and `PlayMode` separately. The installed framework supports `-assemblyNames` and `-testResults`. Leave `-quit` off these two calls. Check exit status, XML and every expected test name.
3. Build with `-executeMethod Rose.Editor.Preparation.Build -quit`. The ROSE_PLAYER variable points to a new folder. Require a successful Windows x64 strict clean build report with zero errors.
4. Launch the standalone player with `-roseSmoke` and graphics enabled. Wait through the end of a frame, verify the orthographic camera, pipeline and graphics device, then require the success marker and exit 0. Normal launches stay open.
5. Keep the editable generated Project, complete Player folder, input hashes, test XML and logs per cycle. The script removes only its successful scratch Library. Failed runs retain their diagnostics. Always start a fresh run after changing inputs.

Use a short local copy of a successful generated Project to explore in Hub. The source Project is a generation seed. Opening it directly may add settings or caches. Keep generated work separate. Treat logs as local because Unity can include paths, account and machine details. Never distribute logs, developer fixtures, backups or licensing data with a player.

## Source map

| Path | Responsibility |
| --- | --- |
| Project/Assets/Rose/Public | Immutable view, event, intent submission and session contracts |
| Simulation | Headless checkpoint and narrative graph validation |
| Presentation | Device-independent bindings, interruption, output and accessibility preferences |
| Persistence | Offline checkpoint encoding, validation and backup rotation |
| Shell | Empty player, focus and orientation adapter, optional smoke exit |
| Editor | Scene, URP assets, build settings and player generation |
| EditTests and PlayTests | Editor contracts and runtime smoke test |
| Project/Packages | Direct pins and Editor-resolved lock |
| Tools | Build orchestration and independent command-line checks |

See [Architecture](Architecture.md) for phase boundaries and [Verification](Verification.md) for local evidence.
