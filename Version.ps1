$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$v = (Get-Content -LiteralPath .\CHACHA_VERSION -Raw).Trim()
if ($v -notmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') { throw 'Expected MAJOR.MINOR.PATCH' }
$utf = New-Object System.Text.UTF8Encoding($false)
$updates = @{}
function Set-ChachaVersionText($file, $pattern) {
    $file = (Resolve-Path -LiteralPath $file).Path
    $s = [IO.File]::ReadAllText($file)
    $re = [regex]$pattern
    if ($re.Matches($s).Count -ne 1) {throw "Expected one version field in $file"}
    $updates[$file] = $re.Replace($s, ('${1}' + $v + '"'))
}
foreach ($p in @('apps/larp','chacha-launcher/src-tauri')) {
    Set-ChachaVersionText "$p/Cargo.toml" '(?m)^(version = ")\d+\.\d+\.\d+"'
}
foreach ($p in @('package.json','src-tauri/tauri.conf.json')) {
    Set-ChachaVersionText "chacha-launcher/$p" '(?m)^(  "version": ")\d+\.\d+\.\d+"'
}
Set-ChachaVersionText 'Cargo.lock' '(?m)^(name = "larp"\r?\nversion = ")\d+\.\d+\.\d+"'
Set-ChachaVersionText 'chacha-launcher/src-tauri/Cargo.lock' '(?m)^(name = "larp-launcher"\r?\nversion = ")\d+\.\d+\.\d+"'
foreach ($file in $updates.Keys) {
    if ([IO.File]::ReadAllText($file) -cne $updates[$file]) { [IO.File]::WriteAllText($file,$updates[$file],$utf) }
}
Write-Host "CHACHA $v"
