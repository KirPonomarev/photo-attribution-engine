import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createEngine, fromTags, analyze, extract, batch, MAX_BYTES } from '../dist/index.mjs';
import { analyzeFiles } from '../dist/browser.mjs';
const read = (file) => readFileSync('examples/' + file);
const gold = JSON.parse(readFileSync('tests/corpus.json', 'utf8'));
const defaultRules = () => JSON.parse(readFileSync('rules/editorial.json', 'utf8'));
test('every demo image has an independent expectation', () => {
  assert.deepEqual(
    readdirSync('examples')
      .filter((x) => !x.startsWith('.'))
      .sort(),
    gold.map((x) => x.file),
  );
});
for (const item of gold)
  test(item.file + ' — ' + item.status, () => {
    const row = analyze(read(item.file), item.file);
    assert.equal(row.status, item.status);
    assert.equal(row.credit, item.credit);
    assert.equal(row.author, item.author);
    assert.equal(row.agency, item.agency);
    if ('suggestion' in item) assert.equal(row.suggestion, item.suggestion);
    if (item.reason) assert.ok(row.reasons.includes(item.reason));
    if (item.status === 'ready') {
      assert.ok(row.trace.authorFrom.length && row.trace.agencyFrom.length);
      assert.deepEqual(row.reasons, []);
      assert.equal(analyze(read(item.file), 'renamed.bin').credit, item.credit);
    }
  });
