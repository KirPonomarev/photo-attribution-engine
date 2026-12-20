import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
const data = async (file) => (await readFile(file)).toString('base64');
const read = (file) => readFile(file, 'utf8');
const demo = [];
for (const { file } of JSON.parse(await read('tests/corpus.json'))) {
  demo.push([file, await data('examples/' + file)]);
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
const css = (await read('src/ui/theme.css'))
  .replace('__FONT__', await data('assets/jetbrains-mono.woff2'))
  .replace('__DEMO__', await data('assets/demo.png'));
const licenses = [await read('LICENSE'), await read('THIRD_PARTY_NOTICES.md')]
  .join('\n')
  .replaceAll('--', '- -');
const html = (await read('src/ui/window.html'))
  .replace('/* THEME */', () => css)
  .replace('/* APP */', () => result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
await writeFile('dist/Photo-Attribution-Engine.html', html + '\n<!--\n' + licenses + '\n-->\n');
