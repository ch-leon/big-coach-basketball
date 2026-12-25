import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { activePack } from '../../src/content';
import { __setStorage, deleteSlot, exportOriginalSave, getSlotMeta, importSave, installImportedSave, loadSlot, setActiveSlot, writeSlot } from '../../src/core/save';
import { createNewGame, getState, setState, SAVE_VERSION } from '../../src/core/state';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';
import { opensAtHome, prepareLeagueCareer, startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { leagueCareerStateProblem } from '../../src/systems/leagueEntryValidation';

function storage() {
  const bytes = new Map<string, string>();
  const store = { getItem: (k: string) => bytes.get(k) ?? null,
    setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
  __setStorage(store);
  vi.stubGlobal('localStorage', store);
  setActiveSlot(1);
  return { bytes, store };
}
const options = { clubName: 'Expansion', seed: 574, coachName: 'Coach', groundName: 'The Park',
  home: { town: 'Leeds', country: 'GB' }, colors: ['#123456', '#abcdef'] as [string,string] };

afterEach(() => { __setStorage(null); vi.unstubAllGlobals(); });

it('defaults to the Australian world even with an old geographic option', async () => {
  const candidate = await prepareLeagueCareer(options);
  expect(candidate.pack).toBe('au');
  expect(candidate.league.clubs.every(club => club.home === undefined)).toBe(true);
  expect(candidate.competitions?.world?.profile?.id).toBe('au-career-3x8');
  expect(candidate).not.toHaveProperty('home');
});

it.each(['AU', 'GB'])('prepares and installs the complete regional opening gate for %s', async country => {
  const { bytes } = storage();
  const classic = createNewGame('Existing', 31);
  const request = { ...options, pack: country === 'GB' ? 'uk' as const : 'au' as const };
  const candidate = await prepareLeagueCareer(request);
  expect(getState()).toBe(classic);
  expect(activePack().id).toBe('au');
  expect(bytes.size).toBe(0);
  expect(leagueCareerStateProblem(candidate)).toBeNull();
  expect(candidate.competitions!.instances).toHaveLength(27);
  expect(candidate.league.clubs).toHaveLength(24);
  expect(candidate.freeAgents).toHaveLength(18);
  expect(candidate.playerPopulation.shortlistIds).toEqual(candidate.freeAgents.slice(0, 12).map(p => p.id));
  const people = [...candidate.squad,...candidate.league.clubs.flatMap(c => c.squad ?? []),...candidate.freeAgents];
  // 12-player rivals, 10-player Big Three (#840), the player's 10, 12 free agents and 6 unsigned imports.
  expect(new Set(people.map(p => p.id)).size).toBe(298);
  expect(candidate.league.clubs.find(c => c.id === candidate.clubId)?.colors).toEqual(options.colors);
  expect(candidate).toMatchObject({ coachName:'Coach',groundName:'The Park' });
  expect(await startLeagueCareer(request)).toEqual({ok:true,state:candidate});
  expect(activePack().id).toBe('au');
  expect(loadSlot()).toMatchObject({status:'ok',repairs:[],state:candidate});
  expect(installImportedSave(JSON.stringify(candidate),2)).toMatchObject({ok:true,state:candidate,repairs:[]});
});

it('keeps the original slot, parked match and installed career on refused replacements', async () => {
  const { bytes, store } = storage();
  const classic = createNewGame('Original', 14);
  expect(writeSlot(1,classic)).toBe(true);
  const original = exportOriginalSave(1)!;
  bytes.set(liveMatchKey(1),'parked');
  expect((await startLeagueCareer(options)).ok).toBe(false);
  const running = startLeagueCareer(options,{slot:1,expectedOriginal:original});
  bytes.delete(slotKey(1));
  expect((await running).ok).toBe(false);
  for(const raw of ['unreadable',JSON.stringify({...classic,version:SAVE_VERSION+1})]){
    bytes.set(slotKey(1),raw);
    expect((await startLeagueCareer(options,{slot:1,expectedOriginal:raw})).ok).toBe(false);
    expect(bytes.get(slotKey(1))).toBe(raw);
  }
  bytes.set(slotKey(1),original);
  const write = store.setItem;
  store.setItem = (k,v) => { if(k===slotKey(1)) throw new Error('quota'); write(k,v); };
  expect((await startLeagueCareer(options,{slot:1,expectedOriginal:original})).ok).toBe(false);
  expect(getState()).toBe(classic);
  expect(activePack().id).toBe('au');
  expect(bytes.get(slotKey(1))).toBe(original);
  expect(bytes.get(liveMatchKey(1))).toBe('parked');
});

it('creates a new career in the empty slot after an intentional same-tab delete', async () => {
  const { bytes } = storage();
  const old = createNewGame('Old career', 15);
  expect(writeSlot(1, old, null)).toBe(true);
  deleteSlot(1);
  expect(bytes.has(slotKey(1))).toBe(false);

  const result = await startLeagueCareer(options, { slot: 1, expectedOriginal: null });
  expect(result.ok).toBe(true);
  expect(loadSlot()).toMatchObject({ status: 'ok', state: { clubName: 'Expansion' } });
});

it('refuses unsupported, future and invalid marked snapshots before normalization', async () => {
  const { bytes } = storage();
  const candidate = await prepareLeagueCareer(options);
  // v32/v33 League saves have supported migrations; v31 marked careers do not.
  for(const bad of [{...candidate,version:31},{...candidate,version:SAVE_VERSION+1},
    {...candidate,pack:'uk'}, {...candidate,competitions:{...candidate.competitions,leagueCareer:null}}]){
    const raw=JSON.stringify(bad);
    bytes.set(slotKey(1),raw);
    expect(importSave(raw).ok).toBe(false);
    expect(loadSlot().status).toBe(bad.version>SAVE_VERSION?'future':'corrupt');
    expect(exportOriginalSave(1)).toBe(raw);
  }
});

it('publishes a confirmed replacement once, saved, with the old match retired', async () => {
  const { bytes } = storage();
  const classic = createNewGame('Before', 24);
  expect(writeSlot(1,classic)).toBe(true);
  const revision = getSlotMeta(1)!.revision;
  const original = readFileSync(new URL('../fixtures/saves/league-career/active.json', import.meta.url), 'utf8');
  bytes.set(slotKey(1),original);
  bytes.set(liveMatchKey(1),'parked');
  const seen = vi.fn();
  const off = bus.on('state:changed', state => {
    seen({ saved: bytes.get(slotKey(1)) === JSON.stringify(state), pack: activePack().id, parked: bytes.has(liveMatchKey(1)) });
  });
  try {
    expect((await startLeagueCareer(options,{slot:1,expectedOriginal:original})).ok).toBe(true);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith({saved:true,pack:'au',parked:false});
    expect(getSlotMeta(1)!.revision).toBe(revision + 1);
  } finally { off(); }
});

it('rejects a change to the installed source while preparing an empty destination', async () => {
  const { bytes } = storage();
  createNewGame('Live club',45);
  const start = startLeagueCareer(options);
  setState({clubName:'Changed club'});
  expect((await start).ok).toBe(false);
  expect(getState().clubName).toBe('Changed club');
  expect(activePack().id).toBe('au');
  expect(bytes.has(slotKey(1))).toBe(false);
});

it('opens a new coach at home, and leaves a chosen seed alone (#101)', async () => {
  storage();
  let away = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const drawn = await prepareLeagueCareer({ ...options, seed });
    if (!opensAtHome(drawn)) away++;
    const started = await startLeagueCareer({ ...options, seed, homeOpener: true }, { slot: 1, expectedOriginal: localStorage.getItem(slotKey(1)) });
    if (!started.ok) throw new Error(started.message);
    expect(opensAtHome(started.state)).toBe(true);
    expect(leagueCareerStateProblem(started.state)).toBeNull();
    if (opensAtHome(drawn)) expect(started.state.competitions).toEqual(drawn.competitions);
  }
  expect(away).toBeGreaterThan(0);
});
