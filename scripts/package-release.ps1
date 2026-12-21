param([switch]$Candidate)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    $version=(Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
    $dir="release/$version"
    $tag="v$version"
    if($Candidate){$tag="HEAD"}
    $commit=git rev-parse --verify "$tag^{commit}"
    if ($LASTEXITCODE -or $commit -ne (git rev-parse HEAD)) {throw 'Expected release tag on HEAD'}
    if (git status --porcelain) {throw 'Use a clean checkout'}
    $source="DendriHop-$version-source.zip"
    $exe=Get-Item "$dir/DendriHop.exe"
    if ($exe.VersionInfo.ProductVersion -ne $version) {throw 'Unexpected executable version'}
    git archive --format=zip "--prefix=DendriHop-$version/" "--output=$dir/$source" $tag
    if ($LASTEXITCODE) {throw 'Source archive failed'}
    Copy-Item RELEASE-NOTES.md $dir
    $portable="DendriHop-$version-portable-x64.zip"
    python "$PSScriptRoot/inventory.py"
    if($LASTEXITCODE){throw 'Dependency inventory failed'}
    $docs=@("$dir/SBOM.json",'SECURITY-REVIEW-1.6.0.md','dashboard.png','UI-AUDIT.md','UI-AUDIT-1.9.0.md','connection-editor.png','LICENSE','README.md','RELEASE-NOTES.md','INSTALLATION.md','USER-GUIDE.md','FEATURE-STATUS.md','SETTINGS-REFERENCE.md','AI-INTEGRATION.md','MCP-INTEGRATION.md','PLUGIN-DEVELOPMENT.md','THIRD-PARTY-NOTICES.md','THIRD-PARTY-LICENSES.txt','SECURITY.md','THREAT-MODEL.md','ARCHITECTURE.md','PERFORMANCE-1.1.0.md','PERFORMANCE-1.3.0.md','TESTING.md','RELEASE-CHECKLIST.md','BUILD-WINDOWS.md','CONTRIBUTING.md','LICENSE-DECISIONS.md')
    Compress-Archive -LiteralPath (@($exe.FullName)+$docs) -DestinationPath "$dir/$portable" -Force
    $manifest=foreach ($name in @($portable,'DendriHop.exe',"DendriHop-$version-x64.msi",$source)) {
        "$((Get-FileHash -LiteralPath "$dir/$name" -Algorithm SHA256).Hash)  $name"
    }
    $manifest | Set-Content "$dir/SHA256SUMS.txt" -Encoding ascii
    & "$PSScriptRoot/verify-release.ps1" -RequireSignature:(!$Candidate)
    $manifest
} finally {
    Pop-Location
}
