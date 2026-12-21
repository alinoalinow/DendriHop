param([switch]$RequireSignature)
$ErrorActionPreference='Stop'
Push-Location (Split-Path $PSScriptRoot)
try {
    $version=(Get-Content src-tauri/tauri.conf.json -Raw|ConvertFrom-Json).version
    $dir="release/$version"
    $expected=@("DendriHop.exe","DendriHop-$version-x64.msi","DendriHop-$version-source.zip","DendriHop-$version-portable-x64.zip")
    $lines=@(Get-Content "$dir/SHA256SUMS.txt")
    if($lines.Count -ne $expected.Count){throw 'Wrong digest count'}
    foreach($name in $expected){
        $file=Get-Item -LiteralPath "$dir/$name"
        $hash=(Get-FileHash $file.FullName -Algorithm SHA256).Hash
        if("$hash  $name" -notin $lines){throw "Hash mismatch for $name"}
        if($RequireSignature -and $file.Extension -in '.exe','.msi' -and (Get-AuthenticodeSignature $file.FullName).Status -ne 'Valid'){throw "Missing or invalid signature on $name"}
    }
    $exe=Get-Item "$dir/DendriHop.exe"
    if($exe.VersionInfo.ProductVersion -ne $version){throw 'Version mismatch'}
    $archive=[IO.Compression.ZipFile]::OpenRead((Resolve-Path "$dir/$($expected[3])"))
    try{
        $stream=$archive.GetEntry('DendriHop.exe').Open()
        try{
            if((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash $exe.FullName).Hash){throw 'Wrong portable EXE'}
        }finally{$stream.Dispose()}
        foreach($file in $archive.Entries){
            if($file.FullName -notmatch '^(LICENSE|DendriHop\.exe|THIRD-PARTY-LICENSES\.txt|[A-Z0-9.-]+\.md)$'){throw "Unexpected portable file $($file.FullName)"}
        }
    }finally{$archive.Dispose()}
    $source=[IO.Compression.ZipFile]::OpenRead((Resolve-Path "$dir/$($expected[2])"))
    try{
        foreach($file in $source.Entries){
            if($file.FullName -match '(^|/)(\.\.|target|release|node_modules|\.env[^/]*|\.git|\.test-deps)(/|$)|\.(key|pem|pfx|db|log|exe|msi|ppk|sqlite)$'){throw "Unexpected source entry $($file.FullName)"}
        }
        foreach($item in 'LICENSE','src-tauri/src/main.rs','src/main.tsx','package-lock.json','src-tauri/Cargo.lock'){
            if(!$source.GetEntry("DendriHop-$version/$item")){throw "Source missing $item"}
        }
    }finally{$source.Dispose()}
    "Verified version $version, four SHA-256 digests, source contents and portable executable."
} finally { Pop-Location }
