import ExifReader from 'exifreader';
import { DOMParser, onErrorStopParsing } from '@xmldom/xmldom';
import { clean, MAX_BYTES, type Field, type Role, type Extraction } from './model.js';

type Tags = Record<string, unknown>;
const record = (obj: unknown): Tags => (obj && typeof obj === 'object' ? (obj as Tags) : {});
function strings(tag: unknown): string[] {
  if (typeof tag === 'string') return [tag];
  if (Array.isArray(tag)) return tag.flatMap(strings);
  const el = record(tag);
  if (Array.isArray(el.value) && el.value.some((v) => typeof v !== 'number')) return strings(el.value);
  const data = el['x-default'] ?? el.description ?? el.value;
  return data == null || typeof data === 'number' ? [] : strings(data);
}
const utf8 = new TextDecoder('utf-8', { fatal: true });
function decodeIptc(tag: unknown, charset: unknown): { values: string[]; encoding?: string } {
  const raw = record(tag).value;
  if (!Array.isArray(raw) || !raw.length || !raw.every((n) => Number.isInteger(n) && n >= 0 && n < 256))
    return { values: strings(tag) };
  const bytes = Uint8Array.from(raw);
  if (!bytes.some((x) => x >= 128)) return { values: strings(tag), encoding: 'ASCII' };
  try {
    return { values: [utf8.decode(bytes)], encoding: 'UTF-8' };
  } catch {
    // A guessed legacy charset must never be treated as verified.
    if (!charset) {
      const guess = new TextDecoder('windows-1251').decode(bytes);
      if (/[а-яА-ЯёЁ]{3}/u.test(guess)) return { values: [guess], encoding: 'Windows-1251?' };
    }
    return { values: strings(tag), encoding: 'unknown?' };
  }
}

/** Whitelist editorial fields. Never expose GPS, thumbnails, contact info or the raw XMP packet. */
export function fieldsFromTags(tags: unknown): Field[] {
  const t = record(tags),
    i = record(t.iptc),
    x = record(t.xmp),
    e = record(t.exif);
  const dc = record(x.dc),
    ps = record(x.photoshop);
  const out: Field[] = [];
  function add(role: Role, path: string, tag: unknown) {
    if (tag == null) return;
    if (Array.isArray(tag)) {
      for (const part of tag) add(role, path, part);
      return;
    }
    const { values, encoding } = path.startsWith('IPTC.')
      ? decodeIptc(tag, i['Coded Character Set'])
      : { values: strings(tag), encoding: undefined };
    for (const raw of values) {
      const v = clean(raw);
      // A caption is weak evidence. Retain only the last segment, never the full story.
      const value = role === 'caption' ? v.slice(-240) : v.slice(0, 1024);
      if (!value || value === '[object Object]') continue;
      out.push({
        role,
        path,
        value,
        encoding: v.length > 1024 && role !== 'caption' ? 'truncated?' : encoding,
      });
    }
  }
  // Keep distinct values even when a reader exposes both qualified and short keys.
  function variants(role: Role, path: string, ...tags: unknown[]) {
    const start = out.length;
    for (const tag of tags) add(role, path, tag);
    const found = out.splice(start);
    const seen = new Set<string>();
    for (const field of found) {
      if (seen.has(field.value)) continue;
      seen.add(field.value);
      out.push(field);
    }
  }
  variants('creator', 'IPTC.By-line', i['By-line'], i.Byline, i.Creator);
  variants('creator', 'XMP.dc:creator', x.creator, x['dc:creator'], dc.creator);
  add('creator', 'EXIF.Artist', e.Artist);
  add('credit', 'IPTC.Credit', i.Credit);
  variants('credit', 'XMP.photoshop:Credit', x.Credit, x['photoshop:Credit'], ps.Credit);
  add('source', 'IPTC.Source', i.Source);
  variants('source', 'XMP.photoshop:Source', x.Source, x['photoshop:Source'], ps.Source);
  add('copyright', 'IPTC.Copyright Notice', i['Copyright Notice']);
  add('copyright', 'XMP.dc:rights', x.rights ?? dc.rights);
  add('copyright', 'EXIF.Copyright', e.Copyright);
  add('caption', 'IPTC.Caption', i['Caption/Abstract'] ?? i.Caption);
  add('caption', 'XMP.dc:description', x.description ?? dc.description);
  add('caption', 'EXIF.ImageDescription', e.ImageDescription);
  return out;
}

export function sniff(data: Uint8Array): 'jpeg' | 'tiff' | 'png' | 'webp' | undefined {
  if (data.length < 12) return;
  const header = String.fromCharCode(...data.subarray(0, 12));
  if (header.startsWith('\xff\xd8\xff')) return 'jpeg';
  if (/^(II\x2a\x00|MM\x00\x2a)/.test(header)) return 'tiff';
  if (header.startsWith('\x89PNG\r\n\x1a\n')) return 'png';
  if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') return 'webp';
}
export function extract(bytes: Uint8Array): Extraction {
  if (!(bytes instanceof Uint8Array)) return { fields: [], error: 'invalid_file' };
  if (bytes.byteLength > MAX_BYTES) return { fields: [], error: 'too_large' };
  if (!sniff(bytes)) return { fields: [], error: 'invalid_file' };
  try {
    const tags = ExifReader.load(bytes, {
      expanded: true,
      computed: false,
      includeTags: { exif: ['Artist', 'Copyright', 'ImageDescription'], iptc: true, xmp: true },
      domParser: new DOMParser({ onError: onErrorStopParsing }),
    });
    return { fields: fieldsFromTags(tags) };
  } catch {
    return { fields: [], error: 'parser_error' };
  }
}
