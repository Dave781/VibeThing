// Everything that differs between the Mac and Windows. The rest of the service and the page are shared.
import fs from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';

const here = p => path.join(import.meta.dirname, '..', p), home = p => path.join(homedir(), p);

const mac = {
  helper: here('bin/helper'), nowPlaying: ['osascript', '-l', 'JavaScript', here('native/nowplaying.js')], font: '/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf',
  open: url => ['open', ...(url.startsWith('https://chatgpt.com/') ? ['-b', 'com.openai.codex'] : []), url], // a chat opens in the ChatGPT app, not the browser
  openApp: app => ['open', '-b', { zoom: 'us.zoom.xos', teams: 'com.microsoft.teams2' }[app]],
  claudeFolders: () => [home('Library/Application Support/Claude/claude-code-sessions')], claudeApp: 'com.anthropic.claudefordesktop', codexApp: 'com.openai.codex',
};

const openUrl = url => ['rundll32.exe', 'url.dll,FileProtocolHandler', url]; // no shell, so nothing in the address can run
const windows = {
  helper: here('bin/helper.exe'), nowPlaying: ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', here('windows/nowplaying.ps1')], font: 'C:\\Windows\\Fonts\\bahnschrift.ttf', // also a DIN
  open: openUrl, openApp: app => openUrl({ zoom: 'zoommtg:', teams: 'msteams:' }[app]),
  claudeFolders() { // the Store version keeps its files inside its own package folder
    const packages = home('AppData/Local/Packages'), store = fs.existsSync(packages) ? fs.readdirSync(packages).filter(n => n.startsWith('Claude_')).map(n => path.join(packages, n, 'LocalCache/Roaming')) : [];
    return [home('AppData/Roaming'), ...store].map(d => path.join(d, 'Claude/claude-code-sessions'));
  },
  claudeApp: 'claude',
};

export default process.platform === 'win32' ? windows : mac;
