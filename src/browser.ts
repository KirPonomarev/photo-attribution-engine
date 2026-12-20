import { batch, checkJobs, type BatchOptions } from './batch.js';
import { type Extraction } from './model.js';
export * from './index.js';

export type BrowserOptions = Omit<BatchOptions, 'process'> & { workerUrl?: string | URL | false };

/** No DOM manipulation or automatic listeners. The caller explicitly supplies the user's selection. */
export async function analyzeFiles(files: Iterable<File>, options: BrowserOptions = {}) {
  const inputs = Array.from(files, (file) => ({
    name: file.name,
    size: file.size,
    read: async () => new Uint8Array(await file.arrayBuffer()),
  }));
  const count = Math.min(checkJobs(options.jobs ?? 2), inputs.length);
  if (options.workerUrl === false || typeof Worker === 'undefined') return batch(inputs, options);
  const workerUrl = options.workerUrl ?? new URL('./worker.mjs', import.meta.url);
  const pool: Worker[] = [];
  const failed = new Set<number>();
  try {
    for (let i = 0; i < count; i++) pool.push(new Worker(workerUrl, { type: 'module' }));
    return await batch(inputs, {
      ...options,
      process: (bytes, i) =>
        new Promise<Extraction>((resolve, reject) => {
          const w = pool[i];
          if (failed.has(i)) return reject(Error('Worker unavailable'));
          const fail = () => {
            clearTimeout(timer);
            options.signal?.removeEventListener('abort', fail);
            failed.add(i);
            w.terminate();
            reject(Error('Worker unavailable'));
          };
          const timer = setTimeout(fail, 15000);
          options.signal?.addEventListener('abort', fail, { once: true });
          w.onmessage = (event) => {
            clearTimeout(timer);
            options.signal?.removeEventListener('abort', fail);
            resolve(event.data);
          };
          w.onerror = fail;
          w.onmessageerror = fail;
          w.postMessage(bytes, [bytes.buffer as ArrayBuffer]);
        }),
    });
  } finally {
    for (const worker of pool) worker.terminate();
  }
}
