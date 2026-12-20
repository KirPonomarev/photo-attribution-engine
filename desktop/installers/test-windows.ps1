param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:PAE_TEST_HOST -ne 'github-hosted') {
  throw 'Only run the install/uninstall test on a fresh GitHub-hosted runner.'
}
$name = 'Photo Attribution Engine'
$target = Join-Path $env:RUNNER_TEMP "PAE test $([guid]::NewGuid())"
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) "$name.lnk"
$registered = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\ru.kirillponomarev.photoattribution_is1'
if ((Test-Path $registered) -or (Test-Path $shortcut)) { throw 'Existing installation detected' }
$exe = Join-Path $target "$name.exe"
$version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
$flags = '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LANG=russian'
$setup = Start-Process -FilePath $Installer -ArgumentList "$flags /DIR=""$target""" -Wait -PassThru
if ($setup.ExitCode -ne 0) { throw "Setup failed: $($setup.ExitCode)" }
if (!(Test-Path -LiteralPath $shortcut)) { throw 'Missing Start menu shortcut' }
if ((New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath -ne $exe) {
  throw 'Start menu shortcut points to the wrong file'
}
if ((Get-ItemProperty $registered).DisplayVersion -ne $version) { throw 'Unexpected app version' }
foreach ($name in @('resources\app.asar', 'LICENSE-PAE.txt', 'LICENSES.chromium.html')) {
  if (!(Test-Path -LiteralPath (Join-Path $target $name))) { throw "Missing installed file $name" }
}
node desktop/check.mjs app $exe
if ($LASTEXITCODE -ne 0) { throw 'Installed app test failed' }
$uninstaller = Join-Path $target 'unins000.exe'
$uninstall = Start-Process -FilePath $uninstaller -ArgumentList $flags -Wait -PassThru
if ($uninstall.ExitCode -ne 0) { throw "Uninstall failed: $($uninstall.ExitCode)" }
if ((Test-Path $exe) -or (Test-Path $shortcut) -or (Test-Path $registered)) {
  throw 'Uninstall left the program, shortcut or uninstall registration behind'
}
Write-Output 'Installed app, Start menu shortcut, interactive functions and uninstallation verified'
