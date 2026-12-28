# Car Thing controller

Turns a Spotify Car Thing into a desk controller for a Mac: Zoom and Teams calls, microphone and camera choice, music, volume, a Logitech Litra Glow, and a Logitech C920 webcam.

The Car Thing only shows a page. Everything runs on the Mac and reaches the device over USB, so there is nothing to sign in to and nothing leaves the Mac.

## What you need

- A Mac with Node 22 or later and Xcode's command line tools
- `adb` (Android platform tools)
- A Car Thing that shows up in `adb devices -l`

## Set up

1. Build the helper: `npm run build`
2. If `adb` is not on your PATH, copy `config.example.json` to `config.json` and set its location there.
3. Put the standby page on the Car Thing: `device/install.sh`, then reboot it. This replaces the web app that is there, such as DeskThing, and saves a copy in `device-backup/` first. To undo it, run `device/install.sh restore device-backup/<folder>`.
4. Start the controller: `npm start`
5. For call buttons, allow the app that starts it (such as Terminal) in System Settings, Privacy & Security, Accessibility.

Press Control-C to stop. The Car Thing goes back to its standby page.

## Controls

| Control | Calls | Music | Light | Camera |
|---|---|---|---|---|
| Top button | 1 | 2 | 3 | 4 |
| Turn knob | Volume | Volume | Brightness | Zoom |
| Press knob | Mute mic | Play or pause | On or off | Zoom to 1.0x |

- The small fifth button mutes the call microphone from any screen.
- The button by the knob goes back to Calls.
- On Calls, tap Microphone or Camera to choose another one. Turn the knob to move, press it to select.
- Leave needs two taps.

## Good to know

- Mute shows "Muting" until the call app confirms it. In a live Zoom call that took about a second, and so did showing a mute made on the Mac.
- Choosing a microphone changes it for the whole Mac, and sets Zoom to follow the Mac.
- macOS has no system-wide camera setting, so choosing a camera works only during a Zoom call.
- Call buttons are found by their English names. A Zoom or Teams update that renames them can break a button.
- In a live Zoom call, mute, camera on and off, and raise hand have been tested. Leave, and choosing a microphone, have not.
- Teams support has not been tried in a live call yet. It presses the buttons in the Teams window, because Teams [is removing](https://github.com/ferenyl/Teams.ThirdPartyAppApi) its device connection.

## Tests

`npm test` runs all three sets. They need no packages and do not touch your calls, devices, or settings.

| Command | Covers |
|---|---|
| `npm run test:unit` | Controller logic, request security, helper protocol, and USB link |
| `npm run test:native` | Which call-window labels may be pressed. "End for all" and "Mute all" must never match. |
| `npm run test:e2e` | The real page and server in Chrome, with fake hardware. Set `CHROME` if Chrome is not in Applications. |

## How it fits together

| Path | Job |
|---|---|
| `server.mjs` | Starts everything and sets how often things are checked |
| `lib/controller.mjs` | State, and every action the page may ask for |
| `lib/web.mjs` | Web server on 127.0.0.1 only, with a new key on every run |
| `lib/device.mjs` | Finds the Car Thing and keeps it on the page |
| `lib/helper.mjs` | Talks to the native helper |
| `native/helper.m` | Volume, light, webcam, call buttons, and media keys |
| `native/nowplaying.js` | Reads the current track from macOS |
| `web/` | The page, written for the Car Thing's Chromium 69 |
| `device/` | Standby page and its installer |

The Litra commands come from [litra-rs](https://docs.rs/crate/litra/3.3.0/source/src/lib.rs).
