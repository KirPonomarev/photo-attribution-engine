// Isolated headless test for the packaged browser entry and its real module workers.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const gold = JSON.parse(await readFile('tests/corpus.json', 'utf8'));
const allowed = new Set([
  '/dist/browser.mjs',
  '/dist/worker.mjs',
  ...gold.map((t) => '/examples/' + t.file),
]);
const script =
  'import {analyzeFiles} from "/dist/browser.mjs";' +
  'const files=await Promise.all(' +
  JSON.stringify(gold.map((t) => t.file)) +
  '.map(async file=>new File([await (await fetch("/examples/"+file)).blob()],file)));' +
  'const results=await analyzeFiles(files,{jobs:2});' +
  'await fetch("/check",{method:"POST",body:JSON.stringify(results.map(r=>[r.status,r.credit]))});';
let resolve;
const report = new Promise((r) => {
  resolve = r;
});
let workerRequested = false;
const server = createServer(async (req, res) => {
  if (req.url === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' });
    return res.end('<!doctype html><meta charset="utf-8"><script type="module">' + script + '</script>');
  }
  if (req.url === '/check' && req.method === 'POST') {
    let body = '';
    for await (const c of req) body += c;
    res.end('ok');
    return resolve(body);
  }
  if (allowed.has(req.url)) {
    if (req.url === '/dist/worker.mjs') workerRequested = true;
    res.writeHead(200, {
      'Content-Type': req.url.endsWith('.mjs') ? 'application/javascript' : 'application/octet-stream',
    });
    return res.end(await readFile('.' + req.url));
  }
  res.writeHead(404);
  res.end();
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const profile = await mkdtemp(join(tmpdir(), 'pae-browser-'));
const binary =
  process.env.CHROME_BIN ||
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : 'google-chrome');
const chrome = spawn(
  binary,
  [
    '--headless',
    '--disable-background-networking',
    '--disable-extensions',
    '--no-default-browser-check',
    '--no-first-run',
    '--user-data-dir=' + profile,
    'http://127.0.0.1:' + server.address().port + '/',
  ],
  { stdio: 'ignore' },
);
let timer;
try {
  const result = await Promise.race([
    report,
    new Promise((_, reject) => {
      chrome.once('error', reject);
      chrome.once('exit', () => reject(Error('Browser exited early')));
      timer = setTimeout(() => reject(Error('Browser test timeout')), 20000);
    }),
  ]);
  assert.ok(workerRequested);
  assert.deepEqual(
    JSON.parse(result),
    gold.map((t) => [t.status, t.credit]),
  );
  console.log('Chrome · 2 module workers · ' + gold.length + ' records match');
} finally {
  clearTimeout(timer);
  server.close();
  server.closeAllConnections();
  if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const ended = once(chrome, 'exit');
    chrome.kill();
    await ended;
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
