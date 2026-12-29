#!/bin/sh
# Builds the Mac app: app/build.sh FOLDER OUTPUT.app, where FOLDER holds the server.mjs to run.
set -eu
FOLDER="$1"; OUT="$2"; PLIST="$OUT/Contents/Info.plist"; RES="$OUT/Contents/Resources"; HERE="$(dirname "$0")"; BRAND="$HERE/../brand"
P=/usr/bin:/bin:/usr/sbin:/sbin; for c in node claude adb; do f="$(command -v $c)" && P="$(dirname "$f"):$P" || true; done
rm -rf "$OUT"; mkdir -p "$OUT/Contents/MacOS" "$RES/app.iconset"; plutil -create xml1 "$PLIST"
put() { plutil -insert "$1" "-$2" "$3" "$PLIST"; }
put CFBundleIdentifier string local.vibething; put CFBundleName string "$(basename "$OUT" .app)"; put CFBundleExecutable string controller
put CFBundlePackageType string APPL; put LSUIElement bool true; put CFBundleIconFile string app
put NSCalendarsFullAccessUsageDescription string "VibeThing shows your upcoming meetings on the Car Thing."
put ControllerFolder string "$FOLDER"; put ControllerNode string "$(command -v node)"; put ControllerPath string "$P"
size() { sips -z "$1" "$1" "$BRAND/VibeThing-app.png" --out "$RES/app.iconset/icon_$2.png" >/dev/null; }
for s in 128 256 512; do size $s ${s}x$s; size $((s * 2)) ${s}x$s@2x; done # none smaller: macOS does not see their rounded square and adds a gray plate
iconutil -c icns "$RES/app.iconset"; rm -r "$RES/app.iconset"; cp "$BRAND"/VibeThingTemplate*.png "$RES"
clang -fobjc-arc -O2 -Wall -framework Cocoa -framework EventKit -framework ServiceManagement "$HERE/main.m" -o "$OUT/Contents/MacOS/controller"
codesign --force -s - "$OUT" 2>/dev/null
