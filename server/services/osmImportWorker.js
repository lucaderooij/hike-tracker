// Ronde 2 Taak 1c: verwerkt een .osm.pbf in een worker thread, zodat de server (en een lopende hike) niet hapert.
import { parentPort, workerData } from 'node:worker_threads';
import { importPbf } from './osmLocal.js';

let last = 0;
const meta = importPbf(workerData.pbf, { ...workerData, onProgress: (p) => {
  const t = Date.now();
  if (t - last >= 250 || p.procent === 100) { last = t; parentPort.postMessage({ type: 'progress', ...p }); }
} });
parentPort.postMessage({ type: 'done', meta });
