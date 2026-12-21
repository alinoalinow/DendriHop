param([Parameter(Mandatory)][string]$Package)
$ErrorActionPreference='Stop'
$msi=(Resolve-Path -LiteralPath $Package).Path
$folder=Split-Path $msi
$expected=(Get-FileHash (Join-Path $folder 'DendriHop.exe')).Hash
$dir=Join-Path $env:LOCALAPPDATA 'DendriHop Desktop'
$link=Join-Path ([Environment]::GetFolderPath('Programs')) 'DendriHop.lnk'
$key='HKCU:\Software\DendriHop\Installer'
if ((Test-Path $dir) -or (Test-Path $link) -or (Test-Path $key)) { throw 'Existing installation or shortcut found. Run this test in a clean account.' }
function Invoke-DendriHopMsi([string]$Mode) {
    $log=Join-Path $folder "msi-$Mode.log"
    $job=Start-Process -FilePath "$env:SystemRoot\System32\msiexec.exe" -ArgumentList "/$Mode ""$msi"" /qn /norestart /L*v ""$log""" -WindowStyle Hidden -PassThru -Wait
    if ($job.ExitCode -ne 0) {throw "Windows Installer returned $($job.ExitCode) during /$Mode. See $log"}
}
Invoke-DendriHopMsi 'i'
try {
    $exe=Join-Path $dir 'DendriHop.exe'
    if ((Get-FileHash $exe).Hash -ne $expected) {throw 'Installed binary differs'}
    if (!(Test-Path $link) -or !(Test-Path $key)) {throw 'Shortcut or installer registration missing'}
    $check=Start-Process -FilePath $exe -ArgumentList '--smoke-test' -WindowStyle Hidden -PassThru
    if (!$check.WaitForExit(60000)) {$check.Kill(); throw 'Installed app timed out'}
    if ($check.ExitCode -ne 0) {throw "Installed app failed its startup checks ($($check.ExitCode))"}
    Write-Output 'Installed executable hash, shortcut, registry and startup checks passed.'
} finally {
    Invoke-DendriHopMsi 'x'
}
if ((Test-Path $exe) -or (Test-Path $link) -or (Test-Path $key)) { throw 'Uninstall left application components.' }
Write-Output 'Test installation removed.'
