// Verify exactly the files linked from the public release. No GitHub login is needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
assert.match(version, /^\d+\.\d+\.\d+$/);
const base =
  'https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v' + version + '/';
const installerMode = process.argv.includes('--installers');
const files = installerMode
  ? {
      darwin: ['Photo-Attribution-Engine-macOS-arm64.dmg'],
      win32: ['Photo-Attribution-Engine-Windows-x64-Setup.exe'],
    }
  : {
      darwin: ['Photo-Attribution-Engine-macOS-arm64.zip'],
      win32: ['Photo-Attribution-Engine-Windows-x64.zip'],
      linux: [
        'Photo-Attribution-Engine.html',
        'photo-attribution-engine-' + version + '.tgz',
        'Photo-Attribution-Engine-source.zip',
        'Photo-Attribution-Engine-docs.zip',
      ],
    };
const selected = process.argv.includes('--all') ? Object.values(files).flat() : files[process.platform];
assert.ok(selected, 'Supported platforms: macOS, Windows, Linux');
const dir = 'local/downloads';
mkdirSync(dir, { recursive: true });
function download(name) {
  const target = join(dir, name);
  execFileSync(
    'curl',
    [
      '--fail',
      '--silent',
      '--show-error',
      '--location',
      '--retry',
      '4',
      '--retry-all-errors',
      '--max-time',
      '180',
      '--output',
      target,
      base + name,
    ],
    { stdio: 'inherit' },
  );
  return target;
}
const manifestName = installerMode ? 'INSTALLERS-SHA256.txt' : 'SHA256SUMS.txt';
const manifest = readFileSync(download(manifestName), 'utf8').trim().split(/\r?\n/);
for (const name of selected) {
  const matches = manifest.filter((s) => s.slice(66) === name && /^[a-f0-9]{64}  /.test(s));
  assert.equal(matches.length, 1, 'Missing or ambiguous checksum for ' + name);
  const hash = createHash('sha256')
    .update(readFileSync(download(name)))
    .digest('hex');
  assert.equal(hash, matches[0].slice(0, 64), name);
  console.log('Verified', name, hash);
}
