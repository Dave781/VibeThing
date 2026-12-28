#!/bin/sh
# Puts Car Thing Controller in ~/Applications, opens it, and sets it to start at login.
# Run it again after moving this folder or changing Node versions.
set -eu
cd "$(dirname "$0")/.."
APP="$HOME/Applications/Car Thing Controller.app"
./build.sh; app/build.sh "$PWD" "bin/Car Thing Controller.app"
pkill -f "$APP/Contents/MacOS/controller" || true # quits a running copy, which stops its server too
while pgrep -f "$APP/Contents/MacOS/controller" >/dev/null; do sleep 0.2; done
mkdir -p "$HOME/Applications"; rm -rf "$APP"; mv "bin/Car Thing Controller.app" "$APP"
open "$APP" --args --start-at-login
echo "Car Thing Controller is running and starts at login. If the Mac asks, allow it under Accessibility so the call buttons work."
