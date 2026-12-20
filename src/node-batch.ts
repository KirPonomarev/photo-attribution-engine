import { Worker } from 'node:worker_threads';
import { join, basename } from 'node:path';
import { open, stat, readdir } from 'node:fs/promises';
import { batch, checkJobs, type Input } from './batch.js';
import { MAX_BYTES, type Extraction } from './model.js';
import { type Engine } from './engine.js';

const supported = /\.(jpe?g|png|tiff?|webp)$/iu;
async function inputFor(file: string): Promise<Input> {
  const name = basename(file);
  const meta = await stat(file).catch(() => null);
  return {
    name,
    size: meta?.size,
    async read() {
      if (!meta?.isFile()) throw Error('Ожидался файл');
      const fd = await open(file, 'r');
      try {
        const bytes = new Uint8Array(meta.size);
        let pos = 0;
        while (pos < bytes.length) {
          const { bytesRead } = await fd.read(bytes, pos, bytes.length - pos, pos);
          if (!bytesRead) throw Error('Файл изменился во время чтения');
          pos += bytesRead;
        }
        if ((await fd.stat()).size !== bytes.length || bytes.length > MAX_BYTES)
          throw Error('Размер файла изменился');
        return bytes;
      } finally {
        await fd.close();
      }
    },
  };
}
export async function inputsFor(paths: string[]) {
  const inputs: Input[] = [];
  for (const path of paths) {
    const meta = await stat(path).catch(() => null);
    if (!meta?.isDirectory()) inputs.push(await inputFor(path));
    else {
      const entries = await readdir(path, { withFileTypes: true });
      const names = entries
        .filter((item) => item.isFile() && supported.test(item.name) && !item.name.startsWith('.'))
        .map((e) => e.name)
        .sort();
      for (const file of names) inputs.push(await inputFor(join(path, file)));
    }
  }
  return inputs;
}

export async function runBatch(inputs: Input[], policy: Engine, jobs: number) {
  const count = Math.min(checkJobs(jobs), inputs.length);
  if (count <= 1) return batch(inputs, { engine: policy, jobs: 1 });
  const pool = new Map<number, Worker>();
  function process(bytes: Uint8Array, lane: number): Promise<Extraction> {
    return new Promise((resolve, reject) => {
      let worker = pool.get(lane);
      if (!worker) {
        worker = new Worker(join(__dirname, 'node-worker.cjs'));
        pool.set(lane, worker);
      }
      const w = worker;
      const timer = setTimeout(() => failed(Error('Время обработки истекло')), 15000);
      function clear() {
        clearTimeout(timer);
        w.off('message', done);
        w.off('error', failed);
        w.off('exit', failed);
      }
      function done(result: Extraction) {
        clear();
        resolve(result);
      }
      function failed(reason: unknown) {
        clear();
        pool.delete(lane);
        void w.terminate();
        reject(reason);
      }
      w.once('message', done);
      w.once('error', failed);
      w.once('exit', failed);
      w.postMessage(bytes, [bytes.buffer as ArrayBuffer]);
    });
  }
  try {
    return await batch(inputs, { engine: policy, jobs: count, process });
  } finally {
    await Promise.all([...pool.values()].map((w) => w.terminate()));
  }
}
