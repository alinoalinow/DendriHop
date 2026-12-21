$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    $version=(Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
    $dir="release/$version"
    $tag="v$version"
    $commit=git rev-parse --verify "$tag^{commit}"
    if ($LASTEXITCODE -or $commit -ne (git rev-parse HEAD)) {throw 'Expected release tag on HEAD'}
    if (git status --porcelain) {throw 'Use a clean checkout'}
    $source="DendriHop-$version-source.zip"
    $exe=Get-Item "$dir/DendriHop.exe"
    if ($exe.VersionInfo.ProductVersion -ne $version) {throw 'Unexpected executable version'}
    git archive --format=zip "--prefix=DendriHop-$version/" "--output=$dir/$source" $tag
    if ($LASTEXITCODE) {throw 'Source archive failed'}
    Copy-Item RELEASE-NOTES.md $dir
    $manifest=foreach ($name in @('DendriHop.exe',"DendriHop-$version-x64.msi",$source)) {
        "$((Get-FileHash -LiteralPath "$dir/$name" -Algorithm SHA256).Hash)  $name"
    }
    $manifest | Set-Content "$dir/SHA256SUMS.txt" -Encoding ascii
    $manifest
} finally {
    Pop-Location
}
