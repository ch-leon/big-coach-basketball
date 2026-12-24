// Specials 4/6 (#1583): gear lends a trait. The rule is pure club code; the sheet it
// builds carries the trait, so the match reads a trait and never gear.
import { beforeEach, describe, expect, it } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { advanceWeek } from '../../src/core/time';
import { MORALE } from '../../src/config';
import { getState, setState, type GameState, type Player } from '../../src/core/state';
import { gearDef, GEAR, lendEffectText, type GearId } from '../../src/data/gear';
import type { TraitInstance } from '../../src/data/traits';
import { sheetSpecials } from '../../src/match/league/specials';
import { applyGear, grantGear, lendTraitLevel, lentTraits, previewGear, traitsWithGear, withLentGear, wornGear } from '../../src/systems/gear';
import { kickoffRoster, rivalSheet } from '../../src/systems/rivalRound';
import { SPECIALS_CATALOGUE } from '../../src/data/specials';
import { gearLendReviewLine, gearReviewCopy } from '../../src/ui/gearCopy';
import { autoPick, resolveLineup } from '../../src/systems/lineup';
import { playerMatchSheet } from '../../src/systems/playerMatchSheet';
import { finishMatch, leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { setCareerNamespace } from '../../src/core/storage/local';
import { installCupTestHooks } from '../helpers/openCupCareer';
import type { TeamSheet } from '../../src/sim/events';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const BOOT = { trait: 'marksman', level: 2 } as const;

describe('the lend rule', () => {
  it.each([
    [0, 2, 2], // no trait of his own: the gear's level
    [1, 2, 2], // his own I: one above is II, the same as the gear's
    [2, 2, 3], // his own II: one level above is III
    [3, 2, 3], // already III: stays III, never above
    [1, 3, 3], // gear III beats his I + 1
    [2, 1, 3], // a low item never lowers him
    [0, 3, 3],
  ] as const)('own %i, gear %i gives level %i', (own, gear, expected) => {
    expect(lendTraitLevel(own, gear)).toBe(expected);
  });

  it('never goes above III, whatever the inputs', () => {
    for (const own of [0, 1, 2, 3] as const) for (const gear of [1, 2, 3] as const)
      expect(lendTraitLevel(own, gear)).toBeLessThanOrEqual(3);
  });

  it('adds the trait when he has none and raises it in place when he has it', () => {
    const jets: TraitInstance = { id: 'jets', level: 1 };
    expect(lentTraits([jets], BOOT)).toEqual([jets, { id: 'marksman', level: 2 }]);
    expect(lentTraits([jets, { id: 'marksman', level: 2 }], BOOT)).toEqual([jets, { id: 'marksman', level: 3 }]);
    expect(lentTraits([{ id: 'marksman', level: 3 }], BOOT)).toEqual([{ id: 'marksman', level: 3 }]);
  });

  it('does not touch the list it is given', () => {
    const own: TraitInstance[] = [{ id: 'marksman', level: 1 }];
    const before = JSON.stringify(own);
    lentTraits(own, BOOT);
    expect(JSON.stringify(own)).toBe(before);
  });
});

describe("Kev's Last Pair", () => {
  it('is a Rare pair of boots that lends Big Boot II, handed out by his session', () => {
    const boots = gearDef('kevsLastPair');
    expect(boots).toMatchObject({ name: "Kev's Last Pair", kind: 'boots', source: 'kevSession', lend: BOOT });
    expect(boots.effect).toBe(lendEffectText(BOOT));
    expect(boots.effect).toMatch(/^Lends the wearer Big Boot II/);
    expect(GEAR.filter(g => g.lend).map(g => g.id)).toEqual(['kevsLastPair', 'goFasters']);
  });
});

function put(gearId: GearId, playerId: string | null): void {
  const state = grantGear(getState(), gearId, gearDef(gearId).source).state;
  const result = previewGear(state, gearId, playerId);
  if (!result.ok) throw Error(result.message);
  setState({ clubLoop: applyGear(state, result.preview).clubLoop });
}

function setTraits(id: string, traits: TraitInstance[]): void {
  setState({ squad: getState().squad.map((p: Player) => p.id === id ? { ...p, traits } : p) });
}

function sheetOf(state: GameState = getState()): TeamSheet {
  const picked = resolveLineup(state.lineup ?? autoPick(state.squad), state.squad, new Set());
  return playerMatchSheet(state, picked, new Set());
}

/** Play weeks until the player's own match kicks off, and hand back what matchday put on the pitch. */
function playMatch(): Events['match:started'] {
  for (let i = 0; i < 6; i++) {
    let started: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { started = m; });
    advanceWeek();
    off();
    if (started) { finishMatch(started); return started; }
  }
  throw Error('no match kicked off');
}

