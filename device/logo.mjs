// Replaces the first picture a Car Thing shows when it gets power.
//   node device/logo.mjs                 back up the device's startup pictures, then install device/startup.bmp
//   node device/logo.mjs restore FILE    put a backup back
// Needs adb: ADB=/path/to/adb, or `adb` in config.json, or on your PATH. The picture is 480 x 800, turned a quarter to the right, 16 bits per pixel.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { findSerial } from '../lib/device.mjs';

const HEAD = 64, ITEM = 0x27051956, NAME = 'bootup_spotify', TEMP = '/tmp/deskthing-logo';
// Swaps one picture for another of exactly the same kind and size, so nothing else in the storage moves or changes.
export function withPicture(storage, picture) {
  const no = why => { throw new Error(`${why}. Nothing was changed.`); }, u32 = at => storage.readUInt32LE(at);
  if (storage.toString('latin1', 8, 16) !== 'AML_RES!' || u32(4) !== 2 || u32(0) !== 0) no('The startup pictures are stored in a way this does not know'); // shortcut: only storage without an overall checksum, as custom firmware leaves it. The factory one has a checksum this cannot make
  for (let i = 0, at = HEAD; i < u32(20); i++, at += HEAD) {
    if (u32(at) !== ITEM) no('The list of startup pictures is damaged');
    if (storage.toString('latin1', at + 32, at + 64).split('\0')[0] !== NAME) continue;
    const size = u32(at + 8), start = u32(at + 12), old = storage.subarray(start, start + size); // the first 138 bytes say what kind of picture it is
    if (old.length !== size || size !== picture.length || !old.subarray(0, 138).equals(picture.subarray(0, 138)) || crc32(old) !== u32(at + 24)) no('The startup picture is not the kind this replaces');
    const out = Buffer.from(storage); picture.copy(out, start); out.writeUInt32LE(crc32(picture), at + 24); return out;
  }
  return no(`There is no picture called ${NAME}`);
}

if (import.meta.main) {
  const here = p => path.join(import.meta.dirname, '..', p), config = fs.existsSync(here('config.json')) ? JSON.parse(fs.readFileSync(here('config.json'), 'utf8')) : {}, adb = (...a) => execFileSync(process.env.ADB || config.adb || 'adb', a, { encoding: 'utf8' });
  const serial = process.env.SERIAL || findSerial(adb('devices', '-l')); if (!serial) { console.error('No Car Thing found over USB.'); process.exit(1); }
  const shell = command => adb('-s', serial, 'shell', command).replaceAll('\r', ''), sum = data => createHash('sha256').update(data).digest('hex'), holds = (file, data) => shell(`sha256sum ${file}`).startsWith(sum(data));
  const save = data => { // checked on the device before it is written, and again from the storage itself afterward
    const file = here('device-backup/.logo-new'); fs.writeFileSync(file, data); adb('-s', serial, 'push', file, TEMP); fs.unlinkSync(file); if (!holds(TEMP, data)) throw new Error('The copy did not arrive intact. Nothing was changed.');
    shell(`dd if=${TEMP} of=/dev/logo bs=64k && sync && echo 3 > /proc/sys/vm/drop_caches`); return holds('/dev/logo', data);
  };
  try {
    shell(`dd if=/dev/logo of=${TEMP} bs=64k`); const backup = here(`device-backup/logo-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}.img`); fs.mkdirSync(here('device-backup'), { recursive: true }); adb('-s', serial, 'pull', TEMP, backup);
    const old = fs.readFileSync(backup); if (!holds('/dev/logo', old)) throw new Error('The backup does not match the device. Nothing was changed.'); console.log('Backed up the startup pictures to', path.relative(process.cwd(), backup));
    const next = process.argv[2] === 'restore' ? fs.readFileSync(process.argv[3]) : withPicture(old, fs.readFileSync(here('device/startup.bmp'))); if (next.length !== old.length) throw new Error('That backup is the wrong size. Nothing was changed.');
    if (save(next)) console.log('Installed. Reboot the Car Thing to see it.'); else throw new Error(save(old) ? 'It did not save correctly, so the old pictures were put back.' : `It did not save correctly, and neither did the old pictures. Keep the Car Thing plugged in and run: node device/logo.mjs restore ${backup}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { shell(`rm -f ${TEMP}`); }
}
