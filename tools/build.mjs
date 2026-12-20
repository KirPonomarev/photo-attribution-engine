import { build } from 'esbuild';
import { chmod, readFile, writeFile } from 'node:fs/promises';
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const options = {
  bundle: true,
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'eof',
  define: { VERSION: JSON.stringify(pkg.version) },
  minify: true,
  mainFields: ['module', 'main'],
};
for (const [file, source, format, platform] of [
  ['index.cjs', 'index', 'cjs', 'node'],
  ['index.mjs', 'index', 'esm', 'node'],
  ['photo-credit.cjs', 'cli', 'cjs', 'node'],
  ['node-worker.cjs', 'node-worker', 'cjs', 'node'],
  ['worker.mjs', 'worker', 'esm', 'browser'],
  ['browser.mjs', 'browser', 'esm', 'browser'],
]) {
  const extra = source === 'cli' ? { banner: { js: '#!/usr/bin/env node' } } : {};
  await build({
    ...options,
    ...extra,
    format,
    platform,
    entryPoints: ['src/' + source + '.ts'],
    outfile: 'dist/' + file,
  });
}
await chmod('dist/photo-credit.cjs', 0o755);
let notices = '# Third-party components\n\n';
for (const name of ['exifreader', '@xmldom/xmldom']) {
  const root = 'node_modules/' + name + '/';
  const info = JSON.parse(await readFile(root + 'package.json', 'utf8'));
  notices += '## ' + name + ' ' + info.version + '\n\n';
  notices +=
    'Original sources and license at https://registry.npmjs.org/' +
    name +
    '/-/' +
    name.split('/').pop() +
    '-' +
    info.version +
    '.tgz\n\n';
  notices += (await readFile(root + 'LICENSE', 'utf8')) + '\n\n';
}
notices += '\n## JetBrains Mono\n\n' + (await readFile('assets/JetBrains-Mono-OFL.txt', 'utf8'));
const photos = JSON.parse(await readFile('assets/photos.json', 'utf8'));
const credits = [
  '# Фотографии демо · Wikimedia Commons',
  '',
  'В подборке используются уменьшенные копии Wikimedia Commons шириной 1280 пикселей. Мы не меняли файлы. В окне предпросмотра видна часть кадра. Нажмите на фото, чтобы открыть его целиком.',
  '',
  'Имена авторов, источники и условия использования приведены ниже. Лицензия MIT проекта на фотографии не распространяется. Учебные метаданные примеров хранятся отдельно и не описывают эти фотографии.',
  '',
  'The demo embeds unmodified 1280 px Wikimedia Commons previews. The interface may crop the display. Each photograph retains the terms linked below, separate from the software license. The simulated agency credits are training data.',
  '',
  ...photos.flatMap((p, i) => [
    '## ' + String(i + 1).padStart(2, '0') + ' · ' + p.place + ' · ' + p.date,
    '',
    p.caption,
    '',
    '**' +
      p.credit +
      '** · [' +
      p.license +
      '](' +
      p.terms +
      ')' +
      (p.original ? ' · [Публикация](' + p.original + ')' : ''),
    '',
    '[Wikimedia Commons · ' + p.title + '](' + p.source + ')',
    '',
  ]),
].join('\n');
await writeFile('docs/PHOTOS.md', credits);
await writeFile('THIRD_PARTY_NOTICES.md', notices + '\n\n' + credits);
await import('./interface.mjs');
