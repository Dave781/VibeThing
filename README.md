# DeskThing

A separate project from [Riprod's DeskThing](https://github.com/ItsRiprod/DeskThing), which it replaces on the device.

Turns a Spotify Car Thing into a desk controller for a Mac. It opens on your Claude and Codex sessions, tells you when one needs you, and opens it on the Mac with a tap. It also controls Zoom and Teams calls, microphone and camera choice, Spotify, volume, a Logitech Litra Glow, and a Logitech C920 webcam.

The Car Thing only shows a page. Everything runs on the Mac and reaches the device over USB. Nothing leaves the Mac except requests to Spotify, and only if you connect it.

## What you need

- A Mac with Node 24 or later and Xcode's command line tools
- `adb` (Android platform tools)
- A Car Thing that shows up in `adb devices -l`

## Set up

1. If `adb` is not on your PATH, copy `config.example.json` to `config.json` and set its location there.
2. Put the standby page on the Car Thing: `device/install.sh`, then reboot it. This replaces the web app that is there, such as the original DeskThing by Riprod, and saves a copy in `device-backup/` first. To undo it, run `device/install.sh restore device-backup/<folder>`.
3. Install the Mac app: `npm run install-app`. It puts DeskThing in your home folder's Applications, opens it, and sets it to start when you log in.
4. For the call buttons, allow DeskThing in System Settings, Privacy & Security, Accessibility.

The app starts the controller again if it crashes. To stop it, click its icon in the menu bar and choose Quit. The Car Thing goes back to its standby page. To stop it starting at login, turn it off in System Settings, General, Login Items. Its log is `~/Library/Logs/DeskThing.log`, new each time the app starts.

- Keep this folder: the app runs the code in it. After changing the code, quit the app and open it again.
- Run `npm run install-app` again after moving this folder, changing Node versions, or changing `native/helper.m`. If the app itself changed, macOS may ask for Accessibility again.
- Force Quit leaves the controller running behind the app. Use Quit.
- To run it in a terminal instead, use `npm run build` once, then `npm start`.

### Windows: not tested

The `windows` folder holds a Windows version of the app and helper. **It has never been built or run**, so expect to fix things before it works. It is written to use the C# compiler that comes with Windows. The page and most of the service are shared with the Mac.

With Node 24 and `adb` on your PATH, `npm run install-app:windows` should build it, open it, and start it at sign-in. What to know before trying it:

- The Zoom button names are a guess. The Teams ones are [button IDs recorded in 2022](https://tdalon.blogspot.com/2022/07/ahk-teams-uiautomation.html).
- The camera is chosen in Zoom itself, not from the Car Thing.
- `device/install.sh` and the `native` and `app` tests are for the Mac only.

## Controls

| Control | Sessions | Calls | Music | Desk | Settings |
|---|---|---|---|---|---|
| Top button | 1 | 2 | 3 | 4, and again for the next page: light, webcam, settings | 5, or in Desk during a call |
| Turn knob | Choose a session | Volume | Volume | Brightness or zoom | Try a color scheme |
| Press knob | Open it on the Mac | Mute mic | Play or pause | Light on or off, or zoom to 1.0x | Done |

- The button by the knob goes back one screen at a time, and so does the arrow on the screen. In a list, it closes the list first.
- Joining a Zoom or Teams call opens Calls, once per call. Press the button by the knob to go back to where you were.
- During a call, the fifth button mutes the microphone from any screen. The label under it always says what it does.
- Call buttons ignore presses for a second after a call starts, so a press meant for something else cannot unmute you.
- After two minutes without use, it returns to Sessions, unless you are in a call.
- On Calls, tap Microphone or Camera to choose another one. Leave needs two taps.

## Sessions

| Shown as | Claude | Codex |
|---|---|---|
| Needs you | Waiting for permission, or asked a question | Ended on a question you have not read |
| Finished | Ended in the last day, after you last looked at it | Marked unread by the app in the last day |
| Working | A turn is running | A turn is running |

- Sessions that need you come first, then the rest by most recent. The buttons above the list change the order, and the choice is remembered.
- The bubble color is the app: purple for Claude, green for Codex.
- The circle on the left is the priority: the alert color when it needs you, the finished color when it is done, and a ring while it is working.
- Scroll with a finger or the knob. When something needs you, it is already selected, so one press opens it.

A dot in the top left corner, on the Sessions button, shows on every screen:

| Dot | Means | Also |
|---|---|---|
| Flashing, with a count | A session needs you | An alert that opens it when tapped |
| Solid, in another color, with a count | A session finished | Nothing else |

- To clear the dot, tap that corner, press the first button, or look at the session on the Mac. The sessions stay in the list, so clearing never hides one that is still waiting.
- The dot comes back only when a session asks again or finishes. Sessions that finished before the controller started do not count.
- A scheduled task that finished several times is one row.
- Everything is read-only. Claude's status comes from `claude agents --json`, and titles come from the desktop app's own records. Codex comes from its local database and session files. Those files are not a public format, so an app update could change them.
- Codex does not save approval requests anywhere this can read, so a Codex session waiting for approval shows as working, and drops off after 30 minutes without activity.
- ChatGPT chats that run in the cloud are not included.

## Color schemes

Choose Auto, Light, or Dark in Settings, which is the fifth button, or the last page of Desk during a call. Auto follows the Mac, and changes a second or two after it does. Each mode remembers its own scheme.

| Scheme | Mode | For |
|---|---|---|
| Harbor (default) | Dark | Most rooms. The widest gap between "finished" and "needs you" among the dark schemes. |
| Lamplight | Dark | The original green |
| Night | Dark | Dark rooms. Black, with dim, warm text. |
| Paper (default) | Light | Bright rooms |

`npm run test:unit` checks every scheme. Text must meet a contrast of 4.5 to 1, and 7 to 1 for main text. The colors for finished and needs you, and for Claude and Codex, must also stay apart for normal vision and three kinds of color blindness. To add a scheme, add it to `web/themes.css`, `THEMES` in `lib/controller.mjs`, and the settings section of `web/index.html`.

## Spotify

Without connecting anything, Music shows and controls whatever macOS says is playing. Connecting Spotify adds playlists, likes, and choosing which speaker plays.

1. On the Music screen, tap Connect Spotify. A page opens on the Mac.
2. Follow its steps to make a Client ID. Spotify [requires Premium](https://developer.spotify.com/documentation/web-api/concepts/access-tiers) for this.
3. Choose Agree on Spotify's page.

The sign-in is kept in the macOS Keychain. Spotify [ends it after 180 days](https://developer.spotify.com/documentation/web-api/tutorials/refreshing-tokens), and then the Music screen asks you to sign in again. When Spotify plays on another speaker, the knob controls that speaker. To use a different Client ID, delete `spotifyClientId` from `config.json` and restart.

## Good to know

- Mute shows "Muting" until the call app confirms it. In a live Zoom call that took about a second, and so did showing a mute made on the Mac.
- Choosing a microphone changes it for the whole Mac, and sets Zoom to follow the Mac.
- macOS has no system-wide camera setting, so choosing a camera works only during a Zoom call.
- In a live Zoom call, mute, camera on and off, and raise hand have been tested. Leave, and choosing a microphone, have not.
- Teams support has not been tried in a live call yet. It presses the buttons in the Teams window, because Teams [is removing](https://github.com/ferenyl/Teams.ThirdPartyAppApi) its device connection.
- Call buttons are found by their English names. A Zoom or Teams update that renames them can break a button.

## Tests

`npm test` runs all four sets. They need no packages and do not touch your calls, devices, or settings.

| Command | Covers |
|---|---|
| `npm run test:unit` | Controller logic, session rules, color schemes, Spotify sign-in and errors, request security, and USB link |
| `npm run test:native` | Which call-window labels may be pressed. "End for all" and "Mute all" must never match. |
| `npm run test:app` | The Mac app: starting, restarting after a crash, quitting, and its log. It builds the real app and runs a stand-in controller. |
| `npm run test:e2e` | The real page and server in Chrome, with fake hardware. Set `CHROME` if Chrome is not in Applications. |

## How it fits together

| Path | Job |
|---|---|
| `app/` | The Mac app and its installer |
| `server.mjs` | Starts everything and sets how often things are checked |
| `lib/controller.mjs` | State, and every action the page may ask for |
| `lib/sessions.mjs` | Finds Claude and Codex sessions |
| `lib/spotify.mjs`, `lib/vault.mjs` | Spotify, and its sign-in in the Keychain |
| `lib/web.mjs` | Web server on 127.0.0.1 only, with a new key on every run |
| `lib/device.mjs` | Finds the Car Thing and keeps it on the page |
| `lib/helper.mjs` | Talks to the native helper |
| `lib/platform.mjs` | What differs between the Mac and Windows |
| `native/helper.m` | Volume, light, webcam, call buttons, and media keys |
| `native/nowplaying.js` | Reads the current track from macOS |
| `windows/` | The Windows app and helper. Not tested. |
| `web/` | The page, written for the Car Thing's Chromium 69 |
| `device/` | Standby page and its installer |

The Litra commands come from [litra-rs](https://docs.rs/crate/litra/3.3.0/source/src/lib.rs).
