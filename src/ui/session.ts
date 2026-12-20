import { analyzeFiles, type BatchRecord, type Field, messages } from '../browser.js';

export type Photo = (typeof import('../../assets/photos.json'))[number] & { src: string };
declare const DEMO: [string, string, Photo][];
const examples = DEMO;
const references = new Map(
  examples.map(([, , photo]) => [photo.sha256, { label: 'Wikimedia Commons', credit: photo.credit }]),
);
declare const WORKER64: string;
export type Status = BatchRecord['status'];
export type Selection = { text: string; origin?: Field; catalog?: boolean };
export type Frame = {
  file: File;
  result: BatchRecord;
  selected?: Selection;
  photo?: Photo;
  gallery?: Photo;
};
export const labels = { ready: 'Готово', review: 'Проверить', blocked: 'Без подписи' };
export const pad = (n: number) => String(n).padStart(2, '0');
export const finalCredit = (item: Frame) => item.selected?.text ?? item.result.credit;
export const status = (item: Frame): Status => (item.selected ? 'ready' : item.result.status);
export const evidence = (item: Frame) => item.result.trace.fields.filter((f) => f.role !== 'filename');
export const grouped = (item: Frame) =>
  Array.from(new Set(evidence(item).map((f) => f.path.split('.')[0])));
export const reasons = (item: Frame) => {
  const { result: r } = item;
  const hints: string[] = r.reasons.map((reason) => messages[reason]);
  if (r.reasons.includes('no_metadata') && !r.trace.reference)
    hints.push(
      'При пересылке или экспорте авторство могло пропасть. Откройте оригинал или укажите подпись вручную.',
    );
  else if (r.reasons.includes('reference_only'))
    hints.push('Сверьте подпись с карточкой источника. В самом снимке она не записана.');
  else if (r.reasons.includes('agency_missing') && r.suggestion)
    hints.push('Можно подтвердить подпись без агентства или дополнить ее вручную.');
  else if (r.reasons.includes('author_missing') && r.agency)
    hints.push('Найдено агентство «' + r.agency + '». Уточните имя фотографа у поставщика.');
  return hints;
};
export const sources = (item: Frame, role: 'author' | 'agency') => {
  const { trace } = item.result;
  const field = item.selected?.origin;
  if (field && (field.role === 'creator' ? role === 'author' : role === 'agency')) return [field];
  const keys = role === 'author' ? trace.authorFrom : trace.agencyFrom;
  return trace.fields.filter((f) => keys.includes(f.path));
};
export function encoding(item: Frame) {
  const fields = evidence(item);
  const known = fields.map((f) => f.encoding).filter(Boolean);
  return (
    known.find((s) => s?.endsWith('?')) ??
    (known.includes('UTF-8') || grouped(item).includes('XMP') ? 'UTF-8' : (known[0] ?? '—'))
  );
}

const decode = (str: string) => Uint8Array.from(atob(str), (ch) => ch.charCodeAt(0));
export type Collection = File[] | 'demo' | 'gallery';
export async function inspect(input: Collection, signal: AbortSignal): Promise<Frame[]> {
  const files = Array.isArray(input)
    ? input
    : examples.map(([name, raw, photo]) =>
        input === 'demo'
          ? new File([decode(raw)], name)
          : new File([decode(photo.src.slice(photo.src.indexOf(',') + 1))], photo.image, {
              type: 'image/jpeg',
            }),
      );
  const options = { signal, references: input === 'demo' ? undefined : references };
  const url = URL.createObjectURL(new Blob([decode(WORKER64)], { type: 'text/javascript' }));
  let rows: BatchRecord[];
  try {
    rows = await analyzeFiles(files, { ...options, workerUrl: url });
    if (rows.length && rows.every((r) => r.reasons.includes('worker_error'))) {
      rows = await analyzeFiles(files, { ...options, workerUrl: false });
    }
  } catch (error) {
    if (signal.aborted || !(error instanceof DOMException)) throw error;
    rows = await analyzeFiles(files, { ...options, workerUrl: false });
  } finally {
    URL.revokeObjectURL(url);
  }
  return rows.map((result, i) => ({
    file: files[i],
    result,
    photo: input === 'demo' ? examples[i][2] : undefined,
    gallery: input === 'gallery' ? examples[i][2] : undefined,
  }));
}
export function eventLog(item: Frame) {
  const { result: r } = item;
  const { trace } = r;
  const log: [string, string, string?][] = [['open', r.fileName]];
  const kinds = grouped(item);
  if (r.duplicateOf != null) log.push(['reuse', '#' + pad(r.duplicateOf + 1)]);
  if (kinds.length) log.push(['parse', kinds.join(' + ')]);
  if (trace.reference) log.push(['catalog', trace.reference.label, 'OK']);
  const paths = new Set([...trace.authorFrom, ...trace.agencyFrom]);
  for (const path of paths) {
    const conflict = trace.authorFrom.includes(path) ? !r.author : !r.agency;
    log.push(['resolve', path.replace(/^[^.]+\./, ''), conflict ? '?' : 'OK']);
  }
  if (trace.rule !== 'none') log.push(['match', trace.rule]);
  if (r.reasons.length) for (const reason of r.reasons) log.push(['check', reason, '!']);
  else log.push(['validate', 'credit', 'OK']);
  if (item.selected)
    log.push([
      'confirm',
      item.selected.catalog ? 'catalog' : (item.selected.origin?.path ?? 'manual'),
      'OK',
    ]);
  log.push(['emit', status(item)]);
  return log;
}
