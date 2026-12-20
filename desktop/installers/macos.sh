#!/bin/bash
# Run from the repository root with dmgbuild available on PATH.
set -euo pipefail
zip=${1:?Pass the verified macOS ZIP}
out=${2:?Pass a new .dmg path}
[[ ! -e "$out" && "$out" == *.dmg ]]
stage=$(mktemp -d "${TMPDIR:-/tmp}/pae-dmg.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
version=$(node -p "require('./package.json').version")
name="Photo Attribution Engine"
ditto -x -k "$zip" "$stage"
dir="$stage/$name-darwin-arm64"
app="$dir/$name.app"
codesign --verify --deep --strict "$app"
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$version"
test "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist")" = ru.kirillponomarev.photoattribution
lipo -verify_arch arm64 "$app/Contents/MacOS/$name"
# Carry Electron and Chromium notices along when users copy just the .app.
mkdir "$app/Contents/Resources/Licenses"
cp "$dir/LICENSE" "$dir/LICENSE-PAE.txt" "$dir/LICENSES.chromium.html" "$app/Contents/Resources/Licenses/"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
swift desktop/installers/background.swift "$stage" "$version"
dmgbuild -s desktop/installers/dmg.py -D "app=$app" -D "background=$stage/install.png" "$name" "$out"
hdiutil verify "$out" >/dev/null
