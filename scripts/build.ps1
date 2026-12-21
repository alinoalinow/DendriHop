$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    npm.cmd ci --ignore-scripts
    if ($LASTEXITCODE) {throw 'Dependency installation failed'}
    npm.cmd test
    if ($LASTEXITCODE) {throw 'Frontend tests failed'}
    npm.cmd run build
    if ($LASTEXITCODE) {throw 'Frontend build failed'}
    ./scripts/release-binary.ps1 -Test
    $binary = Resolve-Path src-tauri/target/release/DendriHop.exe
    $check = Start-Process -FilePath $binary.Path -ArgumentList '--smoke-test' -PassThru -WindowStyle $(if($env:GITHUB_ACTIONS){"Normal"}else{"Hidden"})
    if (!$check.WaitForExit(120000)) {
        $check.Kill()
        throw 'Executable smoke test timed out'
    }
    if ($check.ExitCode -ne 0) {throw "Executable smoke test failed ($($check.ExitCode)). 10/20 shell, 11/21 paste, 12/22 resize, 30 isolation, 31 close, 32 session errors, 40 SSH, 51 workflow, 52 assistant, 53 toolbox, 54 workspace, 55 quick open, 56 dashboard and theme, 57 tab moves and split gestures, 58 network planner, 59 protected journal"}
    ./tests/restart.ps1 -Binary $binary.Path
    Get-FileHash $binary -Algorithm SHA256
} finally {
    Pop-Location
}
