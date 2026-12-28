// Keeps one secret where only this user can read it, so it is never written as plain text or into this folder:
// the Keychain on a Mac, and a file Windows encrypts for the signed-in user on Windows.
import { spawn } from 'node:child_process';

// The secret always goes over stdin, so it never shows in the process list.
const run = (command, args, input = '', env = process.env) => new Promise(ok => {
  const p = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'], env, windowsHide: true }); let out = '';
  p.stdout.on('data', d => out += d); p.on('error', () => ok({ code: 1, out: '' })); p.on('close', code => ok({ code, out: out.trim() })); p.stdin.on('error', () => {}); p.stdin.end(input);
});

const keychain = (service, account = 'controller') => ({
  get: () => run('security', ['find-generic-password', '-a', account, '-s', service, '-w']),
  set: secret => run('security', ['-i'], `add-generic-password -U -a "${account}" -s "${service}" -w "${secret}"\n`),
  clear: () => run('security', ['delete-generic-password', '-a', account, '-s', service]),
});
function encryptedFile(service) {
  const { PSModulePath, ...env } = process.env; // PowerShell 7's modules break the built-in PowerShell used here
  const ps = (script, input) => run('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; $f = Join-Path $env:LOCALAPPDATA '${service}.txt'; ${script}`], input, env);
  return {
    get: () => ps('[Net.NetworkCredential]::new("", (Get-Content $f | ConvertTo-SecureString)).Password'),
    set: secret => ps('ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $f', secret),
    clear: () => ps('Remove-Item $f'),
  };
}

export function createVault({ service }) {
  const store = process.platform === 'win32' ? encryptedFile(service) : keychain(service);
  return {
    async get() { const { code, out } = await store.get(); return code === 0 && out ? out : null; },
    async set(secret) {
      if (!/^[\w.~+/=-]+$/.test(secret)) throw new Error('unexpected characters in secret');
      const { code } = await store.set(secret); if (code !== 0 || await this.get() !== secret) throw new Error('the sign-in could not be saved');
    },
    async clear() { await store.clear(); },
  };
}
