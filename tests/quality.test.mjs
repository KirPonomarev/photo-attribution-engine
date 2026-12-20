import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const run = (...opts) => {
  const result = spawnSync(process.execPath, ['tools/evaluate.mjs', ...opts], {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ok([0, 1].includes(result.status), result.stderr);
  return { status: result.status, report: JSON.parse(result.stdout) };
};
test('published control scores match the current build, rules and labels', () => {
  const { status, report } = run();
  assert.equal(status, 0);
  assert.deepEqual(report, json('reports/synthetic.json'));
  assert.deepEqual(report.baseline.statuses, { ready: 8, review: 4, blocked: 2 });
});
test('a wrong author alone fails evaluation, even with an unchanged credit', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pae-score-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'labels.json');
  const ref = json('tests/corpus.json')[1];
  writeFileSync(file, JSON.stringify([{ ...ref, author: 'Example other name' }]));
  const { status, report } = run('--corpus', file);
  assert.equal(status, 1);
  assert.deepEqual(report.baseline.mismatches, [1]);
  assert.equal(report.baseline.fieldScores.author.correct, 0);
  assert.equal(report.baseline.wrongAuto, 0);
  assert.doesNotMatch(JSON.stringify(report), /Example other name|Mila Rowe|newsroom/);
});
test('a changed provider is reported without exposing private labels', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pae-rules-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'rules.json');
  const candidate = json('rules/editorial.json');
  candidate.version = 'comparison';
  candidate.agencies.find((a) => a.id === 'reuters').label = 'Different supplier';
  writeFileSync(file, JSON.stringify(candidate));
  const { status, report } = run('--rules', file);
  assert.equal(status, 1);
  assert.deepEqual(report.changed, [2, 6, 7, 12]);
  assert.equal(report.candidate.wrongAuto, 2);
  assert.equal(report.candidate.fieldScores.agency.correct, 9);
  assert.doesNotMatch(JSON.stringify(report), /Different supplier|Mila Rowe/);
});
