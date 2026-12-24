param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{8}$')][string]$Run,
    [ValidateSet('390x844','800x480','1280x720')][string]$Size='390x844'
)
$ErrorActionPreference = 'Stop'
$root = Join-Path (Split-Path $PSScriptRoot) "Artifacts/$Run"
$dir = Join-Path $root "2"
$player = Join-Path $dir 'Player/Rose.exe'
if (!(Test-Path $player) -or !(Select-String -Path "$dir/launch.log" -SimpleMatch -Pattern 'ROSE_ROOM_FRAME_OK')) {
    throw 'Require a successful clean build and player launch'
}
$view = Join-Path $root $Size
if (Test-Path $view) { throw "Evidence exists at $view" }
$width,$height = $Size.Split('x')
$names = 'room','route','aisle','handset','recording','switch','call','confirm','palmer','rewind','offer','glove','tag','pause'
foreach ($name in $names) {
    if (Test-Path "$dir/Player/$name.png") { throw "Found existing $name capture" }
}
New-Item $view -ItemType Directory | Out-Null
& $player -roseSmoke -screen-fullscreen 0 -screen-width $width -screen-height $height -logFile "$view/launch.log" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Launch failed, see $view" }
foreach ($name in $names) {
    Move-Item -LiteralPath "$dir/Player/$name.png" -Destination "$view/$name.png"
}
foreach ($marker in "ROSE_FIELD_OK $Size",'ROSE_BLACKOUT_OK','ROSE_STATION_REPORTS_OK','ROSE_JOURNAL_OK') {
    if (!(Select-String -Path "$view/launch.log" -SimpleMatch -Pattern $marker)) { throw "Missing $marker in $view" }
}
if (Select-String -Path "$view/launch.log" -Pattern 'ROSE_FAILED|ROSE_CAPTION_OVERFLOW|Exception:') {
    throw "Check viewport size or captions in $view/launch.log"
}
Write-Host "PASS $Size in $view"
