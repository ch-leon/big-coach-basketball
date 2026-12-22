import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { getState, loadState, newCardWeek, setState } from '../../src/core/state';
import { advanceWeek, clearHeldWeek } from '../../src/core/time';
import { gearDef, type GearId } from '../../src/data/gear';
import { runMatch } from '../../src/match/league/match';
import { loadSlot } from '../../src/core/save';
import { setCareerNamespace } from '../../src/core/storage/local';
import { liveMatchKey } from '../../src/core/storageKeys';
import { captureDrillPreview, confirmDrill } from '../../src/systems/drillCommit';
import { drillCandidates, drillClub, previewDrill } from '../../src/systems/drills';
import { applyEffects, resolveEvent } from '../../src/systems/events';
import { applyGear, grantGear, previewGear, wornGear } from '../../src/systems/gear';
import { applyInjuries } from '../../src/systems/training';
import { makeRng } from '../../src/utils/rng';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

function assign(gearId: GearId, playerId: string | null): void {
  const state = grantGear(getState(), gearId, gearDef(gearId).source).state;
  const result = previewGear(state, gearId, playerId);
  if (!result.ok) throw Error(result.message);
  setState({ clubLoop: applyGear(state, result.preview).clubLoop });
}

function kickOff(): Events['match:started'] {
  let match: Events['match:started'] | undefined;
  const stop = bus.on('match:started', m => { match = m; });
  advanceWeek();
  stop();
  if (!match) throw Error('Expected a League match');
  return match;
}

const player = (id: string) => getState().squad.find(p => p.id === id)!;

