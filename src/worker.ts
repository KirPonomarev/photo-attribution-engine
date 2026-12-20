import { extract } from './extract.js';
globalThis.onmessage = (event: MessageEvent<Uint8Array>) => globalThis.postMessage(extract(event.data));
