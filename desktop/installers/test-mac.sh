#!/bin/bash
# Test an actual copy, after ejecting the installer. Never modify /Applications in CI.
set -euo pipefail
disk=${1:?Pass the DMG}
temp=$(mktemp -d "${TMPDIR:-/tmp}/pae-copy.XXXXXXXX")
mounted=no
cleanup() {
  if [[ "$mounted" == yes ]]; then hdiutil detach "$temp/disk" || return 1; fi
  rm -rf "$temp"
}
trap cleanup EXIT
mkdir "$temp/disk" "$temp/Applications"
name="Photo Attribution Engine"
app="$temp/Applications/$name.app"
hdiutil attach "$disk" -nobrowse -readonly -mountpoint "$temp/disk"
mounted=yes
test "$(readlink "$temp/disk/Applications")" = /Applications
test -s "$temp/disk/.DS_Store"
ditto "$temp/disk/$name.app" "$app"
hdiutil detach "$temp/disk"
mounted=no
codesign --verify --deep --strict "$app"
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$(node -p "require('./package.json').version")"
test -s "$app/Contents/Resources/Licenses/LICENSES.chromium.html"
node desktop/check.mjs app "$app/Contents/MacOS/$name"
