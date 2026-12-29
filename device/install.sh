#!/bin/sh
# Installs the standby page on a Car Thing, replacing whatever web app is there (for example the original DeskThing by Riprod),
# and usb-recovery.sh, which reconnects USB when it gets stuck.
#   device/install.sh                  back up the current web app, then install both
#   device/install.sh restore FOLDER   put a backed-up web app back, and remove the recovery
# Needs adb. Set ADB=/path/to/adb if it is not on your PATH.
set -eu
cd "$(dirname "$0")/.."
ADB="${ADB:-adb}"; APP=/usr/share/qt-superbird-app; NEW=device/webapp; RECOVERY=/etc/init.d/S96usb-recovery
SERIAL="${SERIAL:-$("$ADB" devices -l | awk '/model:Car_Thing/ { print $1; exit }')}"
[ -n "$SERIAL" ] || { echo "No Car Thing found over USB." >&2; exit 1; }
on_device() { "$ADB" -s "$SERIAL" shell "$1" </dev/null | tr -d '\r'; }
sums_device() { on_device "cd $1 && find . -type f | sort | xargs md5sum" | awk '{ print $1, $2 }'; }
sums_local() { (cd "$1" && find . -type f | LC_ALL=C sort | while read -r f; do echo "$(md5 -q "$f") $f"; done); }
same() { [ "$(sums_device "$1" | LC_ALL=C sort)" = "$(sums_local "$2" | LC_ALL=C sort)" ]; }

if [ "${1:-}" = restore ]; then
  NEW="${2:?Give the backup folder to restore}"
else
  BACKUP="device-backup/$(date +%Y%m%d-%H%M%S)"; mkdir -p device-backup
  "$ADB" -s "$SERIAL" pull "$APP/webapp" "$BACKUP" >/dev/null
  same "$APP/webapp" "$BACKUP" || { echo "The backup does not match the device. Nothing was changed." >&2; exit 1; }
  echo "Backed up the current web app to $BACKUP"
fi
[ -f "$NEW/index.html" ] || { echo "$NEW has no index.html. Nothing was changed." >&2; exit 1; }

trap 'on_device "sync; mount -o remount,ro /" >/dev/null' EXIT
on_device "mount -o remount,rw / && rm -rf $APP/webapp.new && mkdir $APP/webapp.new" >/dev/null
"$ADB" -s "$SERIAL" push "$NEW/." "$APP/webapp.new/" >/dev/null
same "$APP/webapp.new" "$NEW" || { on_device "rm -rf $APP/webapp.new" >/dev/null; echo "The copy did not arrive intact. The old web app is still in place." >&2; exit 1; }
on_device "mv $APP/webapp $APP/webapp.old && mv $APP/webapp.new $APP/webapp && rm -rf $APP/webapp.old" >/dev/null
same "$APP/webapp" "$NEW" || { echo "The web app on the device is not the one that was sent. Run this again." >&2; exit 1; }
if [ "${1:-}" = restore ]; then on_device "rm -f $RECOVERY" >/dev/null; else
  "$ADB" -s "$SERIAL" push device/usb-recovery.sh "$RECOVERY.new" >/dev/null
  [ "$(on_device "md5sum $RECOVERY.new" | cut -d' ' -f1)" = "$(md5 -q device/usb-recovery.sh)" ] || { on_device "rm -f $RECOVERY.new" >/dev/null; echo "The standby page is installed, but the USB recovery did not arrive intact. Run this again." >&2; exit 1; }
  on_device "chmod 755 $RECOVERY.new && mv $RECOVERY.new $RECOVERY" >/dev/null
fi
echo "Installed. Reboot the Car Thing to see it."
