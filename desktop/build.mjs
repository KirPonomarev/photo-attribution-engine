import { packager } from '@electron/packager';
import { copyFile, readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
const name = 'Photo Attribution Engine';
const [platform = process.platform, arch = process.arch] = process.argv.slice(2);
const { version, license } = JSON.parse(await readFile('package.json', 'utf8'));
const temp = await mkdtemp(join(tmpdir(), 'pae-desktop-'));
try {
  await writeFile(
    join(temp, 'package.json'),
    JSON.stringify({
      name: 'photo-attribution-engine',
      productName: name,
      author: 'Kirill Ponomarev',
      description: 'Offline editorial photo attribution',
      main: 'main.cjs',
      version,
      license,
      private: true,
    }),
  );
  await copyFile('dist/Photo-Attribution-Engine.html', join(temp, 'index.html'));
  for (const file of ['main.cjs', 'preload.cjs'])
    await copyFile(join('desktop', file), join(temp, file));
  for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) await copyFile(file, join(temp, file));
  const paths = await packager({
    dir: temp,
    name,
    platform,
    arch,
    electronVersion: '43.8.4',
    appBundleId: 'ru.kirillponomarev.photoattribution',
    electronZipDir: process.env.ELECTRON_ZIP_DIR,
    icon: resolve('desktop/pae'),
    prune: false,
    out: resolve('local/desktop'),
    overwrite: true,
    appVersion: version,
  });
  for (const path of paths) {
    // Keep Electron's own license intact alongside the application license.
    await copyFile('LICENSE', join(path, 'LICENSE-PAE.txt'));
    if (platform === 'darwin' && process.platform === 'darwin') {
      const app = join(path, name + '.app');
      execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
      execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
    }
    console.log(path);
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
