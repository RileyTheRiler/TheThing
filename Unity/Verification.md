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
