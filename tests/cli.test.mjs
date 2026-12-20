import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
const cli = 'dist/photo-credit.cjs';
const run = (...args) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 15000 });
test('worker batches are deterministic with stable duplicate indices', () => {
  const many = run('--json', '--jobs', '3', 'examples', 'examples/01-reportage.jpg');
  const one = run('--json', '--jobs', '1', 'examples', 'examples/01-reportage.jpg');
  assert.equal(many.status, 0, many.stderr);
  assert.equal(many.stdout, one.stdout);
  const { rows, summary } = JSON.parse(many.stdout);
  assert.equal(summary.duplicates, 1);
  assert.equal(rows.at(-1).duplicateOf, 0);
});
test('demo and explain', () => {
  const demo = run('--demo', '--explain');
  assert.equal(demo.status, 0);
  assert.match(demo.stdout, /Pool via Getty Images/);
  assert.match(demo.stdout, /XMP.dc:creator/);
  assert.match(demo.stdout, /Windows-1251/);
});
test('mixed batch returns partial results and exit status 1', () => {
  const out = run('--json', 'examples/02-newsroom.jpg', 'missing.jpg', 'package.json');
  assert.equal(out.status, 1);
  assert.deepEqual(JSON.parse(out.stdout).summary, {
    files: 3,
    ready: 1,
    review: 0,
    blocked: 2,
    errors: 2,
    duplicates: 0,
  });
});
test('incorrect flags and invalid rules are usage errors', () => {
  assert.equal(run('--jobs', '999', '--demo').status, 2);
  assert.equal(run('--demo', '--rules', 'package.json').status, 2);
});
test(
  'local HTTP adapter accepts bytes, refuses paths and browser origins',
  { timeout: 10000 },
  async (t) => {
    const child = spawn(process.execPath, [cli, '--serve', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
    t.after(() => child.kill());
    const timeout = AbortSignal.timeout(6000);
    const [data] = await once(child.stdout, 'data', { signal: timeout });
    const base = data.toString().trim();
    assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
    const request = (body, headers = {}) =>
      fetch(base + '/v1/credit?name=renamed.jpg', {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg', ...headers },
        body,
        signal: timeout,
      });
    assert.equal((await fetch(base + '/health', { signal: timeout })).status, 200);
    const valid = await request(readFileSync('examples/01-reportage.jpg'));
    assert.equal((await valid.json()).credit, 'Фото: Иван Соколов / Фотохроника ТАСС');
    assert.equal((await request('examples/01-reportage.jpg')).status, 422);
    assert.equal((await request('x', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await request('x', { Origin: 'https://example.org' })).status, 403);
    child.kill();
    await Promise.race([once(child, 'exit'), delay(1000, null, { ref: false })]);
  },
);
