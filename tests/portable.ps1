$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
$old=$env:WEBVIEW2_USER_DATA_FOLDER
try{
    $version=(Get-Content src-tauri/tauri.conf.json -Raw|ConvertFrom-Json).version
    $dir=(Resolve-Path "release/$version").Path
    ./scripts/verify-release.ps1
    $work=Join-Path $dir ("portable-test-"+[guid]::NewGuid())
    Expand-Archive -LiteralPath "$dir/DendriHop-$version-portable-x64.zip" -DestinationPath $work
    $env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $work 'test-profile'
    $p=Start-Process -FilePath "$work/DendriHop.exe" -WorkingDirectory $work -PassThru -WindowStyle Hidden -ArgumentList '--smoke-test'
    if(!$p.WaitForExit(120000)){$p.Kill();throw 'Portable smoke test timed out'}
    if($p.ExitCode){throw "Portable startup failed ($($p.ExitCode))"}
    'Portable startup and application checks passed.'
}finally{
    $env:WEBVIEW2_USER_DATA_FOLDER=$old
    Pop-Location
}
