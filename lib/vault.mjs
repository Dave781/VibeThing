// Keeps one secret in the macOS Keychain, so it is never written to a file in this folder.
import { spawn } from 'node:child_process';

export function createVault({ service, account = 'controller' }) {
  const security = (args, input) => new Promise(ok => {
    const p = spawn('security', args, { stdio: ['pipe', 'pipe', 'ignore'] }); let out = '';
    p.stdout.on('data', d => out += d); p.on('error', () => ok({ code: 1, out: '' })); p.on('close', code => ok({ code, out: out.trim() })); p.stdin.on('error', () => {}); p.stdin.end(input);
  });
  return {
    async get() { const { code, out } = await security(['find-generic-password', '-a', account, '-s', service, '-w']); return code === 0 && out ? out : null; },
    async set(secret) {
      if (!/^[\w.~+/=-]+$/.test(secret)) throw new Error('unexpected characters in secret');
      const { code } = await security(['-i'], `add-generic-password -U -a "${account}" -s "${service}" -w "${secret}"\n`); // over stdin, so it never shows in the process list
      if (code !== 0 || await this.get() !== secret) throw new Error('the Keychain did not save the sign-in');
    },
    async clear() { await security(['delete-generic-password', '-a', account, '-s', service]); },
  };
}
