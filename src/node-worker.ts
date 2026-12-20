import { parentPort } from 'node:worker_threads';
import { extract } from './extract.js';
parentPort!.on('message', (bytes: Uint8Array) => parentPort!.postMessage(extract(bytes)));
