# Set up

[Back to the README](../README.md).

## 1. Get a Car Thing that adb can reach

Spotify's own software does not let a computer in, so the Car Thing needs custom firmware. This project does not include any. [iFixit's guide](https://www.ifixit.com/Guide/How+to+Install+Custom+Firmware+onto+Car+Thing/178814) installs the firmware that Riprod's DeskThing uses, from a browser. Stop when it reaches the DeskThing server, which VibeThing does not need. VibeThing has been tried on one Car Thing, which ran DeskThing before. Its exact firmware version is not known, so check yours with the table below.

Installing firmware can leave a Car Thing unusable. Read the whole guide before you start.

VibeThing needs three things from the firmware. With the Car Thing plugged in, check them from the Mac:

| Check | You should see |
|---|---|
| `adb devices -l` | A line with `device` and `model:Car_Thing` |
| `adb shell ls /usr/share/qt-superbird-app/webapp` | `index.html` among the files |
| `adb forward tcp:22222 tcp:2222`, then `curl http://127.0.0.1:22222/json` | A list with one entry of type `page` |

Firmware that replaces Spotify's system with its own, such as [Nocturne](https://github.com/usenocturne/nocturne) or a [Debian image](https://github.com/bishopdynamics/superbird-debian-kiosk), is laid out differently. VibeThing is not written for it.

## 2. Install VibeThing

You need macOS 14 or later, [Node](https://nodejs.org) 24.2 or later, Xcode's command line tools (`xcode-select --install`), and `adb` from Google's [platform tools](https://developer.android.com/tools/releases/platform-tools).

1. Download the code, and keep the folder: `git clone https://github.com/Dave781/VibeThing.git`. Run everything below from inside it. If `adb` is not on your PATH, copy `config.example.json` to `config.json` and set its location there.
2. Put the standby page on the Car Thing: `device/install.sh`, then reboot it. This replaces the web app that is there, such as the original DeskThing by Riprod, and saves a copy in `device-backup/` first. To undo it, run `device/install.sh restore device-backup/<folder>`. It also installs a small script that [reconnects USB](troubleshooting.md#if-the-connection-drops) when it gets stuck.
   - Optional: `node device/logo.mjs` puts the VibeThing logo on the first picture the Car Thing shows when it gets power. It saves the old pictures in `device-backup/`, changes only that one picture, and puts the old ones back if the new one does not save correctly. It works only on custom firmware that stores its pictures without an overall checksum, and changes nothing on any other.
3. Install the Mac app: `npm run install-app`. It puts VibeThing in Applications, opens it, and sets it to start when you log in.
4. Allow VibeThing in two places in System Settings, Privacy & Security:
   - **Calendars**, for meeting alerts.
   - **System & App Protection Override**, for the call buttons. Choose Zoom and Teams, and set each to Always. Before macOS 27.3 it was one switch for every app, called Accessibility in older versions. Play and pause, and noticing when you close an alert on the Mac, use the same permission and may need more than those two apps.
5. To choose which calendar alerts you, see [Meeting alerts](guide.md#meeting-alerts).

## 3. After it is installed

The app starts the controller again if it crashes. To stop it, click its icon in the menu bar and choose Quit. The Car Thing goes back to its standby page. To stop it starting at login, turn it off in System Settings, General, Login Items. Its log is `~/Library/Logs/VibeThing.log`, new each time the app starts.

- Keep this folder: the app runs the code in it. After changing the code, quit the app and open it again.
- Run `npm run install-app` again after moving this folder, changing Node versions, or changing `native/helper.m`. If the app itself changed, macOS may ask for both permissions again. If VibeThing is already on in those lists but does not work, turn it off and on.
- Force Quit leaves the controller running behind the app. Use Quit.
- To run it in a terminal instead, use `npm run build` once, then `npm start`.

## Connect Spotify

This is optional. Music, volume, and play controls work without it, for any app on the Mac.

1. On the Music screen, tap the Spotify logo, then Connect Spotify. A page opens on the Mac.
2. Follow its steps to make a Client ID. Spotify [requires Premium](https://developer.spotify.com/documentation/web-api/concepts/access-tiers) for this.
3. Choose Agree on Spotify's page.

The sign-in is kept in the macOS Keychain. Spotify [ends it after 180 days](https://developer.spotify.com/documentation/web-api/tutorials/refreshing-tokens), and then the Music screen asks you to sign in again. When Spotify plays on another speaker, the knob on the Spotify side controls that speaker. To use a different Client ID, delete `spotifyClientId` from `config.json` and restart.

## Settings in config.json

Copy `config.example.json` to `config.json`. Restart VibeThing after a change. Color and sorting choices are made on the Car Thing instead.

| Name | What it is |
|---|---|
| `adb` | Where `adb` is, if it is not on your PATH |
| `claude` | Where the `claude` command is, if it is not on your PATH |
| `serial` | Which Car Thing to use, if more than one is plugged in. `null` uses the first. |
| `calendar` | The one calendar that alerts you. `null` uses all of them. |
| `spotifyClientId` | Filled in when you connect Spotify |
| `port` | Leave this at 8790. The recovery script on the Car Thing looks for that port. If you change one without the other, it will keep reconnecting USB. |

## Remove it

1. Quit VibeThing from the menu bar, then move it from Applications to the Trash.
2. Put your old Car Thing software back: `device/install.sh restore device-backup/<folder>`, with the oldest folder. This also removes the USB script. If you changed the startup picture, run `node device/logo.mjs restore device-backup/<file>.img` with the oldest file.
3. If you connected Spotify, remove its sign-in: `security delete-generic-password -s vibething-spotify`.

## Windows: not tested

The `windows` folder holds a Windows version of the app and helper. **It has never been built or run**, so expect to fix things before it works. It is written to use the C# compiler that comes with Windows. The page and most of the service are shared with the Mac.

With Node 24 and `adb` on your PATH, `npm run install-app:windows` should build it, open it, and start it at sign-in. What to know before trying it:

- The Zoom button names are a guess. The Teams ones are [button IDs recorded in 2022](https://tdalon.blogspot.com/2022/07/ahk-teams-uiautomation.html).
- The camera is chosen in Zoom itself, not from the Car Thing.
- There are no meeting alerts.
- `device/install.sh` and the `native` and `app` tests are for the Mac only.
