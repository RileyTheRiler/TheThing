param(
    [string]$Editor = 'C:\Program Files\Unity\Hub\Editor\6000.7.0f1\Editor',
    [switch]$ExploreRoom,
    [switch]$Portable
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$assets = "$root/Project/Assets/Rose"

# PowerShell 7 can run the same checks in memory without an Editor or a license.
# Verify.ps1 still uses Unity's Mono compiler and separate assemblies on Windows.
if ($Portable) {
    $sources = foreach ($name in 'Public','Simulation','Presentation','Persistence') {
        (Get-ChildItem "$assets/$name" -Filter *.cs -Recurse).FullName
    }
    $sources += "$assets/EditTests/Checks.cs", "$PSScriptRoot/Standalone.cs"
    if ($ExploreRoom) { $sources += "$PSScriptRoot/ExploreRoom.cs" }
    Add-Type -Path $sources -CompilerOptions '/langversion:8','/warnaserror','/optimize+'
    [Standalone]::Main()
    if ($ExploreRoom) { [ExploreRoom]::Main() }
    return
}

$work = Join-Path ([IO.Path]::GetTempPath()) ("rose-" + [guid]::NewGuid())
New-Item -ItemType Directory $work | Out-Null
$mono = "$Editor/Data/MonoBleedingEdge"
function Invoke-MonoTool {
    & "$mono/bin/mono.exe" @args
    if ($LASTEXITCODE) { throw "Mono exit $LASTEXITCODE" }
}
function Compile-Rose([string]$name, [string[]]$refs) {
    $files = @((Get-ChildItem "$assets/$name" -Filter *.cs -Recurse).FullName)
    $links = @($refs | ForEach-Object { "/reference:$work/Rose.$_.dll" })
    Invoke-MonoTool "$mono/lib/mono/4.5/csc.exe" /nologo /langversion:8 /warnaserror /target:library "/out:$work/Rose.$name.dll" @links @files
}
Invoke-MonoTool "$mono/lib/mono/4.5/csc.exe" -version
Compile-Rose Public @()
Compile-Rose Simulation @('Public')
Compile-Rose Presentation @('Public')
Compile-Rose Persistence @('Simulation')
$refs = Get-ChildItem $work -Filter *.dll | ForEach-Object { "/reference:$($_.FullName)" }
Invoke-MonoTool "$mono/lib/mono/4.5/csc.exe" /nologo /langversion:8 /warnaserror "/out:$work/Checks.exe" @refs "$assets/EditTests/Checks.cs" "$PSScriptRoot/Standalone.cs"
Invoke-MonoTool "$work/Checks.exe"
if ($ExploreRoom) {
    Invoke-MonoTool "$mono/lib/mono/4.5/csc.exe" /nologo /langversion:8 /warnaserror /optimize+ "/out:$work/ExploreRoom.exe" @refs "$PSScriptRoot/ExploreRoom.cs"
    Invoke-MonoTool "$work/ExploreRoom.exe"
}
