import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const UK_PACK_URL = 'https://example.test/nrl-sim/assets/uk-abcdef12.js';
const imported = vi.fn();
vi.mock('../../src/content/uk', async (original) => {
  imported();
  return { ...await original<typeof import('../../src/content/uk')>(), UK_PACK_URL };
});

function workers(controller: object | null = null) {
  const postMessage = vi.fn();
  const registration = { active: { postMessage } };
  let activate!: () => void;
  const ready = new Promise(resolve => { activate = () => resolve(registration); });
  vi.stubGlobal('navigator', { serviceWorker: { controller, ready } });
  return { activate, postMessage };
}

describe('offline UK pack handoff (#1690)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv('PROD', true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('leaves the UK pack unloaded on AU', async () => {
    const { activate, postMessage } = workers();
    const { preparePack } = await import('../../src/content');
    await preparePack('au');
    activate();
    expect(imported).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('hands the imported version to the first activating worker without delaying Continue', async () => {
    const { activate, postMessage } = workers();
    const { preparePack } = await import('../../src/content');
    await Promise.all([preparePack('uk'), preparePack('uk')]);
    expect(postMessage).not.toHaveBeenCalled();
    activate();
    await Promise.resolve();
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: 'CACHE_URLS', payload: { urlsToCache: [UK_PACK_URL] },
    });
  });

  it('lets the runtime fetch route handle a page that is already controlled', async () => {
    const { activate, postMessage } = workers({});
    activate();
    const { preparePack } = await import('../../src/content');
    await preparePack('uk');
    expect(postMessage).not.toHaveBeenCalled();
  });
});
