param([switch]$Test)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
$oldFlags=$env:CARGO_ENCODED_RUSTFLAGS
try {
    $paths=@($env:USERPROFILE,(Get-Location).Path)
    if ($env:CARGO_HOME) {$paths+=$env:CARGO_HOME}
    $flags=foreach ($path in $paths) {
        "--remap-path-prefix=$path=/build"
        "--remap-path-prefix=$($path.Replace('\','/'))=/build"
        "--remap-path-prefix=\\?\$path=/build"
    }
    $env:CARGO_ENCODED_RUSTFLAGS=$flags -join [char]31
    if ($Test) {
        cargo test --release --locked --manifest-path src-tauri/Cargo.toml
        if ($LASTEXITCODE) {throw 'Rust tests failed'}
    }
    cargo build --release --locked --manifest-path src-tauri/Cargo.toml
    if ($LASTEXITCODE) {throw 'Release compilation failed'}
    $file=Resolve-Path src-tauri/target/release/DendriHop.exe
    $bytes=[IO.File]::ReadAllBytes($file.Path)
    foreach ($pattern in @($env:USERPROFILE,$env:USERPROFILE.Replace('\','/'))) {
        if ([Text.Encoding]::UTF8.GetString($bytes).Contains($pattern) -or [Text.Encoding]::Unicode.GetString($bytes).Contains($pattern)) {
            throw 'Local user path in binary'
        }
    }
} finally {
    $env:CARGO_ENCODED_RUSTFLAGS=$oldFlags
    Pop-Location
}
