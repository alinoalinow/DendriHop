param([string]$Binary='release/1.5.0/DendriHop.exe',[ValidateRange(1,30)][int]$Samples=5)
$ErrorActionPreference='Stop'
$exe=(Resolve-Path $Binary).Path
function Measure-DendriHopTree([int]$Root) {
    $data=Get-CimInstance Win32_Process -Filter "Name='DendriHop.exe' OR Name='msedgewebview2.exe'"
    $ids=@($Root)
    do {
        $more=@($data | Where-Object { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | Select-Object -ExpandProperty ProcessId)
        $ids+=$more
    } while($more.Count)
    $children=@($data | Where-Object ProcessId -In $ids)
    $version=($children | Where-Object Name -eq 'msedgewebview2.exe' | Select-Object -First 1).ExecutablePath
    if(!$version){throw "WebView2 child unavailable. Close other DendriHop instances before measuring."}
    [pscustomobject]@{
        count=$children.Count
        MiB=[math]::Round(($children|Measure-Object WorkingSetSize -Sum).Sum/1MB,1)
        cpu=(($children | Measure-Object KernelModeTime -Sum).Sum+($children | Measure-Object UserModeTime -Sum).Sum)/1e7
        runtime=(Get-Item -LiteralPath $version).VersionInfo.ProductVersion
    }
}
$rows=foreach($i in 1..$Samples){
    $watch=[Diagnostics.Stopwatch]::StartNew()
    $app=Start-Process -FilePath $exe -ArgumentList '--benchmark' -PassThru -WindowStyle Hidden
    try {
        do{
            Start-Sleep -Milliseconds 15
            $app.Refresh()
            if($app.HasExited -or $watch.Elapsed.TotalSeconds -gt 15){throw "No UI readiness signal"}
        }while($app.MainWindowTitle -ne 'DendriHop benchmark ready')
        $startup=$watch.ElapsedMilliseconds
        Start-Sleep -Seconds 2
        $first=Measure-DendriHopTree $app.Id
        $t=$watch.Elapsed.TotalSeconds
        Start-Sleep -Seconds 4
        $last=Measure-DendriHopTree $app.Id
        $percent=($last.cpu-$first.cpu)*100/(($watch.Elapsed.TotalSeconds-$t)*[Environment]::ProcessorCount)
        if($first.count -ne $last.count -or $percent -lt 0){throw 'Process tree changed during measurement'}
        [pscustomobject]@{sample=$i;readyMs=$startup;workingMiB=$last.MiB;cpuPercent=[math]::Round($percent,3);processes=$last.count;webview=$last.runtime}
    } finally {
        if(!$app.HasExited){
            if(!$app.CloseMainWindow() -or !$app.WaitForExit(5000)){ $app.Kill();$app.WaitForExit() }
        }
        Start-Sleep -Seconds 1
    }
}
$rows | Format-Table
foreach($field in 'readyMs','workingMiB','cpuPercent'){
    $sorted=@($rows.$field|Sort-Object)
    "$field median $((($sorted[[math]::Floor(($Samples-1)/2)]+$sorted[[math]::Floor($Samples/2)])/2)) p95 $($sorted[[math]::Ceiling($Samples*.95)-1])"
}
Get-CimInstance Win32_OperatingSystem | Select-Object Caption,BuildNumber
Get-CimInstance Win32_Processor | Select-Object Name,NumberOfLogicalProcessors | Format-List
