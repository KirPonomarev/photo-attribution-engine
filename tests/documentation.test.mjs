import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { analyze, engine } from '../dist/index.mjs';
const read = (path) => readFileSync(path, 'utf8');
const json = (path) => JSON.parse(read(path));
const { version } = json('package.json');

test('package metadata and offline HTML carry the project and third-party licenses', () => {
  for (const dir of ['', 'desktop/']) {
    assert.equal(json(dir + 'package.json').license, 'MIT');
    assert.equal(json(dir + 'package-lock.json').packages[''].license, 'MIT');
  }
  const license = read('LICENSE').trim();
  assert.ok(license.startsWith('MIT License'));
  const html = read('dist/Photo-Attribution-Engine.html');
  assert.ok(html.includes(license));
  assert.ok(html.includes(read('THIRD_PARTY_NOTICES.md').trim().replaceAll('--', '- -')));
});

test('local Markdown links and screenshots resolve inside the distribution', () => {
  const docs = [
    'README.md',
    'CHANGELOG.md',
    ...readdirSync('docs')
      .filter((p) => p.endsWith('.md'))
      .map((p) => 'docs/' + p),
  ];
  for (const file of docs) {
    const md = read(file);
    assert.equal((md.match(/^```/gm) || []).length % 2, 0, file);
    for (const [, link] of md.matchAll(/\]\(([^)]+)\)/g)) {
      if (link.startsWith('https://') || link.startsWith('#')) continue;
      const dest = resolve(dirname(file), link.split('#')[0]);
      assert.ok(dest.startsWith(process.cwd() + sep), file + ' ' + link);
      assert.ok(statSync(dest).isFile(), file + ' ' + link);
    }
  }
});
test('release documents, lockfile, app and reports describe the current versions', () => {
  for (const file of ['README.md', 'docs/API.md', 'docs/APP.md', 'docs/QUALITY.md', 'CHANGELOG.md']) {
    assert.ok(read(file).includes(version), file);
  }
  assert.equal(json('package-lock.json').version, version);
  assert.equal(json('package-lock.json').packages[''].version, version);
  for (const report of [json('reports/benchmark.json'), json('reports/iptc-2024.1.json')]) {
    assert.equal(report.version, version);
    assert.equal(report.ruleVersion, engine.version);
  }
  assert.ok(read('README.md').includes('Правила ' + engine.version));
});
test('the published conflict example is a literal subset of the SDK response', () => {
  const example = JSON.parse(read('docs/API.md').split('```json\n')[1].split('\n```')[0]);
  const actual = analyze(readFileSync('examples/07-conflict.jpg'), '07-conflict.jpg');
  for (const [k, v] of Object.entries(example)) {
    if (k !== 'trace') assert.deepEqual(actual[k], v);
    else for (const [field, value] of Object.entries(v)) assert.deepEqual(actual.trace[field], value);
  }
});
