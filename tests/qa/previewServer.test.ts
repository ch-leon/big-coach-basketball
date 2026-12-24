import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOST, requireFreePort, startPreview } from '../../scripts/lib/previewServer.mjs';

/** Another session's server: on a free port, or on `port`. */
const listen = (handler: RequestListener, host: string, port = 0) => new Promise<Server>((res, rej) => {
  const s = createServer(handler).once('error', rej);
  s.listen(port, host, () => res(s));
});
const portOf = (s: Server) => (s.address() as AddressInfo).port;
const close = (s: Server) => new Promise((res) => { s.close(res); s.closeAllConnections(); });

describe('the browser checks’ preview server (#1773)', () => {
  let dist: string;
  let other: Server | undefined;
  let started: ReturnType<typeof startPreview> | undefined;
  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), 'nrl-preview-'));
    writeFileSync(join(dist, 'index.html'), 'this build');
  });
  afterEach(async () => {
    if (started?.server.pid) try { process.kill(-started.server.pid); } catch { /* gone */ }
    if (other) await close(other);
    started = other = undefined;
    rmSync(dist, { recursive: true, force: true });
  });

  const freePort = async () => {
    const s = await listen(() => {}, HOST);
    const port = portOf(s);
    await close(s);
    return port;
  };
  const refusal = (port: number) => new RegExp(`port ${port}.*E2E_PORT`);

  it('serves this build when the port is free', async () => {
    const port = await freePort();
    await requireFreePort(port);
    started = startPreview({ dist, port });
    await started.ready;
    expect(await (await fetch(`http://${HOST}:${port}/`)).text()).toBe('this build');
  }, 120_000);

  // `localhost` is ::1 on a Mac. A server that never answers holds the port too.
  it.each(['localhost', HOST])('refuses to build with another server on the port (%s)', async (host) => {
    other = await listen(() => {}, host);
    await expect(requireFreePort(portOf(other))).rejects.toThrow(refusal(portOf(other)));
  });

  // One that takes the port during the build. It answers at once, and with the same page: a second
  // run in this checkout serves the same folder, so nothing it says tells the two apart.
  it('refuses another server that took the port since', async () => {
    other = await listen((_req, res) => res.end('this build'), HOST);
    started = startPreview({ dist, port: portOf(other) });
    await expect(started.ready).rejects.toThrow(refusal(portOf(other)));
  }, 120_000);

  it('serves this build beside a server that took the port on localhost since', async (ctx) => {
    other = await listen((_req, res) => res.end('another build'), 'localhost');
    // Where localhost is 127.0.0.1 this is the case above.
    if ((other.address() as AddressInfo).address === HOST) return ctx.skip();
    started = startPreview({ dist, port: portOf(other) });
    await started.ready;
    expect(await (await fetch(`http://${HOST}:${portOf(other)}/`)).text()).toBe('this build');
  }, 120_000);
});
