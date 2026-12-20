import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromTags, batch, engine } from '../dist/index.mjs';
const photos = JSON.parse(readFileSync('assets/photos.json', 'utf8'));
const inputs = photos.map((p) => ({
  name: p.image,
  read: async () => readFileSync('assets/photos/' + p.image),
}));
const references = new Map(
  photos.map((p) => [p.sha256, { label: 'Wikimedia Commons', credit: p.credit }]),
);
function review(row, expected) {
  assert.equal(row.status, 'review');
  assert.equal(row.credit, null);
  assert.equal(row.suggestion, expected);
}
test('a creator alone in any standard is an editable draft, never an export', () => {
  for (const tags of [
    { iptc: { 'By-line': 'Ли Мэй' } },
    { exif: { Artist: 'Ли Мэй' } },
    { xmp: { 'dc:creator': 'Ли Мэй' } },
  ]) {
    const r = fromTags(tags);
    review(r, 'Фото: Ли Мэй');
    assert.equal(r.author, 'Ли Мэй');
    assert.equal(r.agency, null);
    assert.deepEqual(r.reasons, ['agency_missing']);
  }
  review(fromTags({ exif: { Artist: 'NASA/Keegan Barber' } }), 'Фото: NASA/Keegan Barber');
  review(fromTags({ xmp: { creator: 'Lena', Credit: 'Local Press' } }), 'Фото: Lena / Local Press');
  review(fromTags({ iptc: { Credit: 'Lena / Local Press' } }), 'Фото: Lena / Local Press');
  review(fromTags({ iptc: { Caption: 'Волонтеры. Фото: Анна Орлова' } }), 'Фото: Анна Орлова');
});
test('placeholders, copyright, email, camera data and unrelated prose cannot identify a photographer', () => {
  for (const tags of [
    { exif: { Artist: 'Unknown' } },
    { exif: { Artist: 'user@example.org' } },
    { xmp: { creator: 'staff' } },
    { exif: { Artist: 'Reuters' } },
    { exif: { Copyright: '© 2025 News', Model: 'Model X' } },
    { iptc: { Caption: 'Встреча в центре города' } },
  ]) {
    const r = fromTags(tags);
    assert.equal(r.author, null);
    assert.equal(r.credit, null);
    assert.equal(r.suggestion, null);
  }
});
test('conflicts within a role stop drafts even without known agencies', () => {
  for (const tags of [
    { exif: { Artist: 'Ana' }, xmp: { creator: 'Bella' } },
    { xmp: { creator: 'Ana', 'dc:creator': 'Bella' } },
    { iptc: { 'By-line': 'Ana', Credit: 'Independent' }, xmp: { Credit: 'Local' } },
    { exif: { Artist: 'Ana' }, iptc: { Source: 'First' }, xmp: { Source: 'Second' } },
    { iptc: { 'By-line': 'Ana', Credit: 'Reuters', Caption: 'Фото: Bella' } },
  ]) {
    const r = fromTags(tags);
    review(r, null);
    assert.ok(r.reasons.some((v) => v.endsWith('_disagree')));
  }
  const equivalent = fromTags({ iptc: { 'By-line': 'Анна', Credit: 'ТАСС' }, xmp: { Credit: 'TASS' } });
  assert.equal(equivalent.credit, 'Фото: Анна / ТАСС');
});
test('real files yield five drafts without a catalog and never borrow unrelated demo metadata', async () => {
  const rows = await batch(inputs);
  assert.equal(rows.filter((r) => r.status === 'blocked').length, 9);
  assert.equal(rows.filter((r) => r.status === 'review' && r.suggestion).length, 5);
  assert.ok(rows.every((r) => !r.credit && !r.trace.reference));
  review(rows[1], 'Фото: Pedro Piegas/PMPA');
});
test('exact local catalog matches are a separate source, with no silent override', async () => {
  const rows = await batch(inputs, { references });
  assert.equal(rows.filter((r) => r.reasons.includes('reference_only')).length, 9);
  assert.equal(rows.filter((r) => r.reasons.includes('reference_disagrees')).length, 4);
  assert.ok(rows.every((r) => r.status === 'review' && !r.credit));
  review(rows[1], null);
  assert.equal(rows[1].trace.reference.credit, 'Julio Ferreira / PMPA');
  assert.equal(rows[1].author, 'Pedro Piegas/PMPA');
  review(rows[2], 'Фото: Ibex73');
  assert.deepEqual(rows[2].trace.fields, []);
  assert.equal(rows[2].author, null);
  review(rows[7], 'Фото: NASA/Keegan Barber');
  const [renamed, other] = await batch(
    [
      { ...inputs[1], name: 'renamed.jpg' },
      { name: photos[1].image, read: async () => readFileSync('examples/10-empty.jpg') },
    ],
    { references },
  );
  assert.deepEqual(renamed.trace.reference, rows[1].trace.reference);
  assert.equal(other.trace.reference, undefined);
  assert.equal(other.status, 'blocked');
});
test('a catalog discrepancy also stops an otherwise ready agency credit, errors remain errors', () => {
  const ref = { label: 'Local', credit: 'Bella / Reuters' };
  const r = engine.decide(
    {
      fields: [
        { role: 'creator', path: 'IPTC.By-line', value: 'Ana' },
        { role: 'credit', path: 'IPTC.Credit', value: 'Reuters' },
      ],
    },
    'a.jpg',
    ref,
  );
  review(r, null);
  assert.deepEqual(r.reasons, ['reference_disagrees']);
  const error = engine.decide({ fields: [], error: 'invalid_file' }, 'bad.jpg', ref);
  assert.equal(error.status, 'blocked');
  assert.equal(error.suggestion, null);
});
