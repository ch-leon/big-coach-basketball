import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TRAINING_KIT } from '../../src/art/portrait';
import { appearanceFor } from '../../src/art/prototype/player';
import { OPENING_CATALOGUE } from '../../src/content/career/playerCatalogue';
import { profileAppearanceKey } from '../../src/data/playerAppearance';
import { bust } from '../../src/labs/art/chibi/bust';
import { STUDY_STRIPS } from '../../src/labs/art/chibi/strips';

const harbour = STUDY_STRIPS[0]!.kit;

describe('card portrait comparison', () => {
  it('keeps every fixed profile distinct in one Harbour strip, including the four matching pairs', () => {
    const portraits = new Map<string, string>();
    for (const p of OPENING_CATALOGUE) {
      const key = profileAppearanceKey(p.id);
      const image = bust(appearanceFor(key, p.position), harbour, key);
      const digest = createHash('sha256').update(image.data).digest('hex');
      const twin = portraits.get(digest);
      expect(twin, p.name + ' matches ' + twin).toBeUndefined();
      portraits.set(digest, p.name);
    }
    expect(portraits.size).toBe(OPENING_CATALOGUE.length);
  });

  it('keeps the legacy face on a neutral top without painting the club colours', () => {
    const key = 'legacy-free-agent';
    const look = appearanceFor(key, 'hooker');
    const free = bust(look, TRAINING_KIT, key);
    const signed = bust(look, harbour, key);
    expect([free.w, free.h]).toEqual([80, 80]);
    const collar = 54 * 80 * 4;
    expect(free.data.subarray(0, collar)).toEqual(signed.data.subarray(0, collar));
    expect(free.data.subarray(collar)).not.toEqual(signed.data.subarray(collar));
    expect(bust(look, TRAINING_KIT, key).data).toEqual(free.data);
  });
});
