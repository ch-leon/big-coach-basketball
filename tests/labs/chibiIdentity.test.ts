import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appearanceFor, castLooks } from '../../src/art/prototype/player';
import { teamSheetFromSquad } from '../../src/match/league/sheets';
import { isSelectable } from '../../src/systems/lineup';
import { migrateState } from '../../src/core/save';
import { profileAppearanceKey } from '../../src/data/playerAppearance';
import { chibiLook, referenceLook, type Subject } from '../../src/labs/art/chibi/identity';

const profile = profileAppearanceKey('v1-local-043');

function weekSix() {
  const file = new URL('../fixtures/saves/league-career/v32-au-week-6.json', import.meta.url);
  const migrated = migrateState(JSON.parse(readFileSync(file, 'utf8')));
  if (!migrated.ok) throw new Error('Week 6 legacy career should migrate');
  return migrated.state;
}

describe('chibi identity adapter', () => {
  it('keeps a fixed profile look across career IDs and uses a generated rival name', () => {
    const first: Subject = { id: 'career-a:player-1', name: 'Dane Binnington', appearanceKey: profile, position: 'fullback' };
    const second: Subject = { id: 'career-b:player-9', name: 'Dane Binnington', appearanceKey: profile, position: 'fullback' };

    expect(first.id).not.toBe(second.id);
    expect(chibiLook(first)).toEqual(chibiLook(second));
    expect(chibiLook(first)).toEqual(appearanceFor(profile, 'fullback'));
    expect(chibiLook(first)).toMatchObject({ headwear: { kind: 'cap', color: 0x953f52 }, facialHair: 'stubble' });

    const rival: Subject = { name: 'Rival Prop', position: 'prop' };
    expect(chibiLook(rival)).toEqual(appearanceFor(rival.name, rival.position));
  });

  it('keeps the legacy player appearance through migration and a serialized reload', () => {
    const state = weekSix();
    const findThornwell = (s: typeof state) => s.squad.find(p => p.name === 'Lachie Thornwell')!;
    const beforeReload = findThornwell(state);
    const reloaded = migrateState(JSON.parse(JSON.stringify(state)));
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) throw new Error('Migrated career should reload');
    const afterReload = findThornwell(reloaded.state);
    expect(beforeReload.id).toBe('p_1j3e39a_407240');
    expect(chibiLook(beforeReload)).toEqual(chibiLook(afterReload));
    expect(chibiLook(afterReload)).toEqual(appearanceFor(afterReload.id, afterReload.position));
    expect(chibiLook(afterReload)).toMatchObject({ head: 'braids', jaw: 'narrow', facialHair: 'moustache' });
  });

  it('uses the original build when a real team sheet moves the fullback to prop or the bench', () => {
    const others = weekSix().squad.filter(p => isSelectable(p)).slice(0, 9);
    const player = {
      ...others[0], id: 'career-binnington', name: 'Dane Binnington', appearanceKey: profile, position: 'fullback' as const,
    };
    const playAt = (slot: number) => {
      const order = [...others];
      order.splice(slot, 0, player);
      return teamSheetFromSquad([player, ...others], 'harbour', 'Harbour', ['#263f73', '#e43146'], {
        starters: order.slice(0, 9), bench: order.slice(9), rotation: 'standard',
      });
    };
    const home = playAt(0);
    const outOfPosition = playAt(7);
    const substituted = playAt(9);
    expect(home.roster?.[0]).toMatchObject({ id: player.id, position: 'fullback' });
    expect(outOfPosition.roster?.[7]).toMatchObject({ id: player.id, position: 'prop' });
    expect(substituted.bench?.[0]).toMatchObject({ id: player.id, position: 'fullback' });
    const identity = appearanceFor(profile, 'fullback');
    expect(identity.build).toBe('lean');
    expect(chibiLook(player, castLooks([home]))).toEqual({ ...identity, number: 1 });
    expect(chibiLook(player, castLooks([outOfPosition]))).toEqual({ ...identity, number: 8 });
    expect(chibiLook(player, castLooks([substituted]))).toEqual({ ...identity, number: 10 });
  });

  it('keeps the demo tape attached to demo-792 and independent of another player’s mullet', () => {
    const demo = referenceLook('demo-792', 'halfback');
    const mullet = chibiLook({
      name: 'Ollie Whakarua', position: 'fullback', appearanceKey: profileAppearanceKey('v1-local-022'),
    });
    expect(demo.head).toBe('mullet');
    expect(mullet.head).toBe('mullet');
    expect(demo).toMatchObject({ reference: true, noseTape: true, cheekTape: true, legTape: true });
    expect([mullet.reference, mullet.noseTape, mullet.cheekTape, mullet.legTape]).toEqual([undefined, undefined, undefined, undefined]);
  });
});
