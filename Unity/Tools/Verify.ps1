param([string]$Editor = 'C:\Program Files\Unity\Hub\Editor\6000.7.0f1\Editor')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$unity = "$Editor/Unity.exe"
$version = (Get-Item $unity).VersionInfo.ProductVersion
if ($version -ne '6000.7.0f1_ea2b73bb28cf') { throw "Unexpected Editor $version" }
$id = [guid]::NewGuid().ToString('N').Substring(0,8)
$run = Join-Path $root "Artifacts/$id"
$scratch = Join-Path ([IO.Path]::GetTempPath()) "Unity/$id"
if ($scratch.Length -gt 60) { throw 'Set TEMP to a shorter writable path' }
New-Item $scratch -ItemType Directory | Out-Null
New-Item $run -ItemType Directory | Out-Null
Write-Host "Evidence $run"
$version | Set-Content "$run/editor-version.txt"
git -C $root rev-parse HEAD | Set-Content "$run/base.txt"
& "$PSScriptRoot/Test.ps1" -Editor $Editor | Tee-Object "$run/standalone.txt"
function Invoke-JobProcess($exe, $options, $name, $seconds) {
    $log = "$cycle/$name.log"
    $options += ' -logFile "' + $log + '"'
    if ($name -eq 'launch') {
        & $exe -roseSmoke -screen-fullscreen 0 -screen-width 960 -screen-height 540 -logFile $log | Out-Null
        $p = [pscustomobject]@{ ExitCode=$LASTEXITCODE }
    } else {
        $p = Start-Process $exe -ArgumentList $options -WindowStyle Hidden -PassThru
    if (!$p.WaitForExit($seconds * 1000)) {
        $p.Kill()
        throw "$name timed out. Inspect $log"
    }
    }
    "$name exit=$($p.ExitCode) $options" | Add-Content "$cycle/results.txt"
    if ($p.ExitCode -ne 0 -or !(Test-Path $log)) { throw "$name failed. Inspect $log" }
    if (Select-String -Path $log -Pattern 'Asset import failed|error CS\d+|Unhandled Exception|NullReferenceException|No valid Unity Editor license|Crash!!!') {
        throw "Error in $log"
    }
}
function Test-Suite($mode, $assembly, $expected) {
    $xml = "$cycle/$mode.xml"
    Invoke-JobProcess $unity "$batch -runTests -testPlatform $mode -assemblyNames Rose.$assembly -testResults ""$xml""" $mode 900
    [xml]$result = Get-Content $xml -Raw
    $cases = @($result.SelectNodes('//test-case'))
    if ($result.'test-run'.result -ne 'Passed' -or $cases.Count -ne $expected.Count) { throw "Incomplete $mode" }
    foreach ($test in $expected) {
        if (@($cases | Where-Object { $_.name -eq $test -and $_.result -eq 'Passed' }).Count -ne 1) {
            throw "$test did not pass"
        }
    }
}
function Get-Snapshot($folder) {
    Get-ChildItem $folder -File -Recurse | Sort-Object FullName | ForEach-Object {
        $_.FullName.Substring($folder.Length) + ' ' + (Get-FileHash $_.FullName).Hash
    }
}
foreach ($pass in 1,2) {
    $cycle = "$run/$pass"
    $project = Join-Path $scratch "$pass"
    New-Item $cycle -ItemType Directory | Out-Null
    $project | Set-Content "$cycle/project-path.txt"
    New-Item $project -ItemType Directory | Out-Null
    foreach ($folder in 'Assets','Packages','ProjectSettings') {
        Copy-Item "$root/Project/$folder" $project -Recurse
    }
    $inputs = Get-Snapshot $project
    $inputs | Set-Content "$cycle/inputs.txt"
    if ($pass -eq 1) { $first = $inputs }
    elseif (Compare-Object $first $inputs) { throw 'Input drift' }
    $batch = "-batchmode -job-worker-count 2 -buildTarget Win64 -projectPath ""$project"""
    foreach ($step in 'generate','repeat') {
        Invoke-JobProcess $unity "$batch -executeMethod Rose.Editor.Preparation.Generate -quit" $step 1200
        if (!(Select-String -Path "$cycle/$step.log" -SimpleMatch -Pattern 'ROSE_ROOM_SCENE_OK')) { throw 'Generation failed' }
        $assets = Get-Snapshot "$project/Assets/RecRoom"
        if ($step -eq 'generate') { $before = $assets }
        elseif (Compare-Object $before $assets) { throw 'Regeneration changed assets' }
    }
    $lock = Get-Content "$project/Packages/packages-lock.json" -Raw | ConvertFrom-Json
    $deps = (Get-Content "$project/Packages/manifest.json" -Raw | ConvertFrom-Json).dependencies
    foreach ($dep in $deps.PSObject.Properties) {
        if ($lock.dependencies.($dep.Name).version -ne $dep.Value) { throw "Package drift $($dep.Name)" }
    }
    Test-Suite EditMode EditTests @('Input','Audio','Presentation','Topics','Save','Room','Walk','Replies','Foley','ClassicSession','StationReports','RoomScene')
    Test-Suite PlayMode PlayTests @('RoomPlayer')
    $player = "$cycle/Player/Rose.exe"
    $old = $env:ROSE_PLAYER
    try {
        $env:ROSE_PLAYER = $player
        Invoke-JobProcess $unity "$batch -executeMethod Rose.Editor.Preparation.Build -quit" build 1800
    } finally { $env:ROSE_PLAYER = $old }
    if (!(Select-String -Path "$cycle/build.log" -SimpleMatch -Pattern 'ROSE_BUILD Succeeded StandaloneWindows64 errors=0')) {
        throw 'Missing successful Windows build report'
    }
    Invoke-JobProcess $player '-roseSmoke -screen-fullscreen 0 -screen-width 960 -screen-height 540' launch 120
    foreach ($marker in 'ROSE_ROOM_FRAME_OK 6000.7.0f1','ROSE_FIELD_OK 960x540','ROSE_APPROACH_OK','ROSE_PLAYBACK_OK',
        'ROSE_BLACKOUT_OK','ROSE_STATION_REPORTS_OK','ROSE_JOURNAL_OK') {
        if (!(Select-String -Path "$cycle/launch.log" -SimpleMatch -Pattern $marker)) { throw "Missing $marker" }
    }
    if (Select-String -Path "$cycle/launch.log" -Pattern 'ROSE_FAILED|ROSE_CAPTION_OVERFLOW|Exception:') {
        throw 'Playback failure'
    }
    foreach ($frame in 'room','route','aisle','handset','recording','switch','call','confirm','palmer','rewind','offer','glove','tag','pause') {
        Move-Item "$cycle/Player/$frame.png" "$cycle/$frame.png"
    }
    if ($pass -eq 2 -and (Get-FileHash "$run/1/room.png").Hash -ne (Get-FileHash "$cycle/room.png").Hash) {
        throw 'Opening captures differ'
    }
    $editable = Join-Path $cycle 'Project'
    New-Item $editable -ItemType Directory | Out-Null
    foreach ($folder in 'Assets','Packages','ProjectSettings') {
        Copy-Item "$project/$folder" $editable -Recurse
    }
    $library = Join-Path $project 'Library'
    if ((Resolve-Path -LiteralPath $library).Path -ne $library -or
        !(Get-Item -LiteralPath $library).FullName.StartsWith($scratch + '\') -or
        (Get-Item -LiteralPath $library).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw 'Unexpected Library path'
    }
    Remove-Item -LiteralPath $library -Recurse -Force
    Write-Host "PASS clean Windows x64 cycle $pass"
}
