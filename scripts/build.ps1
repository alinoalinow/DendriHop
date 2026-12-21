$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    npm.cmd ci --ignore-scripts
    if ($LASTEXITCODE) {throw 'Dependency installation failed'}
    npm.cmd test
    if ($LASTEXITCODE) {throw 'Frontend tests failed'}
    npm.cmd run build
    if ($LASTEXITCODE) {throw 'Frontend build failed'}
    cargo test --release --locked --manifest-path src-tauri/Cargo.toml
    if ($LASTEXITCODE) {throw 'Rust tests failed'}
    ./scripts/release-binary.ps1
    $binary = Resolve-Path src-tauri/target/release/DendriHop.exe
    $check = Start-Process -FilePath $binary.Path -ArgumentList '--smoke-test' -PassThru -WindowStyle Hidden
    if (!$check.WaitForExit(60000)) {
        $check.Kill()
        throw 'Executable smoke test timed out'
    }
    if ($check.ExitCode -ne 0) {throw "Executable smoke test failed ($($check.ExitCode))"}
    ./tests/restart.ps1 -Binary $binary.Path
    Get-FileHash $binary -Algorithm SHA256
} finally {
    Pop-Location
}