const everyone = (sheet: TeamSheet) => [...(sheet.roster ?? []), ...(sheet.bench ?? [])];

/** The sheet with the wearer's traits taken out, so two sheets can be compared whole. */
function withoutTraits(sheet: TeamSheet, id: string): unknown {
  const strip = (list: TeamSheet['roster']) => list?.map(p => {
    if (p.id !== id) return p;
    const { traits: _t, ...rest } = p;
    return rest;
  });
  return { ...sheet, roster: strip(sheet.roster), bench: strip(sheet.bench) };
}

describe('the coach’s sheet', () => {
  let wearer: string;
  beforeEach(async () => {
    await leagueCareer();
    while (getState().week < 4) playSlot();
    wearer = getState().lineup.starters[0]!;
    setTraits(wearer, [{ id: 'jets', level: 1 }]);
  });

  it('differs only by the lent trait once the boots are worn in', () => {
    const bare = sheetOf();
    put('kevsLastPair', wearer);
    expect(wornGear(getState(), wearer)?.wornIn).toBe(false);
    // The wearing-in week: the sheet is exactly as it was.
    expect(sheetOf()).toEqual(bare);
    playSlot();
    expect(wornGear(getState(), wearer)?.wornIn).toBe(true);
    const booted = sheetOf();
    const mine = everyone(booted).find(p => p.id === wearer)!;
    expect(mine.traits).toEqual([{ id: 'jets', level: 1 }, { id: 'marksman', level: 2 }]);
    // Everything else, on the sheet as a whole, is the same sheet with his traits left out.
    expect(withoutTraits(booted, wearer)).toEqual(withoutTraits(sheetOf(unworn()), wearer));
    for (const p of everyone(booted)) if (p.id !== wearer)
      expect(p.traits).toEqual(everyone(bare).find(q => q.id === p.id)!.traits);
  });

  it('opens whatever special the catalogue holds for the lent trait, read off the sheet alone', () => {
    // The tray derives specials from sheet traits: Kev's Last Pair lends Big Boot II, which opens The big one (#1582) ...
    put('kevsLastPair', wearer);
    playSlot();
    const asEntries = (sheet: TeamSheet) => everyone(sheet).map(p => ({ key: p.id!, traits: p.traits }));
    const opened = sheetSpecials(asEntries(sheetOf())).map(s => s.id);
    expect(opened).toEqual(SPECIALS_CATALOGUE.filter(s => s.trait === 'marksman' && s.minLevel <= 2).map(s => s.id));
    expect(opened).toEqual(['big-one']);
  });

  it('opens a special through a real worn item, with the item patched to lend a trait that has one', () => {
    // ... and, since no shipped item lends a trait with a special yet, patch the def for one test: Jets II opens Flat chat.
    const def = gearDef('kevsLastPair') as { lend?: { trait: 'marksman' | 'jets'; level: 1 | 2 | 3 } | undefined };
    const original = def.lend;
    try {
      def.lend = { trait: 'jets', level: 2 };
      put('kevsLastPair', wearer);
      const asEntries = (sheet: TeamSheet) => everyone(sheet).map(p => ({ key: p.id!, traits: p.traits }));
      playSlot();
      expect(sheetSpecials(asEntries(sheetOf())).map(s => s.id)).toEqual(['flat-chat']);
      put('kevsLastPair', null);
      expect(sheetSpecials(asEntries(sheetOf())).map(s => s.id)).toEqual([]);
    } finally {
      def.lend = original;
    }
  });

  it('raises his own Big Boot one level, and stops at III', () => {
    setTraits(wearer, [{ id: 'marksman', level: 1 }]);
    put('kevsLastPair', wearer);
    playSlot();
    expect(everyone(sheetOf()).find(p => p.id === wearer)!.traits).toEqual([{ id: 'marksman', level: 2 }]);
    setTraits(wearer, [{ id: 'marksman', level: 2 }]);
    expect(everyone(sheetOf()).find(p => p.id === wearer)!.traits).toEqual([{ id: 'marksman', level: 3 }]);
    setTraits(wearer, [{ id: 'marksman', level: 3 }]);
    expect(everyone(sheetOf()).find(p => p.id === wearer)!.traits).toEqual([{ id: 'marksman', level: 3 }]);
  });

  it('removes the trait from the next sheet when the boots come off', () => {
    put('kevsLastPair', wearer);
    playSlot();
    expect(everyone(sheetOf()).find(p => p.id === wearer)!.traits).toContainEqual({ id: 'marksman', level: 2 });
    put('kevsLastPair', null);
    expect(everyone(sheetOf()).find(p => p.id === wearer)!.traits).toEqual([{ id: 'jets', level: 1 }]);
  });

  it('lends only to the wearer', () => {
    const other = getState().lineup.starters[1]!;
    setTraits(other, []);
    put('kevsLastPair', wearer);
    playSlot();
    const sheet = sheetOf();
    expect(everyone(sheet).find(p => p.id === other)!.traits).toBeUndefined();
    expect(everyone(sheet).filter(p => p.traits?.some(t => t.id === 'marksman')).map(p => p.id)).toEqual([wearer]);
  });

  it('never reaches a rival sheet, even one built from the coach’s own roster', () => {
    put('kevsLastPair', wearer);
    playSlot();
    expect(wornGear(getState(), wearer)?.wornIn).toBe(true);
    const state = getState();
    const rivals = state.league.clubs.filter(c => c.id !== state.clubId);
    expect(rivals.length).toBeGreaterThan(0);
    for (const club of rivals) {
      const sheet = rivalSheet(club, { difficulty: state.settings.difficulty, recentPlans: state.recentPlans, playerRoster: kickoffRoster(state) });
      for (const p of everyone(sheet)) {
        const own = club.squad?.find(q => q.id === p.id)?.traits;
        expect(p.traits ?? []).toEqual(own ?? []);
      }
      expect(everyone(sheet).some(p => p.id === wearer)).toBe(false);
    }
  });

  it('is the same sheet the kick-off scouting reads, worn in or not', () => {
    const lentToWearer = (roster: readonly { id?: string; traits?: readonly TraitInstance[] }[]) => roster.find(p => p.id === wearer)?.traits;
    put('kevsLastPair', wearer);
    expect(lentToWearer(kickoffRoster(getState()))).toEqual([{ id: 'jets', level: 1 }]);
    playSlot();
    expect(lentToWearer(kickoffRoster(getState()))).toEqual([{ id: 'jets', level: 1 }, { id: 'marksman', level: 2 }]);
    expect(lentToWearer(kickoffRoster(getState()))).toEqual(lentToWearer(sheetOf().roster ?? []));
  });

  it('is what matchday puts on the pitch, and the rival keeps only its own traits', () => {
    put('kevsLastPair', wearer);
    playSlot();
    const match = playMatch();
    const side = match.fixture.homeId === getState().clubId ? 'home' : 'away';
    const ours = match[side];
    const theirs = match[side === 'home' ? 'away' : 'home'];
    expect(everyone(ours).find(p => p.id === wearer)!.traits).toEqual([{ id: 'jets', level: 1 }, { id: 'marksman', level: 2 }]);
    expect(everyone(ours).filter(p => p.traits?.some(t => t.id === 'marksman' && t.level === 2) && p.id !== wearer)
      .every(p => getState().squad.find(q => q.id === p.id)?.traits?.some(t => t.id === 'marksman'))).toBe(true);
    const rival = getState().league.clubs.find(c => c.id === (side === 'home' ? match.fixture.awayId : match.fixture.homeId))!;
    for (const p of everyone(theirs)) expect(p.traits ?? []).toEqual(rival.squad?.find(q => q.id === p.id)?.traits ?? []);
  });

  it('shows the player page the lent trait with the item that lends it', () => {
    const player = () => getState().squad.find(p => p.id === wearer)!;
    expect(traitsWithGear(getState(), player()).map(t => t.lentBy)).toEqual([null]);
    put('kevsLastPair', wearer);
    // Still wearing in: nothing lent yet, so nothing marked.
    expect(traitsWithGear(getState(), player()).map(t => t.lentBy)).toEqual([null]);
    playSlot();
    expect(traitsWithGear(getState(), player())).toEqual([
      { trait: { id: 'jets', level: 1 }, lentBy: null },
      { trait: { id: 'marksman', level: 2 }, lentBy: 'kevsLastPair' },
    ]);
    expect(player().traits).toEqual([{ id: 'jets', level: 1 }]);
  });
});

