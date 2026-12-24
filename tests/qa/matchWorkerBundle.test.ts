import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { expect, it, onTestFinished } from 'vitest';

// Build just the page's worker client with the real Vite config. A standalone
// worker asset would silently bundle a second copy of the simulation.
it('shares the match simulation between the page and its web worker', async () => {
  // Workbox generates its service worker even for a write:false build.
  const outDir = mkdtempSync(join(tmpdir(), 'hoops-match-worker-'));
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
  const sims = chunks.filter((chunk) => chunk.moduleIds.some((id) => id.endsWith('/match/club/match.ts')));
  expect(sims).toHaveLength(1);
  expect(worker?.imports).toContain(sims[0].fileName);
  expect(page?.imports).toContain(sims[0].fileName);
  expect(page?.code).toContain(worker!.fileName.split('/').pop());
}, 120_000);
