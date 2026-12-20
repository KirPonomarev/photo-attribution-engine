import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
const data = async (file) => (await readFile(file)).toString('base64');
const read = (file) => readFile(file, 'utf8');
const photos = JSON.parse(await read('assets/photos.json'));
const demo = [];
for (const { file } of JSON.parse(await read('tests/corpus.json'))) {
  const photo = photos.find((p) => p.example === file);
  if (!photo) throw new Error('Missing photo for ' + file);
  const src = 'data:image/jpeg;base64,' + (await data('assets/photos/' + photo.image));
  // Only the small exercise file is submitted to the metadata reader.
  demo.push([file, await data('examples/' + file), { ...photo, src }]);
}
const result = await build({
  entryPoints: ['src/ui/app.ts'],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'eof',
  minify: true,
  write: false,
  define: {
    VERSION: JSON.stringify(JSON.parse(await read('package.json')).version),
    DEMO: JSON.stringify(demo),
    WORKER64: JSON.stringify(await data('dist/worker.mjs')),
  },
});
const css = (await read('src/ui/theme.css')).replace(
  '__FONT__',
  await data('assets/jetbrains-mono.woff2'),
);
const licenses = [await read('LICENSE'), await read('THIRD_PARTY_NOTICES.md')]
  .join('\n')
  .replaceAll('--', '- -');
const html = (await read('src/ui/window.html'))
  .replace('/* THEME */', () => css)
  .replace('/* APP */', () => result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
await writeFile('dist/Photo-Attribution-Engine.html', html + '\n<!--\n' + licenses + '\n-->\n');
