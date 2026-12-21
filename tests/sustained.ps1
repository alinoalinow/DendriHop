param([string]$Binary='release/1.4.0/DendriHop.exe')
$ErrorActionPreference='Stop'
$exe=(Resolve-Path $Binary).Path
$folder=Split-Path $exe
$old=$env:WEBVIEW2_USER_DATA_FOLDER
$flags=$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $folder "sustained-$([guid]::NewGuid())"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-gpu'
$clock=[Diagnostics.Stopwatch]::StartNew()
$rows=@()
try {
 $app=Start-Process -FilePath $exe -ArgumentList '--smoke-test sustained' -WindowStyle Hidden -PassThru
 while(!$app.HasExited){
    if($clock.Elapsed.TotalSeconds -gt 150){throw 'Workload timed out'}
    $app.Refresh()
    if($app.MainWindowTitle -match '^DendriHop (running|done) (\d+) (\d+) (\d+) (\d+) (\d+)$'){
      $data=Get-CimInstance Win32_Process -Filter "Name='DendriHop.exe' OR Name='msedgewebview2.exe'"
      $ids=@($app.Id)
      do {
        $more=@($data | Where-Object { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | Select-Object -ExpandProperty ProcessId)
        $ids+=$more
      }while($more.Count)
      $children=@($data|Where-Object ProcessId -In $ids)
      if($children.Count -gt 1){
        $rows+=[pscustomobject]@{
          state=$Matches[1];seconds=[int]$Matches[2];batches=[int]$Matches[3];bytes=[long]$Matches[4];frames=[int]$Matches[5];timerP95=[int]$Matches[6]
          workingMiB=[math]::Round(($children|Measure-Object WorkingSetSize -Sum).Sum/1MB,1)
          privateMiB=[math]::Round(($children|Measure-Object PrivatePageCount -Sum).Sum/1MB,1)
          cpuSeconds=[math]::Round((($children|Measure-Object KernelModeTime -Sum).Sum+($children|Measure-Object UserModeTime -Sum).Sum)/1e7,2)
        }
      }
    }
    Start-Sleep -Milliseconds 1800
 }
 $rows|Export-Csv (Join-Path $folder 'workload.csv')
 if($app.ExitCode -or !$rows.Count -or $rows[-1].state -ne 'done'){throw "Workload failed at stage $($app.ExitCode)"}
 $live=@($rows|Where-Object state -eq running)
 if($live.Count -lt 20){throw "Insufficient live memory samples"}
 $rows[-1]|Format-List
 $live|Measure-Object workingMiB,privateMiB -Average -Maximum|Format-Table Property,Average,Maximum
}finally{
 if($app -and !$app.HasExited){$app.Kill();$app.WaitForExit()}
 $env:WEBVIEW2_USER_DATA_FOLDER=$old
 $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=$flags
}
