# Guide

[Back to the README](../README.md)

- [Controls](#controls)
- [Sessions](#sessions)
- [Meeting alerts](#meeting-alerts)
- [Calls](#calls)
- [Music](#music)
- [Color schemes](#color-schemes)

## Controls

The icons along the top are Sessions, Calls, Music, Desk, and Settings, each under its button. Desk has three pages, with a lamp, a camera, and a gear at the top. During a call, the last one is the microphone, and turns red with a line through it when you are muted. Icon buttons keep their names for screen readers.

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

- To clear the dot, tap that corner, press the first button, or open the session in Claude or Codex. It takes up to 10 seconds. Active sessions stay in the list.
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

## Calls

- Mute shows "Muting" until the call app confirms it. In a live Zoom call that took about a second, and so did showing a mute made on the Mac.
- Choosing a microphone changes it for the whole Mac, and sets Zoom to follow the Mac.
- macOS has no system-wide camera setting, so choosing a camera works only during a Zoom call.
- In a live Zoom call, mute, camera on and off, and raise hand have been tested. Leave, and choosing a microphone, have not.
- Teams support has not been tried in a live call yet. It presses the buttons in the Teams window, because Teams [is removing](https://github.com/ferenyl/Teams.ThirdPartyAppApi) its device connection.
- Call buttons are found by their English names. A Zoom or Teams update that renames them can break a button.

## Music

Music opens on the **music note**: whatever is playing on the Mac, in any app, with the knob as its volume. Tap the **Spotify logo** at the top, or press the Music button again, for Spotify's own controls: playlists, likes, and choosing which speaker plays. See how to [connect Spotify](setup.md#connect-spotify).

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
