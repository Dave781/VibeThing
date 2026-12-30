# Troubleshooting

[Back to the README](../README.md). The log is `~/Library/Logs/VibeThing.log`. It is new each time the app starts.

| What you see | What to do |
|---|---|
| "Waiting for the computer" does not go away | Check that VibeThing is in the menu bar, and that `adb devices -l` lists the Car Thing. Then try another cable or port. |
| The log says `Port 8790 is in use` | Another copy, or another program, is using it. Quit that one. [claude-thing](https://github.com/rithkott/claude-thing) uses the same port. |
| "Turn on System & App Protection Override" | Allow VibeThing there, as in [Set up](setup.md#2-install-vibething). If it is already on, turn it off and on. |
| "The call app did not confirm that" | Look at the call window before you press again. Zoom or Teams may have renamed a button. |
| "Your call just started. Press again." | Nothing is wrong. Presses in the first second of a call are ignored, so a press meant for something else cannot unmute you. |
| No meeting alerts | Allow Calendars for VibeThing, and check that the meeting is in the Mac's Calendar app. |
| No Claude sessions | Run `claude agents --json` in a terminal. If that fails, fix it first, or set `claude` in `config.json`. |
| A finished session is missing | It leaves the list once you have looked at it and it is no longer active. |
| Spotify stopped working after some months | Spotify ends the sign-in after 180 days. Tap Connect Spotify again. |

## If the connection drops

Nothing needs pressing. After a replug, the screen comes back by itself.

- **The page** covers itself with the logo and "Waiting for the computer" when it has heard nothing for 15 seconds, so buttons that cannot work are not on the screen. Presses during that time are dropped, never sent late.
- **The Mac** looks for the Car Thing every 4 seconds, and every 15 after a minute. A page that stopped partway through loading is loaded again at the second look.
- **The Car Thing** can stay silent when USB drops but the power does not. `usb-recovery.sh` runs on the device and connects USB again from its side after 30 seconds without an answer from the controller. In tests on a real one, the screen was back in 33 to 50 seconds. If a computer is connected but not running VibeThing, it tries less and less often, up to every 5 minutes. Each try interrupts `adb` for a few seconds.

## Report a bug

[Open an issue](https://github.com/Dave781/VibeThing/issues/new/choose). Take private session and meeting titles out of the log and any photos first.
