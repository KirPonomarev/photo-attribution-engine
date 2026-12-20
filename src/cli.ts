import { parseArgs } from 'node:util';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createEngine, engine } from './engine.js';
import { messages, type BatchRecord } from './model.js';
import { inputsFor, runBatch } from './node-batch.js';
import { serve } from './server.js';
declare const VERSION: string;

const help = [
  'Photo Attribution Engine ' + VERSION,
  'photo-credit --demo [--explain]',
  'photo-credit [--json] [--jobs 1..8] [--rules config.json] file.jpg folder/',
  'photo-credit --serve 7077',
  '',
  'JPEG, PNG, TIFF, WebP · до 64 МиБ на файл. Папки читаются без подпапок.',
  '--demo     Проверить встроенные образцы',
  '--explain  Показать использованные поля и причины решения',
  '--json     Выдать отчет JSON. Поле credit заполнено только для готовых подписей',
  '--serve    Явно запустить локальный API на 127.0.0.1',
  '--version  Версия утилиты и встроенных правил',
].join('\n');

function printRow(row: BatchRecord, explain: boolean) {
  const state = { ready: 'ГОТОВО', review: 'ПРОВЕРИТЬ', blocked: 'НЕДОСТАТОЧНО ДАННЫХ' }[row.status];
  console.log(
    '[' +
      state +
      '] ' +
      row.fileName +
      (row.duplicateOf === null ? '' : ' · повтор №' + (row.duplicateOf + 1)),
  );
  if (row.credit) console.log('  ' + row.credit);
  else if (row.suggestion) console.log('  Черновик — ' + row.suggestion);
  for (const reason of row.reasons) console.log('  ' + messages[reason]);
  if (explain) {
    console.log('  ' + row.trace.rule + ' · v' + row.trace.ruleVersion);
    for (const field of row.trace.fields)
      console.log(
        '    ' + field.path + (field.encoding ? ' [' + field.encoding + ']' : '') + ' = ' + field.value,
      );
  }
}
async function main() {
  const { values: v, positionals: paths } = parseArgs({
    options: {
      demo: { type: 'boolean' },
      json: { type: 'boolean' },
      explain: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      jobs: { type: 'string' },
      rules: { type: 'string' },
      serve: { type: 'string' },
    },
    allowPositionals: true,
    strict: true,
  });
  if (v.help || process.argv.length === 2) return console.log(help);
  if (v.version) return console.log(VERSION + ' · rules ' + engine.version);
  const policy = v.rules ? createEngine(JSON.parse(await readFile(v.rules, 'utf8'))) : engine;
  if (v.serve !== undefined) {
    const port = Number(v.serve);
    if (
      paths.length ||
      v.demo ||
      v.json ||
      v.jobs ||
      v.explain ||
      !/^\d+$/.test(v.serve) ||
      port > 65535
    )
      throw Error('Укажите --serve и порт от 0 до 65535, без файлов и параметров отчета');
    serve(policy, port);
    return;
  }
  if (v.demo && paths.length) throw Error('Запустите --demo отдельно от собственных файлов');
  const inputs = await inputsFor(v.demo ? [join(__dirname, '..', 'examples')] : paths);
  if (!inputs.length) throw Error('Нет файлов для обработки. Добавьте фото или укажите --demo');
  const rows = await runBatch(inputs, policy, Number(v.jobs ?? 2));
  const summary = { files: rows.length, ready: 0, review: 0, blocked: 0, duplicates: 0, errors: 0 };
  for (const row of rows) {
    summary[row.status]++;
    if (row.duplicateOf !== null) summary.duplicates++;
    if (
      row.reasons.some((r) =>
        ['invalid_file', 'unreadable', 'too_large', 'parser_error', 'worker_error'].includes(r),
      )
    )
      summary.errors++;
  }
  if (v.json)
    console.log(
      JSON.stringify({ version: VERSION, ruleVersion: policy.version, summary, rows }, null, 2),
    );
  else {
    for (const row of rows) printRow(row, Boolean(v.explain));
    console.log(
      '\nФайлов ' +
        summary.files +
        ' · готово ' +
        summary.ready +
        ' · проверить ' +
        summary.review +
        ' · без подписи ' +
        summary.blocked +
        ' · повторов ' +
        summary.duplicates,
    );
  }
  if (summary.errors) process.exitCode = 1;
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'Ошибка запуска');
  process.exitCode = 2;
});
