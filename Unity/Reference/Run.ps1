param([switch]$Capture)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    $out='Artifacts/Reference'
    New-Item -ItemType Directory -Force $out | Out-Null
    $pin='F0A8D76892CE3983860539C5F70A9AB64CDB32FAB9BDDDECCAA18A75097291C2'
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
    $mono='C:/Program Files/Unity/Hub/Editor/6000.7.0f1/Editor/Data/MonoBleedingEdge'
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
    Invoke-ReferenceTool $csc /nologo /warnaserror /r:System.Web.Extensions.dll "/r:$out/Rose.Simulation.dll" "/out:$out/Runner.exe" Reference/Runner.cs
    Invoke-ReferenceTool "$out/Runner.exe" "$out/expected.txt"
    node Reference/check.mjs
    if ($LASTEXITCODE) {throw 'trace failed'}
} finally { Pop-Location }
