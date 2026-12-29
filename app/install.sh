#!/bin/sh
# Puts VibeThing in /Applications, opens it, and sets it to start at login.
# Run it again after moving this folder or changing Node versions.
set -eu
cd "$(dirname "$0")/.."
APP=/Applications/VibeThing.app
stop() { echo "$1 Nothing was changed." >&2; exit 1; }
[ -w /Applications ] || stop "This account cannot add apps to /Applications."
[ ! -e "$APP" ] || [ "$(plutil -extract CFBundleIdentifier raw "$APP/Contents/Info.plist")" = local.vibething ] || stop "$APP is a different app with the same name."
./build.sh; app/build.sh "$PWD" "bin/VibeThing.app"
pkill -f "$APP/Contents/MacOS/controller" || true # quits a running copy, which stops its server too
while pgrep -f "$APP/Contents/MacOS/controller" >/dev/null; do sleep 0.2; done
rm -rf "$APP"; mv "bin/VibeThing.app" "$APP"
open "$APP" --args --start-at-login
echo "VibeThing is running and starts at login. In System Settings, Privacy & Security, allow System & App Protection Override for the call buttons and Calendars for meeting alerts."
