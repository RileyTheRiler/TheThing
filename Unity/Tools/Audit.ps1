$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$assets = Join-Path $root 'Project/Assets'
$expected = @{
    Public = @()
    Simulation = @('Rose.Public')
    Persistence = @('Rose.Simulation')
    Presentation = @('Rose.Public')
    Shell = @('Rose.Presentation','Rose.Public','Rose.Simulation')
}
foreach ($name in $expected.Keys) {
    $dir = "$assets/Rose/$name"
    $def = Get-Content "$dir/Rose.$name.asmdef" -Raw | ConvertFrom-Json
    if ($def.name -ne "Rose.$name" -or $def.autoReferenced -or
        ($name -ne 'Shell' -and !$def.noEngineReferences) -or
        ($def.references -join ',') -ne ($expected[$name] -join ',')) {
        throw "Unexpected assembly boundary in $name"
    }
    $blocked = switch ($name) {
        'Simulation' { 'UnityEngine|UnityEditor|System\.(IO|Net|Random)|DateTime|Stopwatch|Environment\.|Guid\.NewGuid' }
        'Public' { 'UnityEngine|UnityEditor|Rose\.(Simulation|Persistence)|System\.(IO|Net)' }
        'Persistence' { 'UnityEngine|UnityEditor|System\.Net' }
        Shell { 'Rose\.Persistence|System\.(Random|Net)' }
        default { 'Rose\.(Simulation|Persistence)|System\.(Random|Net)' }
    }
    if (Get-ChildItem $dir -File -Recurse -Filter *.cs | Select-String -Pattern $blocked) {
        throw "Forbidden dependency in $name"
    }
}
foreach ($name in 'EditTests','PlayTests') {
    $def = Get-Content "$assets/Rose/$name/Rose.$name.asmdef" -Raw | ConvertFrom-Json
    if ($def.optionalUnityReferences -notcontains 'TestAssemblies') { throw "Untagged tests $name" }
}
$guids = @{}
Get-ChildItem $assets -Recurse | Where-Object Extension -ne '.meta' | ForEach-Object {
    $path = $_.FullName
    $line = Select-String -LiteralPath "$path.meta" -Pattern '^guid: ([a-f0-9]{32})$'
    if (!$line -or $guids.ContainsKey($line.Line)) { throw "Invalid or duplicate GUID for $path" }
    $guids[$line.Line] = $path
}
$deps = (Get-Content "$root/Project/Packages/manifest.json" -Raw | ConvertFrom-Json).dependencies
$lock = (Get-Content "$root/Project/Packages/packages-lock.json" -Raw | ConvertFrom-Json).dependencies
foreach ($dep in $deps.PSObject.Properties) {
    if ($lock.($dep.Name).version -ne $dep.Value) { throw "Unpinned package $($dep.Name)" }
}
Write-Host "PASS assembly boundaries, test isolation, $($guids.Count) GUIDs and package pins"
