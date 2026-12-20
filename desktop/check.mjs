// UI smoke tests use a private clipboard stub, never the owner's clipboard.
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { chromium, webkit, _electron } from 'playwright';
const [name = 'chromium', binary] = process.argv.slice(2);
const corpus = JSON.parse(await readFile('tests/corpus.json', 'utf8'));
const temp = await mkdtemp(join(tmpdir(), 'pae-test-'));
let runtime;
try {
  let p;
  const errors = [],
    network = [];
  if (name === 'app') {
    runtime = await _electron.launch({
      executablePath: resolve(binary),
      args: ['--user-data-dir=' + temp],
      timeout: 15000,
    });
    p = await runtime.firstWindow({ timeout: 15000 });
  } else {
    runtime = await { chromium, webkit }[name].launch({ headless: true });
    p = await runtime.newPage({ viewport: { width: 1088, height: 612 }, deviceScaleFactor: 2 });
  }
  p.setDefaultTimeout(4500);
  p.on('pageerror', (err) => errors.push(err.message));
  p.on('request', (req) => {
    if (/^https?:/.test(req.url())) network.push(req.url());
  });
  if (name !== 'app')
    await p.goto(pathToFileURL(resolve(binary || 'dist/Photo-Attribution-Engine.html')).href);
  await p.waitForSelector('#app[data-mode=demo][data-status=ready]');
  await p.evaluate(() => document.fonts.ready);
  if (name === 'app') assert(await p.locator('body.native').count());
  await p.evaluate(() => {
    window.testCopies = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.testCopies.push(text);
        },
      },
    });
  });
  const text = (s) => p.locator(s).textContent();
  const copies = () => p.evaluate(() => window.testCopies);
  const click = (s) => p.locator(s).click();
  const expectFile = async (f) =>
    p.waitForFunction((value) => document.querySelector('#name').textContent === value, f);
  const expectCredits = async (credit) =>
    p.waitForFunction((value) => document.querySelector('#credit').textContent === value, credit);
  const menu = async (id, opt) => {
    await click('[data-menu="' + id + '"]');
    await p.locator('#popup button').filter({ hasText: opt }).click();
  };
  const counts = () => p.locator('footer span').allTextContents();
  assert.deepEqual(await counts(), ['8', '4', '2']);
  assert.equal(await text('#name'), corpus[1].file);
  assert.equal(await text('#credit'), corpus[1].credit);
  assert.equal(await p.locator('#log .log').count(), 7);
  await p.waitForSelector('#wire:not([hidden])');
  assert(
    await p.locator('#log').evaluate((node) => node.scrollHeight <= node.clientHeight + 1),
    'seven trace rows should fit the first view',
  );
  const firstBounds = await p.locator('#app').boundingBox();
  if (process.env.PAE_SCREEN) await p.screenshot({ path: process.env.PAE_SCREEN });
  const wire = await p.locator('#wire .line').getAttribute('d');
  await p.locator('.part').last().hover();
  await p.waitForFunction(
    (old) => document.querySelector('#wire .line').getAttribute('d') !== old,
    wire,
  );
  assert.match(await text('.row.active'), /photoshop:Credit/);
  await click('#copy');
  assert.deepEqual(await copies(), [corpus[1].credit]);
  await menu('edit', 'все готовые');
  assert.equal((await copies())[1].split('\n').length, 8);
  await click('[data-filter=review]');
  assert.equal(await p.locator('.listrow').count(), 4);
  await p.locator('.listrow').filter({ hasText: '07-conflict' }).click();
  await click('#trace');
  assert.match(await text('#dialog'), /creators_disagree/);
  await click('#dismiss');
  await click('#copy');
  assert.equal(await p.locator('input[type=radio]:checked').count(), 0);
  assert(await p.locator('.edit .buttons button:last-child').isDisabled());
  assert.equal((await copies()).length, 2);
  await p.locator('input[type=radio]').last().check();
  await click('.edit .buttons button:last-child');
  const confirmed = 'Фото: Илья Орлов / Reuters';
  await expectCredits(confirmed);
  assert.deepEqual(await counts(), ['9', '3', '2']);
  assert.match(await text('.row.active'), /Илья Орлов/);
  await click('#copy');
  assert.equal((await copies()).at(-1), confirmed);
  await click('#prev');
  assert.equal(await text('#name'), corpus[5].file);
  await click('#copy');
  assert.equal((await copies()).length, 3);
  await click('#dismiss');
  await click('#next');
  await expectCredits(confirmed);
  await menu('edit', 'Изменить');
  await click('.edit .buttons button:first-child');
  assert.deepEqual(await counts(), ['8', '4', '2']);
  await click('#filename');
  await click('.listrow:first-child');
  for (const entry of corpus) {
    await expectFile(entry.file);
    assert.equal(await p.locator('#app').getAttribute('data-status'), entry.status, entry.file);
    if (entry.credit) assert.equal(await text('#credit'), entry.credit);
    await click('#next');
  }
  console.log(name, '14 demo files, copy, manual choice, trace, undo and filters OK');
  const files = corpus.slice(1, 3).map((t) => resolve('examples', t.file));
  const chooser = p.waitForEvent('filechooser');
  await click('#open');
  await (await chooser).setFiles(files);
  await p.waitForSelector('#app[data-mode=local]');
  await expectFile('02-newsroom.jpg');
  await p.waitForFunction(() => document.querySelector('#picture img')?.naturalWidth > 0);
  assert.equal(await p.locator('#picture .atlas').count(), 0);
  assert.equal(await text('#credit'), corpus[1].credit);
  await click('#picture');
  await p.waitForSelector('.zoom .full-photo img');
  await click('#dismiss');
  await click('#next');
  await expectFile('03-archive.jpg');
  assert.equal(await text('#credit'), corpus[2].credit);
  await p.locator('#files').setInputFiles([
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('bad') },
    { name: 'new.jpg', mimeType: 'image/jpeg', buffer: await readFile(files[0]) },
  ]);
  await expectFile('broken.jpg');
  assert.equal(await p.locator('#app').getAttribute('data-status'), 'blocked');
  await click('#next');
  await expectFile('new.jpg');
  await expectCredits(corpus[1].credit);
  const raw = (await readFile(files[1])).toString('base64');
  await p.evaluate((bytes) => {
    const dropped = new DataTransfer();
    dropped.items.add(
      new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], 'local-drop.jpg', {
        type: 'image/jpeg',
      }),
    );
    for (const type of ['dragover', 'drop'])
      document.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dropped }),
      );
  }, raw);
  await expectFile('local-drop.jpg');
  await expectCredits(corpus[2].credit);
  await menu('file', 'Открыть демо');
  await p.waitForSelector('#app[data-mode=demo]');
  if (name !== 'app') {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [730, 480],
      [756, 426],
      [836, 470],
      [1280, 720],
      [1920, 1080],
    ]) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const overflow = await p.evaluate(() =>
        [
          '#app',
          '#tools',
          '#tabs',
          '#credit',
          '#trace',
          '#copy',
          '#spec',
          '#menus',
          'footer',
          'body',
        ].filter((s) => {
          const node = document.querySelector(s);
          return node.scrollWidth > node.clientWidth + 1;
        }),
      );
      assert.deepEqual(overflow, [], name + ' ' + width + ' ' + overflow);
    }
    await click('#min');
    await p.waitForSelector('body.collapsed');
    await click('#min');
  } else {
    await click('#max');
    await p.waitForTimeout(500);
    const expanded = await p.locator('#app').boundingBox();
    assert(expanded.height >= firstBounds.height && expanded.width >= firstBounds.width, 'maximize');
    await click('#max');
    await p.waitForTimeout(500);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  console.log(name, 'file picker, original preview, broken file isolation, viewport checks, no HTTP OK');
} finally {
  await runtime?.close();
  await rm(temp, { recursive: true, force: true });
}
