param([switch]$RequireSignature)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
function Test-ArchiveNames($archive, $prefix) {
    $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach($entry in $archive.Entries){
        $name=$entry.FullName
        if(!$name.StartsWith($prefix,[StringComparison]::Ordinal) -or
           $name -match '(^/|//|\\|:|[\x00-\x1f]|[. ](/|$))' -or
           !$seen.Add($name.TrimEnd('/'))){throw "Unsafe or duplicate entry $name"}
    }
}
try {
    $version=(Get-Content src-tauri/tauri.conf.json -Raw|ConvertFrom-Json).version
    $dir="release/$version"
    $expected=@("DendriHop.exe","DendriHop-$version-x64.msi","DendriHop-$version-source.zip","DendriHop-$version-portable-x64.zip")
    $lines=@(Get-Content "$dir/SHA256SUMS.txt")
    if($lines.Count -ne $expected.Count){throw 'Wrong digest count'}
    $signer=$null
    foreach($name in $expected){
        $file=Get-Item -LiteralPath "$dir/$name"
        $hash=(Get-FileHash $file.FullName -Algorithm SHA256).Hash
        if("$hash  $name" -notin $lines){throw "Hash mismatch for $name"}
        if($RequireSignature -and $file.Extension -in '.exe','.msi'){
            $sig=Get-AuthenticodeSignature -LiteralPath $file.FullName
            if($sig.Status -ne 'Valid' -or !$sig.SignerCertificate -or !$sig.TimeStamperCertificate){throw "Missing, invalid or untimestamped signature on $name"}
            if($signer -and $signer -ne $sig.SignerCertificate.Thumbprint){throw 'Installer and executable signers differ'}
            $signer=$sig.SignerCertificate.Thumbprint
        }
    }
    if(!(Select-String -Quiet -SimpleMatch 'Packages without a collected top-level notice: 0.' -LiteralPath 'THIRD-PARTY-NOTICES.md')){throw 'Dependency notices incomplete'}
    $exe=Get-Item "$dir/DendriHop.exe"
    if($exe.VersionInfo.ProductVersion -ne $version){throw 'Version mismatch'}
    $archive=[IO.Compression.ZipFile]::OpenRead((Resolve-Path "$dir/$($expected[3])"))
    try{
        Test-ArchiveNames $archive ""
        foreach($required in "SBOM.json","SECURITY-REVIEW-1.6.0.md","LICENSE","THIRD-PARTY-LICENSES.txt","THIRD-PARTY-NOTICES.md","RELEASE-NOTES.md","SECURITY.md"){
            if(!$archive.GetEntry($required)){throw "Portable distribution missing $required"}
        }
        $inventory=$archive.GetEntry("SBOM.json").Open()
        try{
            if((Get-FileHash -InputStream $inventory).Hash -ne (Get-FileHash "$dir/SBOM.json").Hash){throw 'Wrong portable inventory'}
        }finally{$inventory.Dispose()}
        $stream=$archive.GetEntry('DendriHop.exe').Open()
        try{
            if((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash $exe.FullName).Hash){throw 'Wrong portable EXE'}
        }finally{$stream.Dispose()}
        foreach($file in $archive.Entries){
            if($file.FullName -notmatch '^(LICENSE|SBOM\.json|dashboard\.png|connection-editor\.png|DendriHop\.exe|THIRD-PARTY-LICENSES\.txt|[A-Z0-9.-]+\.md)$'){throw "Unexpected portable file $($file.FullName)"}
        }
    }finally{$archive.Dispose()}
    $source=[IO.Compression.ZipFile]::OpenRead((Resolve-Path "$dir/$($expected[2])"))
    try{
        Test-ArchiveNames $source "DendriHop-$version/"
        foreach($file in $source.Entries){
            if($file.FullName -match '(^|/)(\.\.|target|release|node_modules|\.env[^/]*|\.git|\.test-deps)(/|$)|\.(key|pem|pfx|p12|kdbx|log|exe|msi|ppk|(?:db|sqlite3?)(?:-wal|-shm|-journal)?)$'){throw "Unexpected source entry $($file.FullName)"}
        }
        foreach($item in 'LICENSE','src-tauri/src/main.rs','src/main.tsx','package-lock.json','src-tauri/Cargo.lock'){
            if(!$source.GetEntry("DendriHop-$version/$item")){throw "Source missing $item"}
        }
    }finally{$source.Dispose()}
    "Verified version $version, four SHA-256 digests, source contents and portable executable."
} finally { Pop-Location }
