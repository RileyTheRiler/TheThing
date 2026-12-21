param([Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{8}$')][string]$Run)
$ErrorActionPreference = 'Stop'
$root = Join-Path (Split-Path $PSScriptRoot) "Artifacts/$Run"
foreach ($i in 1,2) {
    $dir = "$root/$i"
    $results = Get-Content "$dir/results.txt"
    foreach ($stage in 'generate','repeat','EditMode','PlayMode','build','launch') {
        if (!($results -match "^$stage exit=0 ")) { throw "Missing $stage success in $dir" }
    }
    if (!(Select-String -Path "$dir/launch.log" -Pattern '^ROSE_ROOM_FRAME_OK 6000\.7\.0f1 ')) {
        throw 'Missing player smoke marker'
    }
}
if (Compare-Object (Get-Content "$root/1/inputs.txt") (Get-Content "$root/2/inputs.txt")) {
    throw 'Clean input hashes differ'
}
$base = (Get-Content "$root/base.txt" -Raw).Trim()
$source = (Resolve-Path "$root/2/Player").Path
$zip = "$root/The-Sick-Rose-Phase-1-Win64.zip"
$info = @"
THE SICK ROSE   /   REC ROOM   /   WINDOWS X64
M19 local source on M18 base $base
Unity 6000.7.0f1   /   URP 3D Forward   /   Mono

Extract the entire archive and open Rose.exe.
A/D walk, 1-3 or tap to approach and act. Space pauses. Alt+F4 exits.
Pause and choose New take twice to restart.
Try giving Norris the handset. Leave and come back. Replay and broadcast after promising privacy.
This rehearsal uses one aisle and a captioned passage. Touch hardware and human timing remain untested.
To repeat the automated check run .\Rose.exe -roseSmoke -logFile smoke.log
Look for ROSE_ROOM_FRAME_OK and exit code 0.

Project input SHA-256 hashes
$(Get-Content "$root/2/inputs.txt" -Raw)
"@
$files = @(Get-ChildItem $source -Recurse -File | Where-Object {
    $_.FullName -notmatch 'BackUpThisFolder|BurstDebugInformation'
})
if ($files.Name -match 'TestRunner|nunit|Rose\.(Editor|EditTests|PlayTests)|\.(pdb|log|sav|ulf|bak)$') {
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
