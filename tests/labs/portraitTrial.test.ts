import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PixelBuffer } from '../../src/art/pixel';
import {
  clearPortraitCache, mouthForPlayer, portraitCacheSize, portraitDataUrl, setPortraitRenderer, TRAINING_KIT,
} from '../../src/art/portrait';
import { appearanceFor } from '../../src/art/prototype/player';
import { OPENING_CATALOGUE } from '../../src/content/career/playerCatalogue';
import { profileAppearanceKey } from '../../src/data/playerAppearance';
import { framedBust } from '../../src/labs/art/chibi/portrait';
import { STUDY_STRIPS } from '../../src/labs/art/chibi/strips';
import { loadPortraitArt } from '../../src/labs/playerArt';

const kit = STUDY_STRIPS[0]!.kit;
const trial = '?portraitTrial=chibi';
const digest = (image: PixelBuffer) => createHash('sha256').update(image.data).digest('hex');

describe('squad portrait preview', () => {
  beforeEach(() => {
    clearPortraitCache();
    vi.stubEnv('VITE_RELEASE', '0');
    vi.stubEnv('VITE_DEV_SETTINGS', '1');
  });
  afterEach(() => {
    setPortraitRenderer();
    vi.unstubAllEnvs();
  });

  it('loads by default and allows the old portraits only for developer comparisons', async () => {
    const original = '?portraitTrial=game';
    expect(loadPortraitArt(original)).toBeUndefined();
    for (const query of ['', '?artTrial=88', '?portraitTrial', '?portraitTrial=other']) {
      await expect(loadPortraitArt(query)).resolves.toBeUndefined();
    }
    vi.stubEnv('VITE_DEV_SETTINGS', 'off');
    await expect(loadPortraitArt(original)).resolves.toBeUndefined();
    vi.stubEnv('VITE_DEV_SETTINGS', '1');
    for (const release of ['1', 'true', 'YES']) {
      vi.stubEnv('VITE_RELEASE', release);
      await expect(loadPortraitArt(original + '&labs=1')).resolves.toBeUndefined();
    }
  });

  it('replaces cached images, preserving the image ratio and unkeyed identity', async () => {
    const player = { id: 'legacy-free-agent', position: 'hooker' } as const;
    const original = portraitDataUrl(player, TRAINING_KIT, digest);
    await loadPortraitArt('');
    expect(portraitCacheSize()).toBe(0);
    const image = framedBust(appearanceFor(player.id, player.position), TRAINING_KIT, mouthForPlayer(player.id));
    expect(image.w * 52).toBe(image.h * 48);
    expect(portraitDataUrl(player, TRAINING_KIT, digest)).toBe(digest(image));
    expect(digest(image)).not.toBe(original);
    setPortraitRenderer();
    expect(portraitDataUrl(player, TRAINING_KIT, digest)).toBe(original);
  });

  it('uses the profile and natural build, and repaints for a changed kit shade', async () => {
    await loadPortraitArt(trial);
    const encode = vi.fn(digest);
    const player = { id: 'one', appearanceKey: profileAppearanceKey('v1-local-123'), position: 'winger' } as const;
    const first = portraitDataUrl(player, kit, encode);
    expect(portraitDataUrl({ ...player, id: 'two' }, { ...kit }, encode)).toBe(first);
    expect(encode).toHaveBeenCalledTimes(1);
    expect(portraitDataUrl({ ...player, position: 'prop' }, kit, encode)).not.toBe(first);
    expect(portraitDataUrl(player, { ...kit, jerseyShade: 0xff00ff }, encode)).not.toBe(first);
    expect(encode).toHaveBeenCalledTimes(3);
  });

  it('keeps every framed profile distinct in one strip and evicts the oldest entry', async () => {
    await loadPortraitArt(trial);
    const encode = vi.fn(digest);
    const players = OPENING_CATALOGUE.map(({ id, position }) => ({ id, position, appearanceKey: profileAppearanceKey(id) }));
    const images = players.map(p => portraitDataUrl(p, kit, encode));
    expect(new Set(images).size).toBe(players.length);
    expect(portraitCacheSize()).toBe(512);
    expect(portraitDataUrl(players[0]!, kit, encode)).toBe(images[0]);
    expect(encode).toHaveBeenCalledTimes(players.length + 1);
  });
});
