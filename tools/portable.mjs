// Build a standalone CLI distribution from an unpacked, verified Node.js runtime.
// Usage: node tools/portable.mjs darwin-arm64 | win-x64  <runtime root> <empty output parent>
import { mkdir, readFile, copyFile, cp, writeFile, chmod } from 'node:fs/promises';
import { resolve, join } from 'node:path';
const [target, nodePath, destination] = process.argv.slice(2);
if (!['darwin-arm64', 'win-x64'].includes(target) || !nodePath || !destination)
  throw Error('Usage: portable.mjs <darwin-arm64|win-x64> <runtime-root> <parent>');
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const win = target === 'win-x64';
const root = resolve(destination, 'Photo-Attribution-' + pkg.version + '-' + target);
await mkdir(root);
for (const d of ['runtime', 'dist']) await mkdir(join(root, d));
for (const file of [
  'dist/photo-credit.cjs',
  'dist/node-worker.cjs',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'docs/API.md',
])
  await copyFile(file, join(root, file === 'docs/API.md' ? 'API.md' : file));
for (const dir of ['examples', 'rules'])
  await cp(dir, join(root, dir), { recursive: true, filter: (f) => !f.includes('.DS_Store') });
await copyFile(join(nodePath, 'LICENSE'), join(root, 'runtime', 'LICENSE'));
const runtime = win ? 'node.exe' : 'bin/node';
const binary = join(root, 'runtime', win ? 'node.exe' : 'node');
await copyFile(join(nodePath, runtime), binary);
const write = (name, body) =>
  writeFile(join(root, name), win ? body.replaceAll('\n', '\r\n') : body, { mode: 0o755 });
if (win) {
  await write(
    'photo-credit.cmd',
    '@echo off\nsetlocal\nchcp 65001 >nul\n"%~dp0runtime\\node.exe" "%~dp0dist\\photo-credit.cjs" %*\nexit /b %errorlevel%\n',
  );
  await write(
    'Demo.cmd',
    '@echo off\nsetlocal\nchcp 65001 >nul\n"%~dp0runtime\\node.exe" "%~dp0dist\\photo-credit.cjs" --demo --explain\npause\n',
  );
} else {
  await chmod(binary, 0o755);
  const sh = '#!/bin/sh\nbase="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)" || exit 1\n';
  await write('photo-credit', sh + 'exec "$base/runtime/node" "$base/dist/photo-credit.cjs" "$@"\n');
  await write(
    'Demo.command',
    sh +
      '"$base/photo-credit" --demo --explain || exit $?\nif [ -t 0 ]; then printf "\\nНажмите Enter для выхода. "; read -r answer; fi\n',
  );
}
const cmd = win ? '.\\photo-credit.cmd' : './photo-credit';
const instructions = [
  'Photo Attribution Engine · ' + pkg.version,
  win ? 'Windows x64' : 'macOS · Apple Silicon',
  '',
  '1. Полностью распакуйте ZIP. Оставьте папки dist и runtime рядом с программой.',
  '2. Запустите ' + (win ? 'Demo.cmd' : 'Demo.command') + ' для проверки 14 встроенных примеров.',
  '3. Для своих снимков откройте ' + (win ? 'PowerShell' : 'Терминал') + ' в этой папке.',
  '   Введите команду ниже, заменив путь на свой файл или папку.',
  '',
  '   ' + cmd + ' --explain "' + (win ? 'C:\\Photos\\sample.jpg' : '/path/to/sample.jpg') + '"',
  '   ' + cmd + ' --demo --json',
  '',
  'ГОТОВО — можно взять строку из поля credit.',
  'ПРОВЕРИТЬ — проверьте противоречия и исходные строки. Черновик требует решения редактора.',
  'НЕДОСТАТОЧНО ДАННЫХ — автоматической подписи нет. Проверьте файл и данные автора.',
  '',
  'JPEG, PNG, WebP, TIFF. Лимит 64 МиБ на файл. Подпапки не сканируются.',
  'Снимки остаются на устройстве. Программа не меняет файлы и не устанавливает службы.',
  'В комплекте есть среда Node.js. Удаление программы — удаление этой папки.',
  'Сборка для локального тестирования без подписи издателя. Политики устройства могут ограничивать запуск.',
  'Описание JSON и локального API находится в API.md.',
];
await writeFile(
  join(root, 'START.txt'),
  (win ? '\ufeff' : '') + instructions.join(win ? '\r\n' : '\n') + '\n',
);
console.log(root);
