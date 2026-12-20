// UI smoke tests use a private clipboard stub, never the owner's clipboard.
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { chromium, webkit, _electron } from 'playwright';
const [name = 'chromium', binary] = process.argv.slice(2);
const corpus = JSON.parse(await readFile('tests/corpus.json', 'utf8'));
const photos = JSON.parse(await readFile('assets/photos.json', 'utf8'));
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
  await p.locator('#picture img').evaluate((img) => img.decode());
  await p.waitForSelector('#wire:not([hidden])', { timeout: 12000 });
  assert(
    await p.locator('#log').evaluate((node) => node.scrollHeight <= node.clientHeight + 1),
    'seven trace rows should fit the first view',
  );
  const firstBounds = await p.locator('#app').boundingBox();

  async function snapshot(id) {
    if (process.env.PAE_VISUAL) {
      await p.screenshot({
        path: join(process.env.PAE_VISUAL, name + '-' + id + '.png'),
        scale: 'css',
        fullPage: true,
      });
    }
  }
  async function layout(width, height) {
    const diagnostics = await p.evaluate(() => {
      const el = (selector) => document.querySelector(selector);
      const rect = (selector) => el(selector).getBoundingClientRect();
      const clipped = [
        '#app',
        '#tools',
        '#tabs',
        '#trace',
        '#open',
        '#prev',
        '#next',
        '#copy',
        '#spec',
        '#menus',
        'footer',
        'body',
        '#tree',
        '#log',
        '#credit',
      ].filter((selector) => {
        const n = el(selector);
        return (
          n.scrollWidth > n.clientWidth + 1 ||
          (['#log', '#tree', '#spec', '#credit'].includes(selector) &&
            n.scrollHeight > n.clientHeight + 1)
        );
      });
      const heights = ['#filename', '#open', '#prev', '#next', '#trace', '#copy', '#credit'].map(
        (s) => rect(s).height,
      );
      const fonts = [
        '#open',
        '#trace',
        '#copy',
        '#spec dt',
        '#log',
        '#credit',
        '#filename',
        '#menus button',
      ].map((s) => getComputedStyle(el(s)).fontSize);
      const centered = [
        ['#open', '#prev', '#filename'],
        ['#copy', '#trace', '#credit'],
      ].map((selectors) => {
        const centers = selectors.map((s) => rect(s).top + rect(s).height / 2);
        return Math.max(...centers) - Math.min(...centers);
      });
      const aligned = [
        ['#open', '#copy'],
        ['#filename', '#credit'],
        ['#trace', '#pager'],
      ].map(([a, b]) =>
        Math.max(Math.abs(rect(a).left - rect(b).left), Math.abs(rect(a).right - rect(b).right)),
      );
      return { clipped, heights, fonts, centered, aligned, wire: !el('#wire').hasAttribute('hidden') };
    });
    const label = name + ' ' + width + 'x' + height + ' ' + JSON.stringify(diagnostics);
    assert.deepEqual(diagnostics.clipped, [], label);
    if (width >= 750) {
      assert.deepEqual(
        diagnostics.fonts,
        ['13px', '13px', '13px', '13px', '12px', '14px', '13px', '13px'],
        label,
      );
      assert(
        diagnostics.heights.every((v) => v === 28),
        label,
      );
      assert(
        diagnostics.centered.every((v) => v <= 0.5),
        label,
      );
      assert(diagnostics.wire, label);
      assert(
        diagnostics.aligned.every((v) => v <= 0.5),
        label,
      );
    } else {
      assert(
        diagnostics.heights.every((v) => v === 34),
        label,
      );
    }
    await snapshot(width + 'x' + height);
  }
  await layout(firstBounds.width, firstBounds.height);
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
  await snapshot('filters');
  assert.equal(await p.locator('.listrow').count(), 4);
  await p.locator('.listrow').filter({ hasText: '07-conflict' }).click();
  await click('#trace');
  await snapshot('graph');
  assert.match(await text('#dialog'), /creators_disagree/);
  await p.locator('#dialog button').filter({ hasText: 'Проверить…' }).click();
  assert.equal((await copies()).length, 2);
  await snapshot('author');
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
    const photo = photos.find((r) => r.example === entry.file);
    assert.equal(await text('#byline span'), photo.credit);
    assert.equal(await p.locator('#picture img').getAttribute('alt'), photo.caption);
    assert.equal(
      await p.locator('#picture img').evaluate(async (img) => {
        await img.decode();
        return img.naturalWidth;
      }),
      1280,
    );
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
  assert(await p.locator('#byline').isHidden());
  assert.equal(await text('#byline span'), '');
  assert.equal(await text('#spec-title'), 'Снимок');
  assert.equal(await text('#legend'), 'Фотокредит');
  assert.equal(await text('#credit'), corpus[1].credit);
  await click('#picture');
  await p.waitForSelector('.zoom .full-photo img');
  assert.equal(await p.locator('.photo-info').count(), 0);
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
  assert.equal(await text('#legend'), 'Учебный фотокредит');
  await click('#byline');
  await p.locator('.news img').evaluate((img) => img.decode());
  assert(
    await p
      .locator('.news img')
      .evaluate(
        (img) =>
          getComputedStyle(img).objectFit === 'contain' &&
          img.clientHeight <= img.parentElement.clientHeight &&
          img.clientWidth <= img.parentElement.clientWidth,
      ),
  );
  await snapshot('source');
  const active = photos.find((r) => r.example === corpus[1].file);
  assert.equal(await text('.news .photo-info p'), active.caption);
  assert.equal(await text('.photo-links strong'), active.credit);
  if (name === 'app') assert.equal(await p.locator('.photo-links a').count(), 0);
  else
    assert.deepEqual(
      await p.locator('.photo-links a').evaluateAll((nodes) => nodes.map((a) => a.href)),
      [active.source, active.terms],
    );
  await click('.photo-links button');
  await p.waitForFunction((s) => window.testCopies.at(-1)?.includes(s), active.source);
  const attribution = (await copies()).at(-1);
  assert(
    attribution.includes(active.credit) &&
      attribution.includes(active.terms) &&
      attribution.includes(active.original),
  );
  assert(!attribution.includes('Reuters'));
  await click('#picture');
  await p.waitForSelector('.news .photo-info');
  await click('#dismiss');
  await p.waitForSelector('#flash', { state: 'hidden' });
  if (name !== 'app') {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [730, 480],
      [756, 426],
      [836, 470],
      [929, 503],
      [920, 460],
      [960, 520],
      [970, 480],
      [1104, 621],
      [1280, 720],
      [1920, 1080],
    ]) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await layout(width, height);
    }
    await click('#min');
    await p.waitForSelector('body.collapsed');
    await click('#min');
  } else if (process.platform === 'darwin') {
    assert(await p.locator('body.mac').count(), 'macOS host marker');
    assert(await p.locator('#max').isHidden(), 'macOS uses its native window buttons');
    const win = await runtime.browserWindow(p);
    for (const [width, height] of [
      [756, 426],
      [960, 520],
      [1104, 621],
      [1104, 460],
    ]) {
      await win.evaluate((w, [x, y]) => w.setContentSize(x, y, false), [width, height]);
      await p.waitForFunction(([x, y]) => innerWidth === x && innerHeight === y, [width, height]);
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await layout(width, height);
    }
  } else {
    await click('#max');
    await p.waitForTimeout(500);
    const expanded = await p.locator('#app').boundingBox();
    assert(expanded.height >= firstBounds.height && expanded.width >= firstBounds.width, 'maximize');
    await click('#max');
    await p.waitForTimeout(500);
  }
  if (name !== 'app') await p.setViewportSize({ width: 960, height: 520 });
  await menu('file', 'Проверить фото галереи');
  await p.waitForSelector('#app[data-mode=gallery]');
  await expectFile(photos[1].image);
  assert.deepEqual(await counts(), ['0', '14', '0']);
  const beforeReview = await copies();
  await menu('edit', 'все готовые');
  assert.deepEqual(await copies(), beforeReview);
  await click('#copy');
  await snapshot('catalog-conflict');
  assert.match(await text('.sourceList'), /Wikimedia Commons/);
  assert.match(await text('.sourceList'), /Pedro Piegas/);
  assert.equal(await p.locator('#editCredit').inputValue(), '');
  assert.equal(await p.locator('input[type=radio]:checked').count(), 0);
  assert(await p.locator('.edit .buttons button:last-child').isDisabled());
  await p.locator('input[type=radio]').first().check();
  assert.equal(await p.locator('#editCredit').inputValue(), 'Фото: ' + photos[1].credit);
  await click('.edit .buttons button:last-child');
  await expectCredits('Фото: ' + photos[1].credit);
  await menu('edit', 'все готовые');
  assert.equal((await copies()).at(-1), photos[1].image + ' — Фото: ' + photos[1].credit);
  await menu('edit', 'Изменить');
  await click('.edit .buttons button:first-child');
  await click('#next');
  await expectFile(photos[2].image);
  assert.match(await text('#legend'), /Черновик · Commons/);
  await expectCredits('Фото: ' + photos[2].credit);
  await click('#copy');
  assert.match(await text('#dialog'), /В файле нет полей авторства/);
  await click('#dismiss');
  await p.locator('#files').setInputFiles([
    {
      name: 'my-photo.jpg',
      mimeType: 'image/jpeg',
      buffer: await readFile('assets/photos/' + photos[7].image),
    },
    { name: 'empty.jpg', mimeType: 'image/jpeg', buffer: await readFile('examples/10-empty.jpg') },
  ]);
  await expectFile('my-photo.jpg');
  assert.equal(await text('#legend'), 'Черновик');
  await snapshot('creator-draft');
  await click('#copy');
  assert.equal(await p.locator('#editCredit').inputValue(), 'Фото: NASA/Keegan Barber');
  await p.locator('#editCredit').fill('Фото: Keegan Barber / NASA');
  await click('.edit .buttons button:last-child');
  await expectCredits('Фото: Keegan Barber / NASA');
  await click('#next');
  await expectFile('empty.jpg');
  await click('#copy');
  assert.match(await text('#dialog'), /Откройте оригинал/);
  assert.equal(await p.locator('#editCredit').inputValue(), '');
  assert.equal(await p.locator('.sourceList').count(), 0);
  await click('#dismiss');
  console.log(name, 'catalog conflict, draft, manual correction and batch copy OK');
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  console.log(name, 'file picker, original preview, broken file isolation, viewport checks, no HTTP OK');
} finally {
  await runtime?.close();
  await rm(temp, { recursive: true, force: true });
}
