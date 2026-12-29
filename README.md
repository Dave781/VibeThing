<h1><picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/VibeThing-reverse.svg">
  <img src="brand/VibeThing.svg" alt="VibeThing" width="320">
</picture></h1>

Turns a Spotify Car Thing into a desk controller for a Mac. It opens on your Claude and Codex sessions, tells you when one needs you, and opens it on the Mac with a tap. It also alerts you to meetings, and controls Zoom and Teams calls, microphone and camera choice, music and volume, Spotify, a Logitech Litra Glow, and a Logitech C920 webcam.

The Car Thing only shows a page. Everything runs on the Mac and reaches the device over USB. Nothing leaves the Mac except requests to Spotify, and only if you connect it.

| | |
|---|---|
| ![The Sessions screen on a Car Thing, listing four finished sessions](docs/sessions.jpg) | ![The Calls screen during a Zoom call, with mute, camera, hand, and leave buttons](docs/calls.jpg) |
| **Sessions.** What needs you, first. | **Calls.** Mute, camera, hand, and leave. |
| ![The Music screen, with play and skip buttons and the volume at 81](docs/music.jpg) | ![A meeting alert that fills the screen](docs/meeting.jpg) |
| **Music.** The knob is the volume. | **Meetings.** An alert you will not miss. |

The session, song, and meeting names in these photos are made up.

## Before you start

- **It changes the software on your Car Thing.** It replaces the web app, adds a startup script, and, if you choose, replaces the startup picture. It makes backups first, but something can still go wrong, and it could leave the Car Thing unusable. You do this at your own risk.
- **It needs custom firmware** that lets `adb` in. This project does not include any, or show how to install it.
- **It has been tried on one Car Thing and one Mac**, with macOS 27.3. Teams has not been tried in a live call, and the Windows version has never been run.
- **It can press buttons in your calls.** Read [what it can do on your Mac](SECURITY.md) before you allow it.
- **It relies on files that are not public formats**, from the Claude and ChatGPT apps. An update to either can break the session list.

## What you need

- A Mac with macOS 14 or later, Node 24.2 or later, and Xcode's command line tools
- `adb` (Android platform tools)
- A Car Thing that shows up in `adb devices -l`
- Claude Code, for Claude sessions. The ChatGPT app, for Codex sessions and ChatGPT chats. Each is optional.

## Set up

