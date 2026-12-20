import { analyzeFiles, type BatchRecord, type Field, messages } from '../browser.js';

export type Photo = (typeof import('../../assets/photos.json'))[number] & { src: string };
declare const DEMO: [string, string, Photo][];
declare const WORKER64: string;
export type Status = BatchRecord['status'];
export type Selection = { text: string; creator?: Field };
export type Frame = { file: File; result: BatchRecord; selected?: Selection; photo?: Photo };
export const labels = { ready: 'Готово', review: 'Проверить', blocked: 'Без подписи' };
export const pad = (n: number) => String(n).padStart(2, '0');
export const finalCredit = (item: Frame) => item.selected?.text ?? item.result.credit;
export const status = (item: Frame): Status => (item.selected ? 'ready' : item.result.status);
export const evidence = (item: Frame) => item.result.trace.fields.filter((f) => f.role !== 'filename');
export const grouped = (item: Frame) =>
  Array.from(new Set(evidence(item).map((f) => f.path.split('.')[0])));
export const reasons = (item: Frame) => item.result.reasons.map((reason) => messages[reason]);
export const sources = (item: Frame, role: 'author' | 'agency') => {
  const { trace } = item.result;
  if (role === 'author' && item.selected?.creator) return [item.selected.creator];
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
export async function inspect(input: File[] | 'demo', signal: AbortSignal): Promise<Frame[]> {
  const files = input === 'demo' ? DEMO.map(([name, raw]) => new File([decode(raw)], name)) : input;
  const url = URL.createObjectURL(new Blob([decode(WORKER64)], { type: 'text/javascript' }));
  let rows: BatchRecord[];
  try {
    rows = await analyzeFiles(files, { signal, workerUrl: url });
    if (rows.length && rows.every((r) => r.reasons.includes('worker_error'))) {
      rows = await analyzeFiles(files, { workerUrl: false, signal });
    }
  } catch (error) {
    if (signal.aborted || !(error instanceof DOMException)) throw error;
    rows = await analyzeFiles(files, { workerUrl: false, signal });
  } finally {
    URL.revokeObjectURL(url);
  }
  return rows.map((result, i) => ({
    file: files[i],
    result,
    photo: input === 'demo' ? DEMO[i][2] : undefined,
  }));
}
export function eventLog(item: Frame) {
  const { result: r } = item;
  const { trace } = r;
  const log: [string, string, string?][] = [['open', r.fileName]];
  const kinds = grouped(item);
  if (r.duplicateOf != null) log.push(['reuse', '#' + pad(r.duplicateOf + 1)]);
  if (kinds.length) log.push(['parse', kinds.join(' + ')]);
  const paths = new Set([...trace.authorFrom, ...trace.agencyFrom]);
  for (const path of paths) {
    const conflict = trace.authorFrom.includes(path) ? !r.author : !r.agency;
    log.push(['resolve', path.replace(/^[^.]+\./, ''), conflict ? '?' : 'OK']);
  }
  if (trace.rule !== 'none') log.push(['match', trace.rule]);
  if (r.reasons.length) for (const reason of r.reasons) log.push(['check', reason, '!']);
  else log.push(['validate', 'credit', 'OK']);
  if (item.selected) log.push(['confirm', item.selected.creator?.path ?? 'manual', 'OK']);
  log.push(['emit', status(item)]);
  return log;
}
