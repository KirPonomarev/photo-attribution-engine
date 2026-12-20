// Opt-in external reference check. No network request or image copy.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { analyze } from '../dist/index.mjs';
const path = process.argv[2];
if (!path) throw Error('Usage: node tools/check-iptc.mjs path/to/IPTC-PhotometadataRef-Std2024.1.jpg');
const bytes = readFileSync(path);
const sha256 = createHash('sha256').update(bytes).digest('hex');
assert.equal(
  sha256,
  'adb4d638d98b7a08272b8fd6937998b986a481d586c38aff0c3b7d5d266e5dbe',
  'Expected the original IPTC 2024.1 file',
);
const { status, credit, trace, reasons } = analyze(bytes);
const creators = trace.fields.filter((f) => f.role === 'creator');
assert.deepEqual(creators.map((f) => f.path).sort(), ['EXIF.Artist', 'IPTC.By-line', 'XMP.dc:creator']);
assert.ok(creators.every((f) => f.value === 'Creator1 (ref2024.1)'));
assert.equal(status, 'review');
assert.equal(credit, null);
assert.ok(reasons.includes('unknown_credit'));
console.log(
  JSON.stringify(
    {
      reference: 'IPTC 2024.1',
      url: 'https://iptc.org/std/photometadata/examples/IPTC-PhotometadataRef-Std2024.1.jpg',
      sha256,
      version: JSON.parse(readFileSync('package.json', 'utf8')).version,
      ruleVersion: trace.ruleVersion,
      matchedCreatorFields: creators.map((f) => f.path),
      status,
      credit,
      reasons,
    },
    null,
    2,
  ),
);
