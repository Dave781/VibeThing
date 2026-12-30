# Contributing

Bug reports and pull requests are welcome. This is a spare-time project, so answers can take a while.

## Before a pull request

1. For anything larger than a fix, open an issue first.
2. Run `npm run build`, then `npm test`, on a Mac with Chrome. The tests use stand-ins, so they do not touch your calls, devices, or settings.
3. Add a test that fails without your change.
4. If you changed `web/`, `demo/`, or the controller, run `node demo/build.mjs`. It rebuilds the browser demo, and a test fails until you do.

## Tests

`npm test` runs all four sets. They need no packages and do not touch your calls, devices, or settings.

| Command | Covers |
|---|---|
| `npm run test:unit` | Controller logic, session and meeting rules, color schemes, Spotify sign-in and errors, request security, and USB link |
| `npm run test:native` | Which call-window labels may be pressed. "End for all" and "Mute all" must never match. Also which screen alerts may be read out, and which calendar entries count as meetings. |
| `npm run test:app` | The Mac app: starting, restarting after a crash, quitting, its log, its icon, what it asks permission for, and the installer. It builds the real app and runs a stand-in controller. |
| `npm run test:e2e` | The real page and server in Chrome, with fake hardware and real touch input. Set `CHROME` if Chrome is not in Applications. |

## Rules of the code

- No packages. Everything uses Node, macOS, and the browser.
- Files in `web/` run in Chromium 69 on the Car Thing. Optional chaining, `??`, and flex `gap` do not work there.
- Nothing may press a call button unless a person pressed it first. Never try a change in a call that matters.
- Keep it light. Each thing is read only as often as the screen you are on needs.

## Add a color scheme

Add it to `web/themes.css`, `THEMES` in `lib/controller.mjs`, and the settings section of `web/index.html`. `npm run test:unit` checks every scheme. Text must meet a contrast of 4.5 to 1, and 7 to 1 for main text. The colors for finished and needs you, and for Claude and Codex, must also stay apart for normal vision and three kinds of color blindness.

## Keep private things out

Session titles, meeting titles, and calendar names show up in screenshots. Use made-up ones. `config.json`, `settings.json`, and `device-backup/` are ignored by Git, and should stay that way.
