# How it works

[Back to the README](../README.md)

The Car Thing is a small Linux computer with a browser on its screen. VibeThing does almost nothing on it. A service on the Mac reads everything, decides everything, and serves one web page, and the Car Thing shows that page over USB.

```mermaid
flowchart LR
  subgraph mac [Mac]
    files[Claude and Codex files] --> service[Node service]
    helper[Native helper] <--> service
    helper <--> apps[Zoom, Teams, Calendar, volume, lamp, webcam]
  end
  service <-->|USB, through adb| page[Page on the Car Thing]
  service <-->|optional| spotify[Spotify]
```

## Showing a page without a network

The Car Thing has no internet connection here. `adb reverse` makes the Mac's port 8790 appear on the Car Thing as its own. `adb forward` brings the browser's debugging port to the Mac, and one DevTools command, `Page.navigate`, sends the browser to the page. The address holds a key that is new on every run, and the service gives out no data and takes no commands without it.

The page gets the whole state as one stream of server-sent events, and sends back small commands. When the state has not changed, nothing is sent.

Only three things on the Car Thing can change: the standby page, a USB recovery script, and, if you choose, the startup picture.

## Finding sessions

There is no public interface for "which of my sessions needs me", so this puts it together from what is on the Mac, all of it read-only:

- **Claude.** `claude agents --json` says what is running, working, or waiting. Starting that program every few seconds would be wasteful, so it runs only when Claude's own session files have changed, and every five minutes to catch a crash. Titles, and when you last looked, come from the desktop app's records.
- **Codex.** Threads, the unread list, and the thread on screen come from its SQLite databases, opened read-only. Whether a turn is running comes from the end of the session file. Only the last 512 KB is read, because some of those files are hundreds of megabytes.

These are not public formats. An app update can break them, and probably will at some point.

## Pressing call buttons safely

The buttons are pressed through macOS's accessibility interface, so a mistake here would be heard by other people. These rules keep it careful:

- A Teams button must match by its whole label. "Mute all" and "End for all" can never match, and tests hold that in place.
- Zoom's mute and camera use its Meeting menu. Leave opens Zoom's own prompt, and then presses only Leave.
- Presses run one at a time. The screen shows the change as pending until the call app reports it, instead of assuming it worked.
- Presses in the first second of a call are ignored, and so are presses made while the Mac is not answering. They are never sent late.

## Coming back after USB drops

When a hub is unplugged from the computer, the Car Thing can keep its power, lose USB, and stay silent until it is restarted. The Mac cannot fix that, because it no longer sees a device. So a small script on the Car Thing asks the service for an answer every 10 seconds. After 30 seconds without one, it disconnects and connects USB from its own side. In tests on a real one, the screen was back in 33 to 50 seconds.

## Using little power

Each thing is read only as often as the screen you are on needs. With no page connected, only the search for a Car Thing goes on.

| What is read | How often |
|---|---|
| Sessions | Every 5 seconds, and files that have not changed are not read again |
| Zoom call state | Every half second in a call, every 1.5 seconds otherwise |
| Teams window | Every half second in a Teams call. Outside one, every 3 seconds while something uses the microphone, and every 30 seconds otherwise |
| Meetings | Every 5 seconds, or 1.5 while an alert is showing |
| Volume | Every 1.5 seconds on Calls, Music, and the lamp page, every 5 seconds elsewhere |
| Spotify | Every 4 seconds, only on the Music screen |

On an M4 Max with 19 sessions listed and no call, the app, the service, and its helpers together used 0.18 seconds of processor time in 50 seconds, about 0.4% of one core, and about 120 MB of memory.

## Writing for an old browser

The Car Thing has Chromium 69, from 2018. The page is plain HTML, CSS, and JavaScript with no build step, and avoids optional chaining, `??`, and flex `gap`. The whole project has no package dependencies.

## Where things are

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
| `demo/` | The browser demo: the real page and controller, with a made-up Mac. `node demo/build.mjs` puts it in `docs/index.html`. |
| `docs/` | The guides, their photos, and the built demo |