/** The same career with the boots on their peg. */
function unworn(): GameState {
  const s = getState();
  return { ...s, clubLoop: { ...s.clubLoop, gear: { ...s.clubLoop.gear, worn: {} } } };
}

describe('a match where nothing lends', () => {
  it('builds the same sheet with every non-lending item worn in, on nine different players', async () => {
    await leagueCareer();
    while (getState().week < 4) playSlot();
    const bare = sheetOf();
    const others = GEAR.filter(g => !g.lend);
    expect(others).toHaveLength(9);
    others.forEach((g, i) => put(g.id, getState().lineup.starters[i]!));
    playSlot();
    for (const g of others) expect(wornGear(getState(), getState().clubLoop.gear.worn[g.id]!.playerId)).toMatchObject({ wornIn: true, item: { id: g.id } });
    // Same lineup, same squad, only the clock moved. Morale drifts with the clock and the sheet carries it
    // (BAK-208 tuning, "Morale in the match"), so put each head back: no lend then means not one byte of difference.
    const heads = new Map([...bare.roster!, ...bare.bench!].map(e => [e.id, e.morale ?? MORALE.NEUTRAL]));
    setState({ squad: getState().squad.map(p => ({ ...p, morale: heads.get(p.id) ?? p.morale })) });
    expect(sheetOf()).toEqual(bare);
  });

  it('hands back the very same sheet object, not a copy', async () => {
    await leagueCareer();
    while (getState().week < 4) playSlot();
    GEAR.filter(g => !g.lend).forEach((g, i) => put(g.id, getState().lineup.starters[i]!));
    playSlot();
    const sheet = sheetOf();
    expect(withLentGear(getState(), sheet)).toBe(sheet);
  });
});

