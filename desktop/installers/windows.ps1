param(
  [Parameter(Mandatory)][string]$Zip,
  [Parameter(Mandatory)][string]$Output
)
$ErrorActionPreference = 'Stop'
$compiler = (Get-Command ISCC.exe -ErrorAction SilentlyContinue).Source
if (!$compiler) { $compiler = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe' }
if (!(Test-Path -LiteralPath $compiler)) { throw "Inno Setup 6 is required" }

$version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
$outputDir = (New-Item -ItemType Directory -Force -Path $Output).FullName
$stage = Join-Path ([IO.Path]::GetTempPath()) "pae-setup-$([guid]::NewGuid())"
try {
  Expand-Archive -LiteralPath $Zip -DestinationPath $stage
  $payload = Join-Path $stage 'Photo Attribution Engine-win32-x64'
  foreach ($name in @('Photo Attribution Engine.exe', 'resources\app.asar', 'LICENSE-PAE.txt', 'LICENSE', 'LICENSES.chromium.html')) {
    if (!(Test-Path -LiteralPath (Join-Path $payload $name))) { throw "Missing $name in package" }
  }
  & $compiler /Qp "/DVersion=$version" "/DPayload=$payload" "/O$outputDir" "$PSScriptRoot\windows.iss"
  if ($LASTEXITCODE -ne 0) { throw "Setup compiler exited with $LASTEXITCODE" }
} finally {
  if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
