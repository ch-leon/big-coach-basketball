import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { expect, it, onTestFinished } from 'vitest';

// Build just the page's worker client with the real Vite config. A standalone
// worker asset would silently bundle a second copy of the simulation.
it('shares the match simulation between the page and its web worker', async () => {
  // Workbox generates its service worker even for a write:false build.
  const outDir = mkdtempSync(join(tmpdir(), 'nrl-match-worker-'));
  onTestFinished(() => rmSync(outDir, { recursive: true, force: true }));
  const result = await build({
    logLevel: 'silent',
    build: {
      outDir, write: false, minify: false,
      rollupOptions: { input: 'src/systems/matchJobs.ts', preserveEntrySignatures: 'strict' },
    },
  });
  if (!('output' in result)) throw new Error('Expected a single web build');
  const chunks = result.output.filter((part) => part.type === 'chunk');
  const entry = (file: string) => chunks.find((chunk) => chunk.facadeModuleId?.endsWith('/' + file));
  const page = entry('matchJobs.ts');
  const worker = entry('matchWorker.ts');
  expect(worker).toBeDefined();
  const sims = chunks.filter((chunk) => chunk.moduleIds.some((id) => id.endsWith('/match/league/match.ts')));
  expect(sims).toHaveLength(1);
  expect(worker?.imports).toContain(sims[0].fileName);
  expect(page?.imports).toContain(sims[0].fileName);
  expect(page?.code).toContain(worker!.fileName.split('/').pop());
}, 30_000);

// The animation primer used to inline a second copy of the entire chibi painter.
// Follow static imports so an extra chunk boundary doesn't break the assertion.
it('shares fixture and stride painters with their worker clients', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'nrl-art-workers-'));
  onTestFinished(() => rmSync(outDir, { recursive: true, force: true }));
  const result = await build({
    logLevel: 'silent',
    build: {
      outDir, write: false, minify: false,
      rollupOptions: {
        input: ['src/scenes/matchArtAhead.ts', 'src/labs/art/trial/tiles.ts'],
        preserveEntrySignatures: 'strict',
      },
    },
  });
  if (!('output' in result)) throw new Error('Expected a single web build');
  const chunks = result.output.filter(part => part.type === 'chunk');
  const modules = (entry: string) => {
    const root = chunks.find(chunk => chunk.facadeModuleId?.endsWith('/' + entry));
    if (!root) throw new Error('No module entry for ' + entry);
    const files = new Set([root.fileName]);
    const ids = new Set<string>();
    for (const file of files) {
      const chunk = chunks.find(part => part.fileName === file);
      for (const id of chunk?.moduleIds ?? []) ids.add(id);
      for (const name of chunk?.imports ?? []) files.add(name);
    }
    return ids;
  };
  for (const [client, worker, painter] of [
    ['matchArtAhead.ts', 'artWorker.ts', '/art/match/fixtureArt.ts'],
    ['tiles.ts', 'strideWorker.ts', '/labs/art/trial/frame.ts'],
  ]) {
    const page = modules(client);
    const thread = modules(worker);
    expect([...thread].some(id => id.endsWith(painter) && page.has(id))).toBe(true);
    expect([...thread].some(id => id.includes('/node_modules/phaser/'))).toBe(false);
  }
}, 30_000);
