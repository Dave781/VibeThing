# NOT TESTED: this has never been built or run on Windows.
# Prints what Windows says is playing, one JSON line whenever it changes. The same job as native/nowplaying.js on the Mac.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$songType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$streamType = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-For($operation, $type) { $asTask.MakeGenericMethod($type).Invoke($null, @($operation)).GetAwaiter().GetResult() }

$controller = (Get-CimInstance Win32_Process -Filter "ProcessId = $PID").ParentProcessId; $manager = $null; $last = ''; $lastSong = ''
while (Get-Process -Id $controller -ErrorAction SilentlyContinue) { # stops if the controller is gone, however it ended
  $now = [ordered]@{ playing = $false; app = $null; title = $null; artist = $null; album = $null }; $song = $null
  try {
    if (-not $manager) { $manager = Wait-For ($managerType::RequestAsync()) $managerType }
    $session = $manager.GetCurrentSession()
    if ($session) {
      $song = Wait-For ($session.TryGetMediaPropertiesAsync()) $songType; $now.playing = $session.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'
      $now.app = $session.SourceAppUserModelId -replace '^.*!' -replace '\.exe$'; $now.title = $song.Title; $now.artist = $song.Artist; $now.album = $song.AlbumTitle
    }
  } catch { [Console]::Error.WriteLine($_.Exception.Message) } # the player closed in the middle of being asked
  $picture = $song -and $song.Thumbnail; $line = ($now | ConvertTo-Json -Compress) + $picture # the picture can arrive after the title
  if ($line -ne $last) {
    $last = $line; $key = "$($now.title)|$($now.artist)|$($now.album)|$picture"
    if ($key -ne $lastSong) {
      $lastSong = $key; $now.art = ''
      if ($picture) { try { $from = [IO.WindowsRuntimeStreamExtensions]::AsStreamForRead((Wait-For ($song.Thumbnail.OpenReadAsync()) $streamType)); $to = New-Object IO.MemoryStream; $from.CopyTo($to); $now.art = [Convert]::ToBase64String($to.ToArray()) } catch { } }
    }
    [Console]::Out.WriteLine(($now | ConvertTo-Json -Compress))
  }
  Start-Sleep 1
}