test('a compound line is preserved, independently of Source and Copyright', () => {
  const r = fromTags({
    iptc: { 'By-line': 'A. Soto', Credit: 'A. Soto / Pool via Getty Images', Source: 'Reuters' },
    exif: { Copyright: 'Example Media' },
  });
  assert.equal(r.suggestion, 'Фото: A. Soto / Pool via Getty Images');
  assert.equal(r.agency, 'Getty Images');
  assert.deepEqual(r.trace.agencyFrom, ['IPTC.Credit']);
  assert.equal(r.credit, null);
});
test('different roles alone do not indicate a mismatch', () => {
  const r = fromTags({
    iptc: { 'By-line': 'A. Soto', Credit: 'Reuters', Source: 'Getty Images' },
    exif: { Copyright: 'Example' },
  });
  assert.equal(r.credit, 'Фото: A. Soto / Reuters');
});
test('disagreement inside one role withholds the suggestion', () => {
  const r = fromTags({ iptc: { Credit: 'Reuters', 'By-line': 'Tom' }, xmp: { Credit: 'Getty Images' } });
  assert.equal(r.status, 'review');
  assert.equal(r.credit, null);
  assert.equal(r.suggestion, null);
  assert.ok(r.reasons.includes('credits_disagree'));
});
test('multiple creators are not reduced to the first', () => {
  const r = fromTags({
    xmp: { creator: { value: [{ value: 'Alex' }, { value: 'Tim' }] }, Credit: 'Reuters' },
  });
  assert.equal(r.status, 'review');
  assert.equal(r.author, null);
});
test('aliases, unicode composition, whitespace and equivalent names', () => {
  const r = fromTags({
    iptc: { Credit: 'RIA  Novosti', 'By-line': ' A\u0301na  Diaz ' },
    xmp: { dc: { creator: 'Ána Diaz' } },
  });
  assert.equal(r.credit, 'Фото: Ána Diaz / РИА Новости');
  assert.deepEqual(r.trace.authorFrom, ['IPTC.By-line', 'XMP.dc:creator']);
});
test('a second name inside an explicit credit line triggers review', () => {
  const r = fromTags({ iptc: { Credit: 'Jane / ТАСС', 'By-line': 'John' } });
  assert.equal(r.status, 'review');
  assert.equal(r.credit, null);
  assert.equal(r.suggestion, null);
});
test('a filename can never replace a verified agency or produce a ready result', () => {
  const tags = { iptc: { 'By-line': 'Maria' } };
  assert.equal(fromTags(tags, 'TASS_003.jpg').status, 'review');
  tags.iptc.Credit = 'Reuters';
  assert.equal(fromTags(tags, 'shutterstock_87.jpg').credit, 'Фото: Maria / Reuters');
});
test('captions can suggest names but cannot assign authorship', () => {
  const row = fromTags({ iptc: { Caption: 'Москва. Фото: Юрий Орлов / ТАСС.' } });
  assert.equal(row.suggestion, 'Фото: Юрий Орлов / ТАСС');
  assert.equal(row.credit, null);
});
test('decline unknown authors, unknown credits and placeholders', () => {
  assert.equal(fromTags({ iptc: { 'By-line': 'Unknown', Credit: 'Reuters' } }).credit, null);
  assert.equal(
    fromTags({ iptc: { 'By-line': 'Max', Credit: 'Photo Foundation', Source: 'Reuters' } }).credit,
    null,
  );
  assert.equal(fromTags({ xmp: { creator: 'Max', Credit: 'NotReuters' } }).credit, null);
});
test('never emit GPS, MakerNote or raw XMP, strip control codes and parent directory', () => {
  const r = fromTags(
    {
      exif: { Artist: 'Ann\n Smith', MakerNote: 'hidden', GPSLongitude: 123 },
      xmp: { Credit: 'Reuters', _raw: 'hidden' },
    },
    '/private/review/asset.jpeg',
  );
  assert.equal(r.fileName, 'asset.jpeg');
  assert.equal(r.credit, 'Фото: Ann Smith / Reuters');
  assert.doesNotMatch(JSON.stringify(r), /GPS|hidden|_raw|private/);
});
test('JSON rules are validated, versioned and isolated', () => {
  const config = defaultRules();
  config.version = '1.1.0';
  config.prefix = 'Photo';
  const custom = createEngine(config);
  config.agencies[0].label = 'changed';
  const row = custom.analyze(read('03-archive.jpg'));
  assert.equal(row.credit, 'Photo: Анна Орлова / РИА Новости');
  assert.equal(row.trace.ruleVersion, '1.1.0');
  config.agencies[0].aliases.push('Reuters');
  assert.throws(() => createEngine(config));
  assert.throws(() => createEngine({ version: '1', agencies: [] }));
});
test('reject non-binary inputs without ever treating them as URLs or paths', () => {
  for (const bad of [null, 'example.jpeg', new Uint8Array(10)])
    assert.equal(extract(bad).error, 'invalid_file');
});
test('batch hashes once per input, extracts once per byte sequence and repeats policy per name', async () => {
  let count = 0;
  const bytes = read('10-empty.jpg');
  const input = (name, ms) => ({
    name,
    read: async () => {
      await new Promise((r) => setTimeout(r, ms));
      return bytes;
    },
  });
  const result = await batch([input('one.jpg', 25), input('tass_01.jpg', 0)], {
    jobs: 2,
    process: async () => {
      count++;
      return { fields: [{ path: 'EXIF.Artist', role: 'creator', value: 'Maria' }] };
    },
  });
  assert.equal(count, 1);
  assert.equal(result[0].status, 'review');
  assert.equal(result[0].suggestion, 'Фото: Maria');
  assert.equal(result[0].credit, null);
  assert.equal(result[1].status, 'review');
  assert.equal(result[1].suggestion, 'Фото: Maria / ТАСС');
  assert.equal(result[1].duplicateOf, 0);
  assert.equal(result[0].duplicateOf, null);
  assert.equal(result[0].trace.fields.length, 1);
});
test('a read error and oversized file do not stop the next photo', async () => {
  let called = false;
  const result = await batch([
    {
      name: 'large',
      size: MAX_BYTES + 1,
      read: () => {
        called = true;
      },
    },
    {
      name: 'error',
      read: () => {
        throw Error('read');
      },
    },
    { name: 'good', read: () => read('02-newsroom.jpg') },
  ]);
  assert.equal(called, false);
  assert.deepEqual(
    result.map((r) => r.reasons[0]),
    ['too_large', 'unreadable', undefined],
  );
  assert.equal(result[2].status, 'ready');
  await assert.rejects(batch([], { jobs: 12 }));
});
test('browser SDK in single-thread mode reads File objects', async () => {
  const rows = await analyzeFiles([new File([read('02-newsroom.jpg')], 'sample.jpg')], {
    workerUrl: false,
  });
  assert.equal(rows[0].credit, 'Фото: Mila Rowe / Reuters');
});
test('a cancelled batch cannot proceed to the next file or publish a partial result', async () => {
  const controller = new AbortController();
  const reads = [];
  await assert.rejects(
    batch(
      ['a', 'b'].map((name) => ({
        name,
        read: async () => {
          reads.push(name);
          controller.abort();
          return read('02-newsroom.jpg');
        },
      })),
      { signal: controller.signal, jobs: 1 },
    ),
    { name: 'AbortError' },
  );
  assert.deepEqual(reads, ['a']);
  await assert.rejects(
    analyzeFiles([new File([], 'unused')], { signal: controller.signal, workerUrl: false }),
    { name: 'AbortError' },
  );
});
