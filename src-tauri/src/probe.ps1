$ErrorActionPreference='Stop'
$client=[Net.Sockets.TcpClient]::new()
try {
    $task=$client.ConnectAsync($env:DH_HOST,[int]$env:DH_PORT)
    if (!$task.Wait(5000)) {throw 'Connection timed out'}
    $client.Client.RemoteEndPoint.ToString() + ' connected'
    if ($env:DH_CHECK -eq 'SSH') {
        $client.ReceiveTimeout=4000
        $stream=$client.GetStream()
        $line=''
        for ($i=0;$i -lt 255;$i++) {
            $b=$stream.ReadByte()
            if ($b -lt 0 -or $b -eq 10) {break}
            $line+=[char]$b
        }
        if (!$line.StartsWith('SSH-')) {throw 'No SSH identification received'}
        $line
    }
} finally {$client.Dispose()}

