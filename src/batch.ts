import { engine, type Engine } from './engine.js';
import { extract as extractInThread } from './extract.js';
import { MAX_BYTES, type BatchRecord, type Extraction, type Reference } from './model.js';

export type Input = { name: string; read: () => Promise<Uint8Array>; size?: number };
export type BatchOptions = {
  engine?: Engine;
  jobs?: number;
  signal?: AbortSignal;
  /** Optional offline credits keyed by the SHA-256 of the entire original file. */
  references?: ReadonlyMap<string, Reference>;
  process?: (bytes: Uint8Array, lane: number) => Promise<Extraction>;
};
export function checkJobs(jobs: number) {
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 8)
    throw RangeError('Число обработчиков должно быть от 1 до 8');
  return jobs;
}

/** One extraction per distinct byte sequence. Always resolve filename hints per record. */
export async function batch(
  inputs: readonly Input[],
  options: BatchOptions = {},
): Promise<BatchRecord[]> {
  const jobs = checkJobs(options.jobs ?? 2),
    policy = options.engine ?? engine;
  const seen = new Map<string, Promise<Extraction>>();
  const ids: string[] = [];
  const result: BatchRecord[] = [];
  let next = 0;
  async function lane(n: number) {
    while (next < inputs.length) {
      options.signal?.throwIfAborted();
      const index = next++,
        item = inputs[index];
      let data: Extraction;
      try {
        if ((item.size ?? 0) > MAX_BYTES) data = { fields: [], error: 'too_large' };
        else {
          const bytes = await item.read();
          if (bytes.byteLength > MAX_BYTES) data = { fields: [], error: 'too_large' };
          else {
            const digest = await globalThis.crypto.subtle.digest(
              'SHA-256',
              bytes as Uint8Array<ArrayBuffer>,
            );
            options.signal?.throwIfAborted();
            const id = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
              '',
            );
            ids[index] = id;
            let stored = seen.get(id);
            if (!stored) {
              const process = options.process;
              stored = process
                ? process(bytes, n).catch(() => ({ fields: [], error: 'worker_error' }))
                : Promise.resolve(extractInThread(bytes));
              seen.set(id, stored);
            }
            data = await stored;
          }
        }
      } catch {
        data = { fields: [], error: 'unreadable' };
      }
      options.signal?.throwIfAborted();
      const reference = ids[index] ? options.references?.get(ids[index]) : undefined;
      result[index] = { ...policy.decide(data, item.name, reference), duplicateOf: null };
    }
  }
  await Promise.all(Array.from({ length: Math.min(inputs.length, jobs) }, (_, i) => lane(i)));
  const first = new Map<string, number>();
  for (const [i, row] of result.entries()) {
    const id = ids[i];
    if (id && first.has(id)) row.duplicateOf = first.get(id)!;
    else if (id) first.set(id, i);
  }
  return result;
}
