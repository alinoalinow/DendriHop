$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    $version = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
    $binary = Get-Item src-tauri/target/release/DendriHop.exe
    if ($binary.VersionInfo.ProductVersion -ne $version) { throw 'Build the current version first.' }
    if(Get-Command Get-AuthenticodeSignature -ErrorAction SilentlyContinue){
        if($env:DENDRIHOP_REQUIRE_SIGNING -eq '1' -and (Get-AuthenticodeSignature -LiteralPath $binary.FullName).Status -ne 'Valid'){throw 'Sign the executable before packaging'}
    }
    $text=[Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($binary.FullName))
    if ($text.Contains($env:USERPROFILE)) { throw 'Rebuild with scripts/release-binary.ps1 before packaging.' }
    $dir = "release/$version"
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Copy-Item -LiteralPath $binary.FullName -Destination "$dir/DendriHop.exe"
    $zip = 'release/wix3141.zip'
    if (!(Test-Path $zip)) {
        Invoke-WebRequest https://api.nuget.org/v3-flatcontainer/wix/3.14.1/wix.3.14.1.nupkg -OutFile $zip
    }
    if ((Get-FileHash $zip).Hash -ne '15D50463C73DCE31FBEA5440AC33AF47E92D54D4188166D207E9E39577B8FE0F') { throw 'WiX package checksum mismatch.' }
    $tools = "release/wix-$([guid]::NewGuid())"
    Expand-Archive -LiteralPath $zip -DestinationPath $tools
    & "$tools/tools/candle.exe" -nologo -arch x64 "-dVersion=$version" "-dClient=$($binary.FullName)" -out "$tools/Setup.wixobj" installer/DendriHop.wxs
    if ($LASTEXITCODE) {throw 'Installer compilation failed'}
    & "$tools/tools/light.exe" -nologo -spdb -out "$dir/DendriHop-$version-x64.msi" "$tools/Setup.wixobj"
    if ($LASTEXITCODE) {throw 'Installer linking failed'}
} finally {
    Pop-Location
}
