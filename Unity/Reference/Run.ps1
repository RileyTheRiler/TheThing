param(
    [switch]$Capture,
    [string]$Mono = 'C:/Program Files/Unity/Hub/Editor/6000.7.0f1/Editor/Data/MonoBleedingEdge'
)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    $out='Artifacts/Reference'
    New-Item -ItemType Directory -Force $out | Out-Null
    $pin='3FE7A140C23B9EA7D51E6A59FDDDB22379F1E35EEE652D075436B9CB87F0A9DA'
    if ($Capture) {
        node Reference/capture.mjs $pin
        if ($LASTEXITCODE) {throw 'capture failed'}
    }
    $hash=(Get-FileHash "$out/m17.json").Hash
    if ($hash -ne $pin) {
        throw "Trace drift $hash"
    }
    node Reference/check.mjs --prepare
    if ($LASTEXITCODE) {throw 'fixture preparation failed'}
    function Invoke-ReferenceTool {
        & "$mono/bin/mono.exe" @args
        if ($LASTEXITCODE) {throw 'reference failed'}
    }
    $csc="$mono/lib/mono/4.5/csc.exe"
    foreach ($name in 'Public','Simulation') {
        $files=@((Get-ChildItem "Project/Assets/Rose/$name/*.cs").FullName)
        $refs=@(if ($name -eq 'Simulation') {"/r:$out/Rose.Public.dll"})
        Invoke-ReferenceTool $csc /nologo /warnaserror /target:library "/out:$out/Rose.$name.dll" @refs @files
    }
    Invoke-ReferenceTool $csc /nologo /warnaserror /r:System.Web.Extensions.dll "/r:$out/Rose.Public.dll" "/r:$out/Rose.Simulation.dll" "/out:$out/Runner.exe" Reference/Runner.cs Reference/Nights.cs Reference/Witness.cs
    Invoke-ReferenceTool "$out/Runner.exe" "$out/expected.txt"
    node Reference/check.mjs
    if ($LASTEXITCODE) {throw 'trace failed'}
} finally { Pop-Location }
