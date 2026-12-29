# NOT TESTED: this has never been built or run on Windows.
# Builds the Windows helper and app into bin, with the C# compiler that comes with Windows.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot; $net = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"; New-Item -ItemType Directory -Force "$root\bin" | Out-Null
function Build($out, $target, $source, $references) {
  & "$net\csc.exe" /nologo /optimize /target:$target "/win32icon:$root\brand\VibeThing.ico" "/out:$root\bin\$out" ($references | ForEach-Object { "/reference:$_" }) "$PSScriptRoot\$source"
  if ($LASTEXITCODE) { throw "Could not build $out" }; "Built bin\$out"
}
Build 'helper.exe' 'exe' 'helper.cs' @("$net\WPF\UIAutomationClient.dll", "$net\WPF\UIAutomationTypes.dll", "$net\WPF\WindowsBase.dll", 'System.Web.Extensions.dll')
Build 'VibeThing.exe' 'winexe' 'app.cs' @('System.Windows.Forms.dll', 'System.Drawing.dll')
