# Contributing

Bug reports and pull requests are welcome. This is a spare-time project, so answers can take a while.

## Before a pull request

1. For anything larger than a fix, open an issue first.
2. Run `npm run build`, then `npm test`, on a Mac with Chrome. The tests use stand-ins, so they do not touch your calls, devices, or settings.
3. Add a test that fails without your change.

## Rules of the code

- No packages. Everything uses Node, macOS, and the browser.
- Files in `web/` run in Chromium 69 on the Car Thing. Optional chaining, `??`, and flex `gap` do not work there.
- Nothing may press a call button unless a person pressed it first. Never try a change in a call that matters.
- Keep it light. Each thing is read only as often as the screen you are on needs.

## Keep private things out

Session titles, meeting titles, and calendar names show up in screenshots. Use made-up ones. `config.json`, `settings.json`, and `device-backup/` are ignored by Git, and should stay that way.
