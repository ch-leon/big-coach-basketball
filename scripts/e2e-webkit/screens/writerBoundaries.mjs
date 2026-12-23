// Run the production store in two real, same-origin windows. A popup lets
// the owner call the peer at an exact point inside a synchronous storage write.
import assert from 'node:assert/strict';
import { build } from 'esbuild';

export async function checkWriterBoundaries(page, report) {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      export * from './src/core/storage/writerSession';
      export * from './src/core/storageKeys';
      export { __setStorage, deleteSlotForPlayer, flushSaveMeta, installImportedSave } from './src/core/save';
      export { checksumOf } from './src/core/storage/meta';
      export { leagueSlotState } from './tests/helpers/leagueSlot';
    ` },
    bundle: true, write: false, format: 'iife', globalName: 'writer', define: { 'import.meta.env': '{}', 'import.meta.url': 'location.href' },
    // No match is simulated here. Resolve Vite's worker URL as an inert asset
    // for esbuild, keeping the actual save and recovery functions in the test.
    plugins: [{ name: 'worker-url', setup(builder) {
      builder.onLoad({ filter: /matchWorker\.ts$/ }, ({ suffix }) =>
        suffix === '?worker&url' ? { contents: 'export default "about:blank"' } : undefined);
    } }],
  });
  const url = 'https://career.test/';
  await page.context().route(url, route => route.fulfill({ contentType: 'text/html', body: '<title>Storage test</title>' }));
  await page.goto(url);
  const popup = page.waitForEvent('popup');
  await page.evaluate(() => { window.peer = window.open('/', 'peer'); });
  const other = await popup;
  await other.waitForLoadState();
  for (const tab of [page, other]) {
    await tab.addScriptTag({ content: outputFiles[0].text });
    await tab.evaluate(async () => {
      const inputs = {};
      for (const club of ['base', 'next', 'peer']) {
        const state = await writer.leagueSlotState(club);
        const match = { season: 1, week: 1, round: 1, homeId: club, awayId: 'rival', seed: 7, calls: [], tick: 47 };
        inputs[club] = JSON.stringify({ ...state, nrlLiveMatch: match });
      }
      window.commit = club => writer.installImportedSave(inputs[club], 2).ok;
    });
  }
  report.evidence = 'production-storage';
  for (const operation of ['save', 'rollback', 'delete']) {
    const result = await page.evaluate(async operation => {
      const slot = 2;
      const key = writer.slotKey(slot);
      const recovery = writer.recoveryKey(slot);
      const read = () => {
        const raw = localStorage.getItem(key);
        const meta = JSON.parse(localStorage.getItem(writer.saveMetaKey(slot)));
        return {
          club: JSON.parse(raw)?.clubName ?? null, match: JSON.parse(localStorage.getItem(writer.liveMatchKey(slot)))?.homeId ?? null,
          metadata: raw ? meta?.checksum === writer.checksumOf(raw) : meta === null,
          recovery: localStorage.getItem(recovery),
        };
      };
      if (await writer.acquireSlotWriterSession(slot, null) !== 'acquired') throw Error('Owner failed to open');
      writer.__setStorage(null);
      if (!window.commit('base')) throw Error('Setup import failed');
      writer.flushSaveMeta(); // Finish seeding before switching to the instrumented store.
      localStorage.setItem(recovery, '["older"]');
      const original = localStorage.getItem(key);
      let attempt;
      const compete = () => {
        if (attempt) throw Error('Unexpected second injection');
        attempt = window.peer.writer.withSlotWriter(slot, null, () => window.peer.commit('peer'));
      };
      writer.__setStorage({
        getItem: k => localStorage.getItem(k),
        setItem(k, value) {
          if (k === key) {
            if (operation === 'save' && value !== original) compete();
            // Force verified readback to fail, then compete exactly as the original is restored.
            if (operation === 'rollback' && value !== original) value = '{truncated';
            if (operation === 'rollback' && value === original) compete();
          }
          localStorage.setItem(k, value);
        },
        removeItem(k) {
          if (k === key && operation === 'delete') compete();
          localStorage.removeItem(k);
        },
      });
      if (operation === 'delete') {
        await writer.deleteSlotForPlayer(slot);
      } else if (window.commit('next') !== (operation === 'save')) {
        throw Error('Unexpected verified import result');
      }
      const blocked = (await attempt)?.status;
      const before = read();
      writer.releaseSlotWriterSession();
      // Observe release without taking a second lock. In Chromium the peer
      // can race that extra lock's release even after its request resolves.
      // The real retry below still has to succeed on its first attempt.
      const name = writer.slotWriterLockName(slot, null);
      const deadline = performance.now() + 2000;
      while ((await navigator.locks.query()).held.some(lock => lock.name === name)) {
        if (performance.now() > deadline) throw Error('Owner did not release the save slot');
        await new Promise(resolve => setTimeout(resolve, 16));
      }
      const retry = await window.peer.writer.withSlotWriter(slot, null, () => window.peer.commit('peer'));
      return { blocked, before, retried: retry.status, committed: retry.value, after: read() };
    }, operation);
    const pair = club => ({ club, match: club, metadata: true, recovery: '["older"]' });
    assert.equal(result.blocked, 'busy', operation);
    assert.deepEqual(result.before, pair({ save: 'next', rollback: 'base', delete: null }[operation]), operation);
    assert.equal(result.retried, 'acquired', operation);
    assert.equal(result.committed, true, operation);
    assert.deepEqual(result.after, pair('peer'), operation);
  }
  await other.close();
}
