// Tiny artificial files for reproducible parsing tests. No newsroom material.
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
const b = (s) => Buffer.from(s);
const join = (...items) => Buffer.concat(items);
function be16(n) {
  const buf = Buffer.alloc(2);
  buf.writeUInt16BE(n);
  return buf;
}
function be32(n) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32BE(n);
  return buf;
}
function le32(n) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(n);
  return buf;
}
const dir = new URL('../examples/', import.meta.url);
const seed = readFileSync(new URL('06-export.jpg', dir));
// Reuse the neutral JPEG test pattern, dropping its APP13 record.
const prefix = seed.subarray(0, 20);
const pixels = seed.subarray(22 + seed.readUInt16BE(22));
function segment(marker, data) {
  return join(Buffer.from([0xff, marker]), be16(data.length + 2), data);
}
function iptc(fields, charset = true) {
  const blocks = Object.entries(fields).map(([id, value]) => {
    const data = b(value);
    return join(Buffer.from([28, 2, Number(id)]), be16(data.length), data);
  });
  const raw = join(charset ? Buffer.from([28, 1, 90, 0, 3, 27, 37, 71]) : Buffer.alloc(0), ...blocks);
  return segment(
    237,
    join(
      b('Photoshop 3.0\0' + '8BIM'),
      be16(1028),
      be16(0),
      be32(raw.length),
      raw,
      Buffer.alloc(raw.length % 2),
    ),
  );
}
function xmp(name, credit) {
  return b(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"><dc:creator><rdf:Seq><rdf:li>' +
      name +
      '</rdf:li></rdf:Seq></dc:creator><photoshop:Credit>' +
      credit +
      '</photoshop:Credit></rdf:Description></rdf:RDF></x:xmpmeta>',
  );
}
function jpegXmp(name, credit) {
  return segment(225, join(b('http://ns.adobe.com/xap/1.0/\0'), xmp(name, credit)));
}
const jpeg = (...tags) => join(prefix, ...tags, pixels);
const write = (name, bytes) => writeFileSync(new URL(name, dir), bytes);
write(
  '07-conflict.jpg',
  jpeg(iptc({ 80: 'Анна Соколова', 110: 'Reuters' }), jpegXmp('Илья Орлов', 'Reuters')),
);
write(
  '08-pool.jpg',
  jpeg(iptc({ 80: 'Anna Sokolova', 110: 'Anna Sokolova / Pool via Getty Images', 115: 'Reuters' })),
);
write(
  '09-legacy.jpg',
  jpeg(iptc({ 80: Buffer.from('c8e2e0ed20cef0ebeee2', 'hex'), 110: 'TASS' }, false)),
);
write('10-empty.jpg', jpeg());
write('11-stock.jpg', jpeg(iptc({ 80: 'Nina North', 110: 'Shutterstock' })));
function pngChunk(type, bytes) {
  const payload = join(b(type), bytes);
  return join(be32(bytes.length), payload, be32(crc32(payload)));
}
write(
  '12-sample.png',
  join(
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', join(be32(1), be32(1), Buffer.from([8, 0, 0, 0, 0]))),
    pngChunk('iTXt', join(b('XML:com.adobe.xmp\0'), Buffer.alloc(4), xmp('Sasha May', 'Reuters'))),
    pngChunk('IDAT', deflateSync(Buffer.from([0, 127]))),
    pngChunk('IEND', Buffer.alloc(0)),
  ),
);
const vp8 = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64').subarray(
  12,
);
const meta = xmp('Sasha May', 'Getty Images');
const body = join(
  b('WEBPVP8X'),
  le32(10),
  Buffer.from([4]),
  Buffer.alloc(9),
  vp8,
  b('XMP '),
  le32(meta.length),
  meta,
  Buffer.alloc(meta.length % 2),
);
write('13-sample.webp', join(b('RIFF'), le32(body.length), body));
function tiff() {
  const packet = xmp('Sasha May', 'РИА Новости');
  const count = 10;
  const offset = 8 + 2 + 12 * count + 4;
  const dirEntry = (tag, format, value, len = 1) =>
    join(be16(tag), be16(format), be32(len), format === 3 ? join(be16(value), be16(0)) : be32(value));
  return join(
    b('MM'),
    be16(42),
    be32(8),
    be16(count),
    dirEntry(256, 4, 1),
    dirEntry(257, 4, 1),
    dirEntry(258, 3, 8),
    dirEntry(259, 3, 1),
    dirEntry(262, 3, 1),
    dirEntry(273, 4, offset),
    dirEntry(277, 3, 1),
    dirEntry(278, 4, 1),
    dirEntry(279, 4, 1),
    dirEntry(700, 1, offset + 2, packet.length),
    be32(0),
    Buffer.from([127, 0]),
    packet,
  );
}
write('14-sample.tiff', tiff());
