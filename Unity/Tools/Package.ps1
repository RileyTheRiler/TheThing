param([Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{8}$')][string]$Run)
$ErrorActionPreference = 'Stop'
$root = Join-Path (Split-Path $PSScriptRoot) "Artifacts/$Run"
foreach ($i in 1,2) {
    $dir = "$root/$i"
    $results = Get-Content "$dir/results.txt"
    foreach ($stage in 'generate','repeat','EditMode','PlayMode','build','launch') {
        if (!($results -match "^$stage exit=0 ")) { throw "Missing $stage success in $dir" }
    }
    foreach($marker in 'ROSE_APPROACH_OK','ROSE_PLAYBACK_OK','ROSE_FIELD_OK 960x540','ROSE_ROOM_FRAME_OK 6000.7.0f1',
        'ROSE_BLACKOUT_OK','ROSE_STATION_REPORTS_OK','ROSE_JOURNAL_OK') {
        if (!(Select-String -Path "$dir/launch.log" -SimpleMatch -Pattern $marker)) { throw "Missing $marker" }
    }
    if (Select-String -Path "$dir/launch.log" -Pattern 'ROSE_FAILED|ROSE_CAPTION_OVERFLOW|Exception:') {
        throw 'Playback failure'
    }
}
if (Compare-Object (Get-Content "$root/1/inputs.txt") (Get-Content "$root/2/inputs.txt")) {
    throw 'Clean input hashes differ'
}
if ((Get-FileHash "$root/1/room.png").Hash -ne (Get-FileHash "$root/2/room.png").Hash) {
    throw 'Opening captures differ'
}
$base = (Get-Content "$root/base.txt" -Raw).Trim()
$source = (Resolve-Path "$root/2/Player").Path
$zip = "$root/The-Sick-Rose-Phase-1-Win64.zip"
$info = @"
THE SICK ROSE   /   REC ROOM   /   WINDOWS X64
Field revision $Run on local base $base
Unity 6000.7.0f1   /   2D Field   /   Mono

Extract the entire archive and open Rose.exe.
Move with WASD, arrows, a click on the floor or a drag from the orange coat.
Click a choice, use its number or use Tab and Enter. Esc backs out. Space pauses. Alt+F4 exits.
M toggles sound. While paused, use B for volume, V for motion and L for text size.
Pause and confirm New take to restart. The Field profile is separate from the M19 save.
For a fresh take without gameplay saves use .\Rose.exe -roseTrial
Run .\Rose.exe -roseClassic for the watch. M opens the map and J opens the journal.
Run .\Rose.exe -roseClassic -roseBlackout to try a fuel run without changing your watch.
Take a drum from Storage to the Generator. Refuel and restart separately.
Run .\Rose.exe -roseStorm for the survival chapter. Number keys choose, C opens the casebook.
Physical touch and human timing remain untested.
To repeat the automated check run .\Rose.exe -roseSmoke -logFile smoke.log
Check for ROSE_BLACKOUT_OK, ROSE_STATION_REPORTS_OK, ROSE_JOURNAL_OK, ROSE_ROOM_FRAME_OK and exit code 0.

Project input SHA-256 hashes
$(Get-Content "$root/2/inputs.txt" -Raw)
"@
$files = @(Get-ChildItem $source -Recurse -File | Where-Object {
    $_.FullName -notmatch 'BackUpThisFolder|BurstDebugInformation'
})
if ($files.Name -match 'TestRunner|nunit|Rose\.(Editor|EditTests|PlayTests)|\.(pdb|log|sav|ulf|bak|png|wav|cs|ps1)$') {
    throw 'Unexpected development data'
}
$archive = [IO.Compression.ZipFile]::Open($zip,'Create')
try {
    foreach ($file in $files) {
        $entry = [IO.Path]::GetRelativePath($source,$file.FullName).Replace('\','/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,$entry) | Out-Null
    }
    $writer = [IO.StreamWriter]::new($archive.CreateEntry('README.txt').Open())
    try { $writer.Write($info) } finally { $writer.Dispose() }
} finally { $archive.Dispose() }

$check = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    if ($check.Entries.Count -ne ($files.Count + 1)) { throw 'Archive count mismatch' }
    foreach ($file in $files) {
        $entry = [IO.Path]::GetRelativePath($source,$file.FullName).Replace('\','/')
        $stream = $check.GetEntry($entry).Open()
        try {
            if ((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash $file.FullName).Hash) {
                throw "Archive mismatch $entry"
            }
        } finally { $stream.Dispose() }
    }
    Write-Host "Verified $($files.Count) runtime files in $zip"
} finally { $check.Dispose() }
Get-FileHash $zip | Select-Object -ExpandProperty Hash
