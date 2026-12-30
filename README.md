<h1><picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/VibeThing-reverse.svg">
  <img src="brand/VibeThing.svg" alt="VibeThing" width="320">
</picture></h1>

**Turns a Spotify Car Thing into a desk controller for Claude and Codex sessions, meetings, calls, and music on a Mac.**

![A Car Thing on a desk, listing four finished sessions, with a count of 4 beside the knob](docs/sessions.jpg)

Spotify switched off the Car Thing in December 2024, but its knob, buttons, and touchscreen still work. VibeThing uses them on your desk. When a Claude or Codex session needs you, an alert shows, and one press opens that session on the Mac.

The Car Thing only shows a page. Everything runs on the Mac and reaches the device over USB. VibeThing has no account, no cloud service, and no tracking. It sends requests only to Spotify, and only if you connect it.

## What it does

| | |
|---|---|
| ![The Calls screen during a Zoom call, with mute, camera, hand, and leave buttons](docs/calls.jpg) | ![A meeting alert that fills the screen](docs/meeting.jpg) |
| **Calls.** Mute, camera, hand, and leave, for Zoom and Teams. | **Meetings.** An alert ten minutes before, and a flash at the start. |
| ![The Music screen, with play and skip buttons and the volume at 81](docs/music.jpg) | **Also**<br>Microphone and camera choice<br>[Spotify](https://open.spotify.com) playlists, likes, and speakers<br>Logitech Litra Glow lamp<br>Logitech C920 webcam zoom and picture<br>Nine color schemes that can follow the Mac's light and dark mode |
| **Music.** Whatever is playing on the Mac. The knob is the volume. | |

The session, song, and meeting names in these photos are made up. The [guide](docs/guide.md) covers every screen and control.

**No Car Thing? [Try the demo in your browser](https://dave781.github.io/VibeThing/).** It runs the real page and controller with a made-up Mac.

## Before you start

- **It changes the software on your Car Thing.** It replaces the web app, adds a startup script, and, if you choose, replaces the startup picture. It makes backups first, but something can still go wrong, and it could leave the Car Thing unusable. You do this at your own risk.
- **It needs custom firmware** that lets `adb` in. This project does not include any. [Set up](docs/setup.md#1-get-a-car-thing-that-adb-can-reach) says where to find it and how to check yours.
- **It has been tried on one Car Thing and one Mac**, with macOS 27.3. Teams has not been tried in a live call, and the Windows version has never been run.
- **It can press buttons in your calls.** Read [what it can do on your Mac](SECURITY.md) before you allow it.
- **It relies on files that are not public formats**, from the Claude and ChatGPT apps. An update to either can break the session list.

## Quick start

You need macOS 14 or later, Node 24.2 or later, Xcode's command line tools, `adb`, and a Car Thing that shows up in `adb devices -l`. Claude Code is needed only for Claude sessions, and the ChatGPT app only for Codex sessions and ChatGPT chats.

```sh
git clone https://github.com/Dave781/VibeThing.git
cd VibeThing
device/install.sh      # backs up the Car Thing's web app, then replaces it
adb reboot
npm run install-app    # builds the Mac app, opens it, and starts it at login
```

Then allow VibeThing under Calendars and System & App Protection Override in System Settings, Privacy & Security. [Set up](docs/setup.md) explains each step, and how to [remove it](docs/setup.md#remove-it).

## How it works

A small Node service on the Mac reads your sessions, calls, and calendar, and serves one web page. `adb` carries that page to the Car Thing's own browser, so the device needs no network. There are no package dependencies. With no call going on, it used about 0.4% of one processor core on an M4 Max.

[How it works](docs/how-it-works.md) covers how sessions are found, how call buttons are pressed safely, and how the Car Thing recovers when USB drops.

## Documents

| Read | For |
|---|---|
| [Set up](docs/setup.md) | Firmware, installing, permissions, Spotify, settings, removing it, and Windows |
| [Guide](docs/guide.md) | Every screen, button, dot, and alert |
| [Troubleshooting](docs/troubleshooting.md) | Messages and what to do about them |
| [How it works](docs/how-it-works.md) | The design, and where things are in the code |
| [Security](SECURITY.md) | What it can do on your Mac, its known limits, and reporting a problem |
| [Contributing](CONTRIBUTING.md) | Tests, and the rules of the code |

## Similar projects

- [DeskThing](https://github.com/ItsRiprod/DeskThing), by Riprod, turns the Car Thing into a desk display with apps you can add. It is a separate project. If you have it, VibeThing takes its place.
- [claude-thing](https://github.com/rithkott/claude-thing) also shows Claude Code sessions on a Car Thing, and can approve or deny permission requests from the dial, which VibeThing cannot. It is built on the Nocturne firmware.
- [Nocturne](https://github.com/usenocturne/nocturne) is custom firmware that keeps the Car Thing a music player.

## License and credits

The code is under the [MIT license](LICENSE). It was built with Claude Code.

- The icons are from [Font Awesome Free](https://fontawesome.com/license/free), under CC BY 4.0.
- The Litra commands come from [litra-rs](https://docs.rs/crate/litra/3.3.0/source/src/lib.rs), under the MIT license.
- Song names, covers, and playlists on the Spotify side of the Music screen come from [Spotify](https://open.spotify.com). The Spotify logo marks them. It belongs to Spotify and is not covered by this project's license.

VibeThing is not made, approved, or supported by Spotify, Anthropic, OpenAI, Zoom, Microsoft, Logitech, or Apple. Their names and marks belong to them.
