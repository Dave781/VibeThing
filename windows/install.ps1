# NOT TESTED: this has never been built or run on Windows.
# Builds DeskThing, adds it to the Start menu, sets it to start at sign-in, and opens it.
# Run it again after moving this folder. To stop it starting at sign-in: Settings, Apps, Startup.
$ErrorActionPreference = 'Stop'
$app = Join-Path (Split-Path $PSScriptRoot) 'bin\DeskThing.exe'
if (Test-Path $app) { Start-Process $app '--quit' -Wait } # so the files can be replaced
& "$PSScriptRoot\build.ps1"
$shell = New-Object -ComObject WScript.Shell
foreach ($place in 'Programs', 'Startup') { $link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($place)) 'DeskThing.lnk')); $link.TargetPath = $app; $link.Save() }
Start-Process $app
'DeskThing is running and starts at sign-in. Its icon is by the clock.'
