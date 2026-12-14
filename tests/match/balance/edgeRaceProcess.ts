import { fork } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { assertEdgeRacePart, type EdgeRacePart } from './edgeRace';

const viteNode = createRequire(import.meta.url).resolve('vite-node/vite-node.mjs');
const entry = fileURLToPath(new URL('./edgeRaceWorker.ts', import.meta.url));

/** Each process reports one range to its caller over Node's IPC channel. */
export async function measureEdgeRacePartInProcess(seedStart: number, seeds: number, signal: AbortSignal): Promise<EdgeRacePart> {
  const label = `edge race seeds ${seedStart}–${seedStart + seeds - 1}`;
  const results = await new Promise<unknown[]>((resolve, reject) => {
    const worker = fork(viteNode, ['--mode', 'test', entry, '--', String(seedStart), String(seeds)], {
      execArgv: [],
      signal,
      // Vite handles SIGTERM on the event loop, which is busy measuring the range.
      // These one-shot children own no files or shared state to flush on abort.
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    const messages: unknown[] = [];
    worker.on('message', (message) => messages.push(message));
    worker.once('error', reject);
    worker.once('close', (code, exitSignal) => {
      if (code !== 0) {
        reject(new Error(`${label} worker exited with ${exitSignal ?? code}`));
      } else {
        resolve(messages);
      }
    });
  });
  if (results.length !== 1) {
    throw new Error(`${label} worker returned ${results.length} results, expected one`);
  }
  const [part] = results;
  assertEdgeRacePart(part, seedStart, seeds);
  return part;
}
