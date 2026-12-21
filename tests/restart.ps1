param([string]$Binary = 'src-tauri/target/release/DendriHop.exe')
$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path -LiteralPath $Binary).Path
foreach ($phase in @('restart-write', 'restart-read')) {
    $app = Start-Process -FilePath $exe -ArgumentList '--smoke-test', $phase -PassThru -WindowStyle $(if($env:GITHUB_ACTIONS){"Normal"}else{"Hidden"})
    if (!$app.WaitForExit(120000)) {
        $app.Kill()
        throw "$phase timed out"
    }
    if ($app.ExitCode -ne 0) {throw "$phase failed with exit code $($app.ExitCode)"}
    Write-Output "$phase passed in process $($app.Id)"
    Start-Sleep -Seconds 2
}
