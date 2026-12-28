#!/bin/sh
# Builds the Mac app: app/build.sh FOLDER OUTPUT.app, where FOLDER holds the server.mjs to run.
set -eu
FOLDER="$1"; OUT="$2"; PLIST="$OUT/Contents/Info.plist"
P=/usr/bin:/bin:/usr/sbin:/sbin; for c in node claude adb; do f="$(command -v $c)" && P="$(dirname "$f"):$P" || true; done
rm -rf "$OUT"; mkdir -p "$OUT/Contents/MacOS"; plutil -create xml1 "$PLIST"
put() { plutil -insert "$1" "-$2" "$3" "$PLIST"; }
put CFBundleIdentifier string local.car-thing-controller; put CFBundleName string "$(basename "$OUT" .app)"; put CFBundleExecutable string controller
put CFBundlePackageType string APPL; put LSUIElement bool true
put ControllerFolder string "$FOLDER"; put ControllerNode string "$(command -v node)"; put ControllerPath string "$P"
clang -fobjc-arc -O2 -Wall -framework Cocoa -framework ServiceManagement "$(dirname "$0")/main.m" -o "$OUT/Contents/MacOS/controller"
codesign --force -s - "$OUT" 2>/dev/null