1. Download the code, and keep the folder: `git clone https://github.com/Dave781/VibeThing.git`. Run everything below from inside it. If `adb` is not on your PATH, copy `config.example.json` to `config.json` and set its location there.
2. Put the standby page on the Car Thing: `device/install.sh`, then reboot it. This replaces the web app that is there, such as the original DeskThing by Riprod, and saves a copy in `device-backup/` first. To undo it, run `device/install.sh restore device-backup/<folder>`. It also installs a small script that [reconnects USB](#if-the-connection-drops) when it gets stuck.
   - Optional: `node device/logo.mjs` puts the VibeThing logo on the first picture the Car Thing shows when it gets power. It saves the old pictures in `device-backup/`, changes only that one picture, and puts the old ones back if the new one does not save correctly. It works only on custom firmware that stores its pictures without an overall checksum, and changes nothing on any other.
3. Install the Mac app: `npm run install-app`. It puts VibeThing in Applications, opens it, and sets it to start when you log in.
4. Allow VibeThing in two places in System Settings, Privacy & Security:
   - **Calendars**, for meeting alerts.
   - **System & App Protection Override**, for the call buttons. Choose Zoom and Teams, and set each to Always. Before macOS 27.3 it was one switch for every app, called Accessibility in older versions. Play and pause, and noticing when you close an alert on the Mac, use the same permission and may need more than those two apps.
5. To choose which calendar alerts you, see [Meeting alerts](#meeting-alerts).

The app starts the controller again if it crashes. To stop it, click its icon in the menu bar and choose Quit. The Car Thing goes back to its standby page. To stop it starting at login, turn it off in System Settings, General, Login Items. Its log is `~/Library/Logs/VibeThing.log`, new each time the app starts.

- Keep this folder: the app runs the code in it. After changing the code, quit the app and open it again.
- Run `npm run install-app` again after moving this folder, changing Node versions, or changing `native/helper.m`. If the app itself changed, macOS may ask for both permissions again. If VibeThing is already on in those lists but does not work, turn it off and on.
- Force Quit leaves the controller running behind the app. Use Quit.
- To run it in a terminal instead, use `npm run build` once, then `npm start`.

### Remove it

1. Quit VibeThing from the menu bar, then move it from Applications to the Trash.
2. Put your old Car Thing software back: `device/install.sh restore device-backup/<folder>`, with the oldest folder. This also removes the USB script. If you changed the startup picture, run `node device/logo.mjs restore device-backup/<file>.img` with the oldest file.
3. If you connected Spotify, remove its sign-in: `security delete-generic-password -s vibething-spotify`.

### Windows: not tested

The `windows` folder holds a Windows version of the app and helper. **It has never been built or run**, so expect to fix things before it works. It is written to use the C# compiler that comes with Windows. The page and most of the service are shared with the Mac.

With Node 24 and `adb` on your PATH, `npm run install-app:windows` should build it, open it, and start it at sign-in. What to know before trying it:

- The Zoom button names are a guess. The Teams ones are [button IDs recorded in 2022](https://tdalon.blogspot.com/2022/07/ahk-teams-uiautomation.html).
- The camera is chosen in Zoom itself, not from the Car Thing.
- There are no meeting alerts.
- `device/install.sh` and the `native` and `app` tests are for the Mac only.

## If the connection drops

Nothing needs pressing. After a replug, the screen comes back by itself.

- **The page** covers itself with the logo and "Waiting for the computer" when it has heard nothing for 15 seconds, so buttons that cannot work are not on the screen. Presses during that time are dropped, never sent late.
- **The Mac** looks for the Car Thing every 4 seconds, and every 15 after a minute.
- **The Car Thing** can stay silent when USB drops but the power does not. `usb-recovery.sh` runs on the device and connects USB again from its side after 30 seconds without an answer from the controller. In tests on a real one, the screen was back in 33 to 50 seconds. If a computer is connected but not running VibeThing, it tries less and less often, up to every 5 minutes. Each try interrupts `adb` for a few seconds.

## Controls

The icons along the top are Sessions, Calls, Music, Desk, and Settings, each under its button. During a call, the last one is the microphone, and turns red with a line through it when you are muted. Icon buttons keep their names for screen readers.

| Control | Sessions | Calls | Music | Desk | Settings |
|---|---|---|---|---|---|
| Top button | 1 | 2 | 3, and again for Spotify | 4, and again for the next page: lamp, webcam, settings | 5, or in Desk during a call |
| Turn knob | Choose a session | Volume | Volume | Brightness or zoom | Try a color scheme |
| Press knob | Open it on the Mac | Mute mic | Play or pause | Lamp on or off, or zoom to 1.0x | Done |

- The button by the knob goes back one screen at a time, and so does the arrow on the screen. In a list, it closes the list first.
- Joining a Zoom or Teams call opens Calls, once per call. Press the button by the knob to go back to where you were.
- During a call, the fifth button mutes the microphone from any screen. The icon under it always shows what it does.
- Call buttons ignore presses for a second after a call starts, so a press meant for something else cannot unmute you.
- After two minutes without use, it returns to Sessions, unless you are in a call.
- A tap counts even if your finger rests, rolls a little, or lands just beside a button. Sliding off a button cancels it, and so does resting on it for more than two seconds.
- On Calls, tap Microphone or Camera to choose another one. Leave needs two taps.

## Sessions

The list holds the Claude and Codex sessions that are active on this Mac, plus any that finished and you have not looked at yet. Claude's own list, `claude agents`, says which of its sessions are active. A Codex thread counts while Codex has it open. The dot on the left of each one says where it stands. Amber, blue, and the ring match the Claude app.

| Dot | Shown as | Claude | Codex |
|---|---|---|---|
| Amber | Needs you. Blinks slowly until you answer, and is smaller once you have looked at it. | Waiting for permission, or asked a question | Asked a question |
| Blue | Finished | Ended in the last day, after you last looked at it | Marked unread by the app in the last day |
| Violet | Working | A turn is running | A turn is running |
| Empty ring | Open, with nothing to check | You have looked at it since it ended | You have read it |

An icon on the right shows only when there is something to say:

| Icon | Shown on |
|---|---|
| Chat bubble | A ChatGPT chat |
| Branch | A Claude session that worked on a branch with no pull request yet |
| Pull request | A Claude session with an open pull request. This one wins over a branch. |
| None | Everything else, including code that was merged or closed. Codex does not save whether a pull request is open, so its sessions have none. |

- ChatGPT chats from the last 24 hours are listed, and a tap opens one in the ChatGPT app. They never alert you or count in the dot, because ChatGPT's list does not say which are unread.
- Claude chats are not listed. The copy that the Claude app keeps on the Mac can be a day old.
- **Needs you** puts sessions in this order: needs you, finished, needs you but you have already looked, working, then the rest. Within each, the one that finished last is first. Looking at a session, on the Mac or by opening it from here, moves it down. It leaves the list only when it is no longer active.
- **Recent**, **App**, and **Name** show the same sessions in another order. The choice is remembered.
- The bubble color is the app: a purple tint for Claude, and a blue one for Codex and ChatGPT, which share an app.
- Scroll with a finger or the knob. When something needs you, it is already selected, so one press opens it.

A dot in the top left corner, on the Sessions button, shows on every screen:

| Dot | Means | Also |
|---|---|---|
| Amber and flashing, with a count | A session needs you | An alert that opens it when tapped |
| Blue and solid, with a count | A session finished | Nothing else |

- To clear the dot, tap that corner, press the first button, or look at the session on the Mac. Active sessions stay in the list.
- The dot comes back only when a session asks again or finishes. Sessions that finished before the controller started do not count.
- A scheduled task that ran several times is one row.
- Codex can import your Claude sessions. Those copies stay hidden until you use one in Codex, so nothing is listed twice.
- Everything is read-only. Claude's status comes from `claude agents --json`, and titles come from the desktop app's own records. Codex and ChatGPT come from their app's local databases and session files. Those files are not a public format, so an app update could change them.
- Codex does not save approval requests anywhere this can read, so a Codex session waiting for approval shows as working, and as idle after 30 minutes without activity.
- Sessions that run only in the cloud, in Claude or ChatGPT, are not included, because the local records this reads do not show them.

## Meeting alerts

An alert comes up ten minutes before a meeting, on whatever screen you are on. When the meeting is starting, it flashes, and it goes away five minutes in.

| To clear it | What happens |
|---|---|
| Tap it | It is gone from the Car Thing. The Mac's own alert stays. |
| Close the alert on the Mac | It clears here too. A banner that hides by itself does not count. |
| Join a call, from three minutes before the start | It clears by itself |

- Clearing the early alert does not cancel the one at the start, so you still get a flash when the meeting begins. Neither does joining a call earlier than that, since it may be a different one.
- The Mac's Calendar alerts stay until you close them, unless you changed that in System Settings, Notifications.
- During a call the alert stays small and never covers the call buttons. The rest of the time, a meeting that is starting fills the screen, and pressing the knob or the back button clears it too.
- Meetings come from the calendars in the Mac's Calendar app. For a Google calendar, add the account in System Settings, Internet Accounts, and turn on Calendars.
- To be alerted by one calendar only, set `calendar` in `config.json` to its name. For a Google account's main calendar, that is the email address.
- A calendar entry with nobody else invited and no call link shows here only when the Mac alerts you to it.
- Alerts the Mac shows from Calendar, or from Google Calendar in a browser, appear here as well, even for a calendar VibeThing cannot read. It only reads them, and never closes one on the Mac. Reading them uses the same permission as the call buttons. Every other notification is ignored, and its text goes nowhere.

## Color schemes

Choose Auto, Light, or Dark in Settings, which is the fifth button, or the last page of Desk during a call. Auto follows the Mac, and changes within about five seconds of it. In Settings, each column is a family, with its light half above its dark one. Picking either half sets both, so Auto keeps the pair together. The last row has no light half.

| Scheme | Mode | For |
|---|---|---|
| Violet (default) | Light and dark | White with purple, and near black with lavender |
| Aqua | Light and dark | White with teal, and deep sea with aqua. Built on [Pantone's color for 2027](https://www.pantone.com/color-finder/14-4812-tcx), Aqua Splash. |
| Luminous | Light and dark | White with electric blue, and midnight with pale blue. Built on [WGSN and Coloro's color for 2027](https://www.wgsn.com/en/blogs/colour-year-2027-luminous-blue), Luminous Blue, with their Pop Pink. Both are approximate, not official screen values. |
| Harbor | Dark | Most rooms. Navy and pale blue. |
| Lamplight | Dark | The original green |
| Night | Dark | Dark rooms. Black, with dim, warm text. |

Amber for needs you and blue for finished are the Claude app's own colors, and are the same in every scheme. Working is violet, deeper on the light schemes. The app shows it in gray, which looks too much like the empty ring from across a desk. Red is only for a muted microphone or speaker, and for Leave.

`npm run test:unit` checks every scheme. Text must meet a contrast of 4.5 to 1, and 7 to 1 for main text. The colors for finished and needs you, and for Claude and Codex, must also stay apart for normal vision and three kinds of color blindness. To add a scheme, add it to `web/themes.css`, `THEMES` in `lib/controller.mjs`, and the settings section of `web/index.html`.

## Music and Spotify

Music opens on **This computer**: whatever is playing on the Mac, in any app, with the knob as its volume. Tap **Spotify** at the top, or press the Music button again, for Spotify's own controls: playlists, likes, and choosing which speaker plays.

To connect Spotify:

1. On the Spotify side of the Music screen, tap Connect Spotify. A page opens on the Mac.
2. Follow its steps to make a Client ID. Spotify [requires Premium](https://developer.spotify.com/documentation/web-api/concepts/access-tiers) for this.
3. Choose Agree on Spotify's page.

The sign-in is kept in the macOS Keychain. Spotify [ends it after 180 days](https://developer.spotify.com/documentation/web-api/tutorials/refreshing-tokens), and then the Music screen asks you to sign in again. When Spotify plays on another speaker, the knob on the Spotify side controls that speaker. To use a different Client ID, delete `spotifyClientId` from `config.json` and restart.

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
| `npm run test:unit` | Controller logic, session and meeting rules, color schemes, Spotify sign-in and errors, request security, and USB link |
| `npm run test:native` | Which call-window labels may be pressed. "End for all" and "Mute all" must never match. Also which screen alerts may be read out, and which calendar entries count as meetings. |
| `npm run test:app` | The Mac app: starting, restarting after a crash, quitting, its log, its icon, what it asks permission for, and the installer. It builds the real app and runs a stand-in controller. |
| `npm run test:e2e` | The real page and server in Chrome, with fake hardware and real touch input. Set `CHROME` if Chrome is not in Applications. |

## How it fits together

| Path | Job |
|---|---|
| `app/` | The Mac app and its installer |
| `server.mjs` | Starts everything |
| `lib/controller.mjs` | State, every action the page may ask for, and how often each thing is read |
| `lib/sessions.mjs` | Finds Claude and Codex sessions, and ChatGPT chats |
| `lib/meetings.mjs` | Decides which meeting to show, and when it is cleared |
| `lib/spotify.mjs`, `lib/vault.mjs` | Spotify, and its sign-in in the Keychain |
| `lib/web.mjs` | Web server on 127.0.0.1 only, with a new key on every run |
| `lib/device.mjs` | Finds the Car Thing and keeps it on the page |
| `lib/helper.mjs` | Talks to the native helper |
| `lib/platform.mjs` | What differs between the Mac and Windows |
| `native/helper.m` | Volume, light, webcam, call buttons, media keys, and calendars |
| `native/nowplaying.js` | Reads the current track from macOS |
| `windows/` | The Windows app and helper. Not tested. |
| `web/` | The page, written for the Car Thing's Chromium 69. `touch.js` handles finger taps. |
| `brand/` | The logo for light and dark backgrounds, and the app, menu bar, browser, and Windows icons |
| `device/` | Standby page, USB recovery, startup picture, and their installers |
| `docs/` | Photos for this page |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems the way [SECURITY.md](SECURITY.md) says.

## License and credits

The code is under the [MIT license](LICENSE). It was built with Claude Code.

- The icons are from [Font Awesome Free](https://fontawesome.com/license/free), under CC BY 4.0.
- The Litra commands come from [litra-rs](https://docs.rs/crate/litra/3.3.0/source/src/lib.rs), under the MIT license.
- [Riprod's DeskThing](https://github.com/ItsRiprod/DeskThing) is a separate project for the same device. If you have it, VibeThing takes its place.

VibeThing is not made, approved, or supported by Spotify, Anthropic, OpenAI, Zoom, Microsoft, Logitech, or Apple. Their names and marks belong to them.
