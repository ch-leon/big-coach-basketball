import { spawn } from 'node:child_process';
import { connect } from 'node:net';

/** One address for the preview and the browser: `localhost` could be another server's on ::1. */
export const HOST = '127.0.0.1';

const taken = (port, how) => new Error(`${how}; is port ${port} taken? Set E2E_PORT.`);

/**
 * Throw if anything listens on `port` (#1773). Call it before building: another run in this
 * checkout serves the same output folder, and a build would replace it under that run.
 */
export async function requireFreePort(port) {
  // ::1 too: `vite preview` listens there by default on a Mac, so that is where another run is.
  for (const host of [HOST, '::1']) {
    const answered = await new Promise((res) => {
      const s = connect({ port, host });
      s.once('connect', () => { s.destroy(); res(true); });
      s.once('error', () => res(false));
    });
    if (answered) throw taken(port, `another server is on ${host}`);
  }
}

/**
 * Serve the build in `dist` with `vite preview`. `ready` resolves once this preview says it has
 * `port`, and rejects if it exits. Don't ask the port instead: another session's server can
 * answer before --strictPort makes ours exit. Stop `server` by its process group (it is detached).
 */
export function startPreview({ dist, port }) {
  const server = spawn('npx', ['vite', 'preview', '--outDir', dist, '--host', HOST, '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
  const ready = new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('preview server did not start')), 30_000);
    let out = '';
    server.stdout.on('data', (chunk) => {
      out += chunk;
      // "Local: http://127.0.0.1:4198/", printed once it listens; colour codes can sit between.
      if (new RegExp(`Local.*${port}`).test(out)) { clearTimeout(timer); res(); }
    });
    server.once('error', (err) => { clearTimeout(timer); rej(err); });
    server.once('exit', (code) => { clearTimeout(timer); rej(taken(port, `vite preview exited (${code})`)); });
  });
  return { server, ready };
}
