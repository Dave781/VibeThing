# Security

## Report a problem

Use **Report a vulnerability** on the repository's Security tab, so it stays private until it is fixed. Please do not open a public issue for it. Fixes go into `main` only.

## What VibeThing can do on your Mac

| It can | Because |
|---|---|
| Press mute, camera, hand, and leave in Zoom and Teams | You allow it under System & App Protection Override |
| Read your calendar entries, and calendar alerts on the screen | You allow Calendars, and the permission above |
| Read the titles and status of your Claude, Codex, and ChatGPT sessions | It reads those apps' own files. It never changes them. |
| Control your Spotify | You sign in. The sign-in is kept in the macOS Keychain. |

Requests to Spotify are the only thing it sends over the internet.

## Known limits

- **The app runs the code in its folder.** Another program that can change files in that folder could use VibeThing's permissions. Keep the folder where only you can write.
- **Other programs on your Mac can reach the Car Thing's page.** The service listens on this Mac only and needs a key that changes on every run. But the Car Thing's browser has a debugging port, which VibeThing opens on this Mac as port 22222. A program running on your Mac could read the key there, and press the same buttons you can.
- **The Car Thing has no lock.** Anyone holding it can use the buttons, and anyone who plugs it into a computer can change its software.
- **Titles are on the screen.** People near your desk can read your session and meeting titles.
