import { readFileSync } from 'node:fs';
import { analyze, engine } from '../dist/index.mjs';
const corpus = JSON.parse(readFileSync('tests/corpus.json', 'utf8'));
const items = corpus.map(({ file }) => [readFileSync('examples/' + file), file]);
const runs = 100,
  warmups = 10;
const elapsed = [];
for (let i = 0; i < runs + warmups; i++) {
  for (const [bytes, name] of items) {
    const t = performance.now();
    const row = analyze(bytes, name);
    if (row.reasons.includes('parser_error')) throw Error(name);
    if (i >= warmups) elapsed.push(performance.now() - t);
  }
}
elapsed.sort((a, b) => a - b);
const quantile = (q) => Number(elapsed[Math.ceil(elapsed.length * q) - 1].toFixed(4));
console.log(
  JSON.stringify(
    {
      scope:
        'Synthetic metadata, warm in-memory parse and decision only. No I/O, worker startup or human time.',
      version: JSON.parse(readFileSync('package.json', 'utf8')).version,
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      ruleVersion: engine.version,
      files: items.length,
      measurements: elapsed.length,
      medianMs: quantile(0.5),
      p95Ms: quantile(0.95),
    },
    null,
    2,
  ),
);
