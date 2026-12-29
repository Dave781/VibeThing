#!/bin/sh
# Runs on the Car Thing, from startup. If USB drops while the power stays on, as when a hub is unplugged from the computer, the
# device can stay silent until it loses power. So while the controller does not answer, this unplugs and plugs in USB from this side.
# With no computer on USB there is nothing to disturb, so it tries every 30 seconds. With one, adb may be in use for something else,
# so it waits twice as long after each try, up to 5 minutes.
GADGET=/sys/kernel/config/usb_gadget/g1/UDC; PORT="$(ls /sys/class/udc 2>/dev/null | head -1)"
answers() { curl -s -m 5 -o /dev/null http://127.0.0.1:8790/beat; } # any answer will do, even a refusal
plugged() { [ "$(cat "/sys/class/udc/$PORT/state")" = configured ]; }
replug() {
  logger -t usb-recovery "no answer for $quiet seconds, connecting USB again"
  echo "" > "$GADGET"; killall -9 adbd; sleep 1; /usr/bin/adbd & sleep 3; echo "$PORT" > "$GADGET"
}
watch() {
  quiet=0; wait=30
  while sleep 10; do
    if answers; then quiet=0; wait=30; continue; fi
    quiet=$((quiet + 10)); plugged || wait=30
    [ "$quiet" -ge "$wait" ] || continue
    if plugged; then wait=$((wait * 2)); [ "$wait" -le 300 ] || wait=300; fi
    replug; quiet=0
  done
}
[ "${1:-start}" = start ] && watch >/dev/null 2>&1 </dev/null &