describe('what a lend says', () => {
  it('names the trait and level, and the special only when the catalogue has one', () => {
    expect(lendEffectText({ trait: 'jets', level: 2 }))
      .toBe('Lends the wearer Jets II, or one level above his own if that is higher (never above III). That opens Flat chat.');
    expect(lendEffectText({ trait: 'jets', level: 1 }))
      .toBe('Lends the wearer Jets I, or one level above his own if that is higher (never above III).');
  });

  it('tells the wearer what he will actually hold, at his own level I, II and III', async () => {
    await leagueCareer();
    const boots = gearDef('kevsLastPair');
    const line = (traits: TraitInstance[]) => gearLendReviewLine(boots, { name: 'Lenny', traits });
    const opens = SPECIALS_CATALOGUE.some(s => s.trait === 'marksman' && s.minLevel === 2) ? '. That opens The big one' : '';
    expect(line([])).toBe(`Lenny will play with Big Boot II${opens}. From his first match after it wears in.`);
    expect(line([{ id: 'marksman', level: 1 }])).toBe(`Lenny will play with Big Boot II, up from I${opens}. From his first match after it wears in.`);
    expect(line([{ id: 'marksman', level: 2 }])).toBe('Lenny will play with Big Boot III, up from II. From his first match after it wears in.');
    expect(line([{ id: 'marksman', level: 3 }])).toBe("Lenny already has Big Boot III. Kev's Last Pair add nothing.");
    expect(line([{ id: 'jets', level: 3 }])).toBe(`Lenny will play with Big Boot II${opens}. From his first match after it wears in.`);
    expect(gearLendReviewLine(gearDef('whiteBoots'), { name: 'Lenny', traits: [] })).toBeNull();
    // The line agrees with the sheet's own rule for every own level.
    for (const own of [1, 2, 3] as const) {
      const text = line([{ id: 'marksman', level: own }])!;
      const held = lendTraitLevel(own, 2);
      expect(text).toContain(held === own ? 'add nothing' : `Big Boot ${['', 'I', 'II', 'III'][held]}`);
    }
  });

  it('reaches the change-gear copy with the wearer’s own level', async () => {
    await leagueCareer();
    const wearer = getState().squad.find(p => !p.junior && !p.departed)!;
    setTraits(wearer.id, [{ id: 'marksman', level: 3 }]);
    const state = grantGear(getState(), 'kevsLastPair', 'kevSession').state;
    const result = previewGear(state, 'kevsLastPair', wearer.id);
    if (!result.ok) throw Error(result.message);
    expect(gearReviewCopy(result.preview).lend).toBe(`${wearer.name} already has Big Boot III. Kev's Last Pair add nothing.`);
  });
});