describe('Stage 4 club effects', () => {
  beforeEach(async () => { await leagueCareer(); });

  it.each([
    [1, true, 1],
    [2, true, 1],
    [3, true, 2],
    [3, false, 3],
  ])('settles a %i-week injury with worn-in gear %s as %i weeks', (rolled, wornIn, expected) => {
    while (getState().week < (wornIn ? 4 : 5)) playSlot();
    const id = getState().lineup.starters[0]!;
    assign('nogginBucket', id);
    if (wornIn) playSlot();
    expect(wornGear(getState(), id)?.wornIn).toBe(wornIn);

    const notify = vi.fn();
    bus.on('ui:notify', notify);
    const { fixture, home, away, live } = kickOff();
    const own = home.clubId === getState().clubId ? home : away;
    expect(own.roster?.some(p => p.id === id)).toBe(true);
    const result = runMatch(home, away, { seed: live.seed });
    const teammate = own.roster!.find(p => p.id !== id)!;
    expect(player(id).injuredWeeks).toBe(0);
    expect(notify.mock.calls.some(([n]) => n.text.includes('Noggin Bucket'))).toBe(false);

    bus.emit('match:finished', { fixture, result: { ...result, injuries: [
      { teamId: own.clubId, playerId: id, playerName: player(id).name, weeks: rolled },
      { teamId: own.clubId, playerId: teammate.id!, playerName: teammate.name, weeks: rolled },
    ] } });
    expect(player(id).injuredWeeks).toBe(expected);
    expect(player(teammate.id!).injuredWeeks).toBe(rolled);
    const gearNews = notify.mock.calls.filter(([n]) => n.text.includes('Noggin Bucket'));
    expect(gearNews).toHaveLength(Number(expected < rolled));
    if (expected < rolled) expect(gearNews[0]![0].text).toContain(`instead of ${rolled}`);
  });

  it('uses the same sheets and plays the same match on the same seed with gear on or off', () => {
    while (getState().week < 4) playSlot();
    assign('nogginBucket', getState().lineup.starters[0]!);
    playSlot();
    const state = getState();
    const worn = kickOff();
    // Restore the same pre-kickoff career to run the same fixture with the item on its peg.
    clearHeldWeek();
    bytes.delete(liveMatchKey(1));
    loadState(state);
    assign('nogginBucket', null);
    const unworn = kickOff();
    expect(worn.home).toEqual(unworn.home);
    expect(worn.away).toEqual(unworn.away);
    expect(worn.live.seed).toBe(unworn.live.seed);
    const opts = { seed: worn.live.seed, weather: worn.live.weather };
    expect(runMatch(worn.home, worn.away, opts)).toEqual(runMatch(unworn.home, unworn.away, opts));
  });

  it('throws out a one-week curfew ban only after wear-in and describes the actual outcome', () => {
    const p = getState().squad[0]!;
    assign('quietMouthguard', p.id);
    const resolve = () => {
      const state = getState();
      const event = { id: 'curfew', cardId: 'missedCurfew', season: state.season, week: state.week,
        expiresAt: state.week + 1, subjectId: p.id, subjectName: p.name };
      return resolveEvent({ ...state, eventDeck: { ...state.eventDeck, pending: [event] } }, event.id, 1, state.week)!;
    };
    expect(resolve().banned).toEqual({ playerId: p.id, name: p.name, weeks: 1 });
    playSlot();
    const result = resolve();
    expect(result.banned).toBeUndefined();
    expect(result.state.squad.find(q => q.id === p.id)?.suspendedWeeks ?? 0).toBe(0);
    expect(result.news.map(n => n.text).join(' ')).toContain('The Quiet Mouthguard');
    expect(result.news.map(n => n.text).join(' ')).not.toContain('will sit out');
  });

  it('takes one week off a rolled ban without shifting the event RNG or clearing an unrelated ban', () => {
    const p = getState().squad[0]!;
    assign('quietMouthguard', p.id);
    playSlot();
    const state = getState();
    const run = (s = state, id = p.id) => {
      const rng = makeRng(1008);
      const result = applyEffects(s, [{ kind: 'suspend', weeks: [2, 3], source: 'trip' }],
        { cardId: 'trip', reason: 'end of season trip', subjectId: id, now: 1 }, rng);
      return { ...result, rng: rng.state() };
    };
    const cardWeek = run({ ...state, cardWeek: newCardWeek(state.rngSeed) });
    const without = run(state, state.squad[1]!.id);
    const withGear = run();
    expect(withGear.banned!.weeks).toBe(without.banned!.weeks - 1);
    expect(cardWeek.banned!.weeks).toBe(without.banned!.weeks);
    expect(withGear.rng).toBe(without.rng);
    const alreadyBanned = { ...state, squad: state.squad.map(q => q.id === p.id ? { ...q, suspendedWeeks: 3 } : q) };
    expect(run(alreadyBanned).banned!.weeks).toBe(3);
  });

  it.each([
    [[], 2, 1],
    [['physioCentre'] as const, 1, 0],
    [['medicalBay'] as const, 1, 0],
    [['medicalBay', 'physioCentre'] as const, 0, 0],
  ] as const)('applies tape on top of %j recovery', (facilities, without, withTape) => {
    const [wearer, teammate] = getState().squad;
    assign('strappingTape', wearer!.id);
    playSlot();
    const state = getState();
    const treated = new Set([wearer!.id, teammate!.id]);
    setState({
      facilities: facilities.map(defId => ({ defId, id: defId, level: 1, x: 0, y: 0 })),
      squad: state.squad.map(p => treated.has(p.id) ? { ...p, injuredWeeks: 3, suspendedWeeks: 2 } : p),
    });
    const notify = vi.fn();
    bus.on('ui:notify', notify);
    applyInjuries(getState());
    expect(player(wearer!.id)).toMatchObject({ injuredWeeks: withTape, suspendedWeeks: 2 });
    expect(player(teammate!.id)).toMatchObject({ injuredWeeks: without, suspendedWeeks: 2 });
    expect(notify.mock.calls.filter(([n]) => n.text.includes('Strapping Tape'))).toHaveLength(Number(withTape < without));
  });

  it('lets an injured wearer confirm an ordinary stat drill after wear-in, and reports it after saving', () => {
    setState({ facilities: [{ defId: 'trainingPaddock', id: 'paddock', level: 1, x: 0, y: 0 }] });
    const state = getState();
    const healthy = drillCandidates(drillClub(state), 'chaseTheUte').find(c => c.block === null)!.player;
    assign('moonBoot', healthy.id);
    setState({ squad: getState().squad.map(p => p.id === healthy.id ? { ...p, injuredWeeks: 3 } : p) });
    expect(captureDrillPreview('chaseTheUte', [healthy.id])).toMatchObject({ ok: false, blocked: [{ block: 'injured' }] });
    playSlot();
    const fresh = getState();
    const injured = player(healthy.id);
    expect(injured.injuredWeeks).toBeGreaterThan(0);
    setState({ clubLoop: { ...fresh.clubLoop, electrolytes: 8 } });
    expect(drillCandidates(drillClub(getState()), 'chaseTheUte').find(c => c.player.id === healthy.id)?.block).toBeNull();
    const preview = captureDrillPreview('chaseTheUte', [healthy.id]);
    if (!preview.ok) throw Error(preview.message);
    const normal = previewDrill(drillClub({ ...getState(), squad: [{ ...injured, injuredWeeks: 0 }] }), 'chaseTheUte', [healthy.id]);
    if (!normal.ok) throw Error(normal.message);
    expect(preview.preview.players[0]).toEqual({ ...normal.preview.players[0], moonBoot: true });
    const notify = vi.fn();
    bus.on('ui:notify', notify);
    expect(confirmDrill(preview.preview).ok).toBe(true);
    const saved = loadSlot(1);
    expect(saved.status === 'ok' && saved.state.squad).toEqual(getState().squad);
    expect(player(healthy.id)).toMatchObject({ injuredWeeks: injured.injuredWeeks, stats: { speed: normal.preview.players[0]!.after } });
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining('The Moon Boot') }));
    assign('moonBoot', null);
    expect(captureDrillPreview('chaseTheUte', [healthy.id])).toMatchObject({ ok: false, blocked: [{ block: 'injured' }] });
  });
});

it('keeps gear imports out of the match engine', () => {
  // Gear reaches a match only as a trait on the coach's team sheet, lent in club code (Specials, #1583).
  // The sheet type lives in src/sim, so the engine's two homes are both scanned. The balance harness
  // calls club code (`playerMatchSheet`) to build its own side, which is club code reading gear, not the engine.
  const engine = (dir: string) => {
    const root = new URL(`../../src/${dir}/`, import.meta.url);
    return readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts')).map(file => ({
      file: `${dir}/${file}`, source: readFileSync(new URL(file, root), 'utf8'),
      refs: ts.preProcessFile(readFileSync(new URL(file, root), 'utf8'), true, true).importedFiles.map(ref => ref.fileName),
    }));
  };
  const files = [...engine('match'), ...engine('sim')];
  expect(files.length).toBeGreaterThan(50);
  expect(files.flatMap(({ file, refs }) => refs.filter(ref => /(?:^|\/)gear[^/]*$/i.test(ref)).map(ref => `${file} imports ${ref}`))).toEqual([]);
  // Nor does it name the kit bag or ask who wears what.
  expect(files.filter(({ source }) => /clubLoop\.gear|\bwornGear\b|\blentTraits\b|\bGearId\b/.test(source)).map(({ file }) => file)).toEqual([]);
});
