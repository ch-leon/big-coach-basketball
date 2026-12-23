// The card week's pick (#846): three faces, a refused card, a trait card's
// target list, pass, the outcome line, the last match impact, the hand tray and
// the title's option behind the Labs switch.
vi.mock('../../src/art/coachFace', () => ({ coachFaceDataUrl: () => 'data:image/png;base64,face' }));
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectPack } from '../../src/content';
import { bus } from '../../src/core/events';
import { __unlockSaves, loadCareer, migrateState, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { CORRUPT_SAVE_KEY, slotKey } from '../../src/core/storageKeys';
import { isCardWeek } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { __setLabs } from '../../src/labs/flags';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { releasedState } from '../../src/systems/freeagency';
import { PLAYS_BY_ID } from '../../src/data/plays';
import { commitment, publishedCap } from '../../src/systems/cap';
import { validatePlayerPopulation } from '../../src/systems/playerCareer';
import { RIVAL_POSITION_MIN } from '../../src/systems/rivals';
import { cardOfferView, cardWeekTick, chooseCard, plantCard, playChosenCard, playPickCard, rerollCard, takeCard } from '../../src/systems/cardWeek';
import { closeModal, closeScreen, dialogOpen, el, openModal } from '../../src/ui/dom';
import { initCardWeekPick, lastMatchView, openCardPick, picksWaitingText } from '../../src/ui/cardWeek';
import { cardFacts, faceLines, replacesLine, traitStepLabel, cardTargetRows } from '../../src/ui/cardWeekPresentation';
import { TRAITS } from '../../src/data/traits';
import { STAFF, staffWage } from '../../src/systems/staff';
import { fmtMoney } from '../../src/utils/money';
import { openInPlaySheet } from '../../src/ui/screens/cards';
import { openCardHand } from '../../src/ui/screens/cardHand';
import { createCardWeekTray } from '../../src/ui/cardTray';
import { createNav } from '../../src/ui/nav';
import { openLastMatchImpact } from '../../src/ui/screens/lastMatchImpact';
import { CARD_FAMILY_COLOURS } from '../../src/ui/cards';
import { playerCardTier, shownStats } from '../../src/data/player';
import { COLOR_TOKENS } from '../../src/ui/tokens';
import { openWeekSummary, weekSnapshot, weekSummary } from '../../src/ui/weekSummary';
import { createHud } from '../../src/ui/hud';
import { boardWantsBlock } from '../../src/ui/boardGoals';
import { showTitleFlow } from '../../src/ui/title';
import { stubLocalStorage } from '../commercial/memStorage';
import { StubNode, stubDocument } from './stubDom';
import { withoutClubLoop } from '../helpers/clubLoop';

const body = () => document.body as unknown as StubNode;
const tierWord = { common: 'Common', rare: 'Rare', gold: 'Gold' } as const;
const pick = () => body().querySelector('[data-card-pick]')!;
const selectCard = (index: number) => pick().querySelector(`[data-card-select="${index}"]`)!.click();
const selectTakeable = () => {
  for (const card of pick().querySelectorAll('[data-card-select]')) {
    card.click();
    const take = pick().querySelector('[data-card-choice]')!;
    if (!take.disabled) return take;
  }
  throw new Error('No card can be taken');
};

let base: GameState;
const fresh = async (): Promise<GameState> => {
  selectPack('au');
  base ??= await prepareLeagueCareer({ clubName: 'Card FC', seed: 7, cardWeek: true });
  return structuredClone(base);
};
const plant = (s: GameState, id: string): GameState => {
  const r = plantCard(s, id);
  if (typeof r === 'string') throw new Error(r);
  return r;
};

beforeEach(() => { stubDocument(); bus.clear(); });
afterEach(() => { closeModal(); closeScreen(); vi.useRealTimers(); vi.unstubAllGlobals(); __setLabs(null); });

it('meets WCAG contrast for every card family band', () => {
  const luminance = (hex: string) => {
    const [red, green, blue] = hex.slice(1).match(/../g)!.map(pair => {
      const srgb = parseInt(pair, 16) / 255;
      return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
  };
  const ink = luminance(COLOR_TOKENS.ink);
  for (const [name, colour] of Object.entries(CARD_FAMILY_COLOURS)) {
    expect((luminance(colour) + 0.05) / (ink + 0.05), `${name} band text`).toBeGreaterThanOrEqual(4.5);
  }
});

it('shares the card face and ordered screen reader label across pick, hand and active cards', async () => {
  loadState(plant(await fresh(), 'analyst'));
  openCardPick();
  const label = 'Staff, Common, Analyst, Free';
  const pickFace = pick().querySelector('.nrl-cardpart-face')!;
  expect(pickFace.querySelector('.nrl-cardpart-type')!.textContent).toBe('Staff');
  expect(pickFace.getAttribute('data-family')).toBe('Club');
  expect(pickFace.querySelector('.nrl-cardpart-tag')!.textContent).toBe('Common');
  expect(pickFace.querySelector('.nrl-cardpart-price')!.textContent).toBe('Free');
  expect(pickFace.getAttribute('aria-label')).toBe(label);
  selectCard(0);
  pick().querySelector('[data-card-choice="0"]')!.click();
  closeModal();
  openCardHand();
  const held = body().querySelector('[data-hand-card="analyst"]')!;
  expect(held.querySelector('.nrl-cardpart-face')!.getAttribute('aria-label')).toBe(label);
  body().querySelector('[data-hand-play="0"]')!.click();
  closeModal();
  openInPlaySheet();
  expect(body().querySelector('[data-cards-active]')!.querySelector('.nrl-cardpart-face')!.getAttribute('aria-label')).toBe('Staff, Common, Analyst');

  const priced = cardFacts({ ...cardOfferView(plant(await fresh(), 'cashInjection')).cards[0]!, price: 16000 });
  const face = priced as unknown as StubNode;
  expect(face.querySelector('.nrl-cardpart-price')!.textContent).toBe('$16k');
  expect(face.querySelector('.nrl-cardpart-face')!.getAttribute('aria-label')).toBe('Cash, Common, Cash injection, $16,000');
  // The wrapper names the card for the Play, Discard and Take buttons beside it.
  expect(face.getAttribute('role')).toBe('group');
  expect(face.getAttribute('aria-label')).toBe('Cash injection');
});

it('keeps Grey out of player-readable card text', () => {
  for (const path of ['src/data/cards.ts', 'src/systems/cardWeek.ts', 'src/ui/cardWeek.ts',
    'src/ui/cardWeekPresentation.ts', 'src/ui/screens/cards.ts',
    'docs/specs/846-card-week.md']) {
    const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
    expect(source, path).not.toMatch(/\bgrey\b/i);
  }
});

describe('the view model', () => {
  it('names the man a full squad would lose', () => {
    expect(picksWaitingText(1)).toBe('1 pick waiting');
    expect(picksWaitingText(3)).toBe('3 picks waiting');
    expect(replacesLine({ player: { replacesName: 'Sam Smith', releaseCost: 4000 } }))
      .toBe('Replaces Sam Smith (release costs $4,000)');
    expect(replacesLine({ player: {} })).toBeNull();
  });

  it('lists a trait card\'s targets starters first, with the step each would take', async () => {
    const s = plant(await fresh(), 'playmaker');
    const face = cardOfferView(s).cards[0]!;
    const rows = cardTargetRows(s, face);
    const starters = s.lineup.starters.filter((id): id is string => !!id);
    expect(rows.slice(0, starters.length).map((r) => r.playerId)).toEqual(starters.filter((id) => rows.some((r) => r.playerId === id)));
    expect(rows.every((r) => /^Playmaker (new|I|II) → (I|II|III)$/.test(r.label))).toBe(true);
    const byId = new Map(s.squad.map((p) => [p.id, p]));
    for (const r of rows) {
      const p = byId.get(r.playerId)!;
      const held = p.traits?.find((t) => t.id === 'playmaker')?.level ?? 0;
      expect(r.label).toBe(traitStepLabel('Playmaker', held, held + 1));
      expect(r.suited).toBe(TRAITS.playmaker.fit!.includes(p.position));
    }
  });


});

describe('the pick', () => {
  it('switches waiting picks from the full screen and requires a separate action to take a card', async () => {
    loadState(await fresh());
    const cw = getState().cardWeek!;
    const first = cw.offers[0]!.grant;
    const latest = cw.offers[cw.offers.length - 1]!.grant;
    openCardPick();
    expect(pick().querySelector(`[data-pick-offer="${first}"]`)!.getAttribute('aria-pressed')).toBe('true');
    const chip = pick().querySelector(`[data-pick-offer="${latest}"]`)!;
    expect(chip.words()).toContain('Latest');
    chip.click();
    expect(pick().getAttribute('data-card-grant')).toBe(String(latest));
    expect(pick().querySelector(`[data-pick-offer="${latest}"]`)!.getAttribute('aria-pressed')).toBe('true');
    expect(pick().querySelector('[data-card-choice]')).toBeNull();
    const before = getState().cardWeek;
    selectCard(0);
    expect(pick().querySelector('[data-card-select="0"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(pick().querySelectorAll('[data-card-choice]')).toHaveLength(1);
    expect(getState().cardWeek).toBe(before);
  });

  it('shows five faces from the view model, with the count waiting', async () => {
    loadState(await fresh());
    openCardPick();
    const faces = pick().querySelectorAll('.nrl-card-face');
    expect(faces).toHaveLength(5);
    const view = cardOfferView(getState());
    for (const [i, f] of view.cards.entries()) {
      const face = faces[i]!.querySelector('.nrl-cardpart-face')!;
      const player = f.kind === 'player' ? f.player : undefined;
      const tier = player ? playerCardTier(player.overall).tier : f.tier;
      expect(face.querySelector('.nrl-cardpart-title')!.textContent).toBe(player?.name ?? f.title);
      expect(face.querySelector('.nrl-cardpart-effect')!.textContent).toBe(f.effect);
      expect(face.querySelector('.nrl-cardpart-tag')!.textContent).toBe(tierWord[tier]);
      if (player) expect(face.words()).toContain(`${player.rating}`);
    }
    expect(pick().words()).toContain('Pick a card');
    expect(pick().words()).toContain('3 picks waiting');
  });

  it('stays on the same match pick after one keep and closes after two with starters still waiting', async () => {
    const s = await fresh();
    const [starter] = s.cardWeek!.offers;
    const grant = s.cardWeek!.grants + 1;
    const match = { ...starter!, kind: 'match' as const, grant };
    loadState({ ...s, cardWeek: { ...s.cardWeek!, owed: 1, grants: grant, offers: [...s.cardWeek!.offers, match] } });
    openCardPick(grant);
    expect(pick().words()).toContain('Keep 2 cards');
    selectCard(0);
    pick().querySelector('[data-card-choice="0"]')!.click();
    expect(pick().getAttribute('data-card-grant')).toBe(String(grant));
    expect(pick().words()).toContain('1 keep left');
    expect(pick().querySelectorAll('[data-card-select]')).toHaveLength(4);
    selectCard(0);
    pick().querySelector('[data-card-choice="0"]')!.click();
    expect(dialogOpen()).toBe(false);
    expect(getState().cardWeek).toMatchObject({ starterLeft: 3, owed: 0 });
  });

  it('shows a refused card disabled, with its reason', async () => {
    // A set play is planted, then the attack coach's play is already owned: the card is refused.
    const s = await fresh();
    const coached = { ...s, staff: [{ role: 'attackCoach' as const, name: 'Coach', wage: 1, hiredSeason: 1, speciality: 'direct' as const }] };
    const planted = plant(coached, 'setPlay');
    const card = planted.cardWeek!.offers[0]!.cards[0]!;
    if (card.kind !== 'setPlay') throw new Error('not a set play');
    loadState({ ...planted, playbook: { owned: [card.playId] } });
    openCardPick();
    selectCard(0);
    const play = pick().querySelector('[data-card-play-now="0"]')!;
    expect(play.disabled).toBe(true);
    expect(pick().querySelector('.nrl-pick-bar')!.words()).toContain('That play is already yours.');
    expect(pick().querySelector('[data-card-choice="0"]')!.disabled).toBe(false);
  });

  it('plays a trait from the pick through its target list, with a way back, and says what happened', async () => {
    loadState(plant(await fresh(), 'playmaker'));
    openCardPick();
    selectCard(0);
    pick().querySelector('[data-card-play-now="0"]')!.click();
    expect(pick().querySelectorAll('[data-card-target]').length).toBeGreaterThan(0);
    pick().querySelector('[data-card-back]')!.click();
    expect(pick().querySelectorAll('[data-card-select]')).toHaveLength(5);
    selectCard(0);
    pick().querySelector('[data-card-play-now="0"]')!.click();
    const target = pick().querySelectorAll('[data-card-target]')[0]!;
    const id = target.getAttribute('data-card-target')!;
    target.click();
    pick().querySelector('[data-card-confirm]')!.click();
    const name = getState().squad.find((p) => p.id === id)!.name;
    expect(pick().querySelector('[data-card-outcome]')!.words()).toContain(`${name} has Playmaker`);
    expect(getState().cardWeek!.starterLeft).toBe(2);
    expect(getState().cardWeek!.cardTraits).toEqual([expect.objectContaining({ playerId: id, trait: 'playmaker' })]);
    expect(pick().words()).toContain('2 picks waiting');
  });

  it('passes a pick after a one-line confirm, and closes when the last pick goes', async () => {
    const s = await fresh();
    loadState({ ...s, cardWeek: { ...s.cardWeek!, starterLeft: 1, offers: s.cardWeek!.offers.slice(0, 1) } });
    openCardPick();
    pick().querySelector('[data-card-pass]')!.click();
    expect(pick().words()).toContain('Pass this pick?');
    pick().querySelector('[data-card-pass-confirm]')!.click();
    expect(getState().cardWeek!.owed).toBe(0);
    expect(getState().cardWeek!.history.slice(-1)[0]!.cardId).toBe('pass');
    expect(dialogOpen()).toBe(false);
  });

  it('shows the last match: a line per player, and a card mark on card players and card traits', async () => {
    const s = await fresh();
    const [a, b, c] = s.squad;
    loadState({ ...s, cardWeek: { ...s.cardWeek!, weeklyFatigue: { [b!.id]: 81 }, cardPlayers: [a!.id], cardTraits: [{ playerId: b!.id, trait: 'lastLine' }],
      lastMatch: { season: 1, week: 5, opponentName: 'Rivals', rows: [a, b, c].map((p, i) => ({ playerId: p!.id, name: p!.name, tries: i, tackles: 10 + i, lineBreaks: 2 * i })) } } });
    const impact = openLastMatchImpact({ round: 'Round 2', us: 24, them: 12, opponent: 'Rivals' }, vi.fn()) as unknown as StubNode;
    expect(impact.words()).toMatch(/Won 24–12\s+v Rivals/);
    const panel = impact.querySelector('[data-card-last-match]')!;
    expect(panel.words()).toContain('Last match');
    const rows = panel.querySelectorAll('[data-card-last-row]');
    expect(rows).toHaveLength(3);
    expect(rows[1]!.words()).toContain('11');
    expect(rows[1]!.querySelector('[data-card-fatigue]')!.textContent).toBe('81');
    expect(rows[0]!.querySelector('.nrl-impact-mark')).not.toBeNull();
    expect(rows[1]!.querySelector('.nrl-impact-mark')).not.toBeNull();
    expect(rows[2]!.querySelector('.nrl-impact-mark')).toBeNull();
    expect(lastMatchView(getState())!.rows[2]).toMatchObject({ tries: 2, lineBreaks: 4, tackles: 12, card: false });
  });

  it('opens the saved pick from impact without repeating the match panel', async () => {
    loadState(await fresh());
    const impact = openLastMatchImpact({ round: 'Trial', us: 10, them: 12, opponent: 'Rivals' }, vi.fn()) as unknown as StubNode;
    expect(impact.words()).toContain('No player stats available.');
    impact.querySelector('[data-impact-pick]')!.click();
    expect(impact.isConnected).toBe(false);
    expect(pick().querySelector('[data-card-last-match]')).toBeNull();
    expect(pick().querySelectorAll('[data-card-select]').length).toBeGreaterThan(0);
  });

  it('lets Later defer automatic prompts while keeping the waiting picks available', async () => {
    const state = await fresh();
    loadState(state);
    const impact = openLastMatchImpact({ round: 'Trial', us: 10, them: 12, opponent: 'Rivals' }, vi.fn()) as unknown as StubNode;
    impact.querySelector('[data-impact-later]')!.click();
    expect(dialogOpen()).toBe(false);
    expect(getState().cardWeek!.offers).toEqual(state.cardWeek!.offers.map(offer => ({ ...offer, seen: true })));
    expect(openCardPick()).not.toBeNull();
  });
});

describe('the hand tray', () => {
  it('shows waiting picks on Club and Squad, opens the pick, and uses the next League round when idle', async () => {
    const s = await fresh();
    loadState(s);
    const tray = createCardWeekTray()!;
    const nav = createNav({ tray });
    nav.registerScreen('squad', 'Squad', () => openModal(el('p', { text: 'Squad' }), { screen: true, key: 'squad' }));
    nav.registerScreen('fixtures', 'League', () => openModal(el('p', { text: 'League' }), { screen: true, key: 'fixtures' }));
    const view = body().querySelector('[data-card-tray]')!;
    const waiting = view.querySelector('[data-tray-picks]')!;
    expect(view.hidden).toBe(false);
    expect(waiting.getAttribute('aria-label')).toBe('3 picks waiting (3 starter)');
    expect(view.querySelectorAll('.nrl-tray-slot')).toHaveLength(5);
    waiting.click();
    expect(pick()).not.toBeNull();
    closeModal();
    nav.open('squad');
    expect(view.hidden).toBe(false);
    nav.open('fixtures');
    expect(view.hidden).toBe(true);
    setState({ cardWeek: { ...s.cardWeek!, starterLeft: 1, offers: s.cardWeek!.offers.slice(0, 1) } });
    expect(waiting.getAttribute('aria-label')).toBe('1 pick waiting (1 starter)');
    setState({ cardWeek: { ...s.cardWeek!, starterLeft: 0, owed: 0, offers: [] } });
    expect(waiting.disabled).toBe(true);
    expect(waiting.words()).toMatch(/Next pick after R\d+/);
    setState({ sacked: { season: s.season, reason: 'Board patience ran out.' } });
    closeScreen();
    expect(view.hidden).toBe(false);
    expect(view.hasAttribute('data-card-career')).toBe(true);
    expect(waiting.words()).toContain('The board has sacked the coach.');
    view.querySelector('[data-tray-in-play]')!.click();
    expect(body().querySelector('[data-cards-screen]')).not.toBeNull();
    nav.destroy();
  });

  it('mounts no tray and leaves no Card Week HUD chip in a management-sim career', async () => {
    loadState(await prepareLeagueCareer({ clubName: 'League FC', seed: 7 }));
    const hud = createHud();
    const nav = createNav({ tray: createCardWeekTray() });
    expect(body().querySelector('[data-card-tray]')).toBeNull();
    expect(body().querySelector('[data-card-chip]')).toBeNull();
    nav.destroy();
    hud.destroy();
  });
});

describe('Cards and new grants', () => {
  it('shows a held trait and its level and hint, plays it from the hand, and logs the activity', async () => {
    loadState(plant(await fresh(), 'playmaker'));
    const s = getState();
    openCardPick();
    selectCard(0);
    pick().querySelector('[data-card-choice="0"]')!.click();
    expect(getState().squad).toBe(s.squad);
    closeModal();
    openCardHand();
    const screen = body().querySelector('[data-card-hand-open]')!;
    expect(screen.words()).toContain('Hand 1/5');
    const heldTrait = screen.querySelector('[data-hand-card="playmaker"]')!;
    expect(heldTrait.querySelector('.nrl-cardpart-tag')!.textContent).toBe('Common');
    expect(heldTrait.words()).toContain('Level I');
    expect(screen.words()).toContain('Good if');
    screen.querySelector('[data-hand-play="0"]')!.click();
    screen.querySelectorAll('[data-card-target]')[0]!.click();
    screen.querySelector('[data-card-confirm]')!.click();
    expect(screen.words()).toContain('Hand 0/5');
    closeModal();
    openInPlaySheet();
    const inPlay = body().querySelector('[data-cards-screen]')!;
    expect(inPlay.words()).toMatch(/Playmaker (I|II|III) on/);
    expect(inPlay.words()).toContain('Took Playmaker');
    expect(inPlay.words()).toContain('Played Playmaker');
    expect(getState().cardWeek!.hand).toEqual([]);
  });

  it('allows Play now with a full hand and requires a discard before taking a sixth card', async () => {
    loadState(await fresh());
    for (const id of ['analyst', 'assistantCoach', 'lastLine', 'playmaker', 'finisher']) {
      loadState(plant(getState(), id));
      expect(chooseCard(0).ok).toBe(true);
    }
    loadState(plant(getState(), 'cashInjection'));
    const hand = getState().cardWeek!.hand;
    const money = getState().money;
    openCardPick();
    selectCard(0);
    expect(pick().querySelector('[data-card-choice="0"]')!.disabled).toBe(true);
    const play = pick().querySelector('[data-card-play-now="0"]')!;
    expect(play.disabled).toBe(false);
    play.click();
    expect(getState().cardWeek!.hand).toEqual(hand);
    expect(getState().money).toBe(money + 15_000);
    loadState(plant(getState(), 'cashInjection'));
    openCardPick();
    pick().querySelector('[data-card-make-room]')!.click();
    pick().querySelector('[data-card-discard="2"]')!.click();
    expect(getState().cardWeek!.hand).toHaveLength(4);
    selectCard(0);
    pick().querySelector('[data-card-choice="0"]')!.click();
    expect(getState().cardWeek!.hand).toHaveLength(5);
    expect(getState().cardWeek!.hand[4]).toMatchObject({ cardId: 'cashInjection', level: 2 });
  });

  it('shows a departed recruit’s refusal with a full hand and lets the player pass', async () => {
    stubLocalStorage();
    const base = await prepareLeagueCareer({ clubName: 'Card FC', seed: 37, cardWeek: true });
    loadState(plant({ ...base, money: 1_000_000 }, 'propSigning'));
    expect(playChosenCard('pick', 0).ok).toBe(true);
    const recruitId = getState().cardWeek!.cardPlayers[0]!;
    for (const id of ['analyst', 'assistantCoach', 'lastLine', 'playmaker', 'finisher']) {
      loadState(plant(getState(), id));
      expect(chooseCard(0).ok).toBe(true);
    }
    const waiting = plant(getState(), 'propSigning');
    const released = releasedState(waiting, recruitId);
    if (!('state' in released)) throw new Error(released.message);
    loadState(released.state);
    const hand = getState().cardWeek!.hand;
    openCardPick();
    selectCard(0);
    const take = pick().querySelector('[data-card-choice="0"]')!;
    const play = pick().querySelector('[data-card-play-now="0"]')!;
    expect(take.disabled).toBe(true);
    expect(play.disabled).toBe(true);
    expect(pick().querySelector('.nrl-pick-bar')!.words()).toContain(`${released.released.name} is no longer at the club`);
    expect(pick().words()).toContain('Hand full. Play or discard a card first.');
    expect(pick().querySelector('[data-card-make-room]')!.disabled).toBe(false);

    const pass = pick().querySelector('[data-card-pass]')!;
    expect(pass.disabled).toBe(false);
    pass.click();
    pick().querySelector('[data-card-pass-confirm]')!.click();
    expect(getState().cardWeek!.offers).toEqual([]);
    expect(getState().cardWeek!.hand).toEqual(hand);
    expect(dialogOpen()).toBe(false);
  });

  it('opens actual new League picks through every entry point, even with three starters and a full match queue', async () => {
    const s = await fresh();
    const league = s.competitions!.instances.find(i => i.definition.format.kind === 'league' && i.entrantIds.includes(s.clubId))!;
    const matches = league.fixtures.filter(f => (f.homeId === s.clubId || f.awayId === s.clubId) && f.slot !== undefined)
      .sort((a, b) => a.slot! - b.slot!).slice(0, 5);
    expect(matches).toHaveLength(5);
    vi.useFakeTimers();
    loadState(s);
    const stop = initCardWeekPick();
    vi.advanceTimersByTime(50);
    expect(pick().getAttribute('data-card-grant')).toBe('1');
    expect(getState().cardWeek!.offers.map(o => o.seen)).toEqual([true, undefined, undefined]);
    closeModal();

    for (const [i, fixture] of matches.entries()) {
      // Hold the auto prompt behind the actual summary until the test dismisses it.
      openModal(el('p', { text: 'Week summary' }));
      const before = weekSnapshot(getState());
      const state = getState();
      const next = cardWeekTick({
        ...state, week: fixture.slot!,
        competitions: { ...state.competitions!, instances: state.competitions!.instances.map(instance => instance.id === league.id ? {
          ...instance, fixtures: instance.fixtures.map(f => f.id === fixture.id ? {
            ...f, status: 'completed', result: { homeScore: 10, awayScore: 0, decider: 'score', winnerId: f.homeId },
          } : f),
        } : instance) },
      });
      loadState({ ...next, week: fixture.slot! + 1 });
      const cw = getState().cardWeek!;
      const newest = cw.offers[cw.offers.length - 1]!;
      expect(cw).toMatchObject({ starterLeft: 3, owed: Math.min(3, i + 1), grants: i + 4 });
      expect(newest).toMatchObject({ kind: i === 4 ? 'decree' : 'match', grant: i + 4, week: fixture.slot });
      const assertShown = () => {
        expect(pick().getAttribute('data-card-grant')).toBe(String(newest.grant));
        const choices = pick().querySelectorAll('[data-card-select]');
        expect(choices.map(c => c.getAttribute('data-card-id'))).toEqual(newest.cards.map(c => c.cardId));
        expect(selectTakeable().disabled).toBe(false);
        if (i === 4) {
          expect(pick().words()).toContain('Decree pick');
          expect(pick().querySelector('[data-card-reroll]')!.disabled).toBe(true);
          expect(pick().querySelector('[data-card-play-now]')).toBeNull();
        }
      };

      vi.advanceTimersByTime(400);
      expect(pick()).toBeNull();
      closeModal();
      const tray = createCardWeekTray()!;
      const nav = createNav({ tray });
      openCardPick(1);
      expect(pick().querySelectorAll('[data-pick-offer]')).toHaveLength(cw.offers.length);
      pick().querySelector('[data-pick-offer="2"]')!.click();
      expect(pick().getAttribute('data-card-grant')).toBe('2');
      expect(getState().cardWeek!.offers.find(o => o.grant === newest.grant)!.seen).toBeUndefined();
      closeModal();
      closeScreen();

      bus.emit('week:advanced', { season: s.season, week: getState().week });
      vi.advanceTimersByTime(400);
      assertShown();
      closeModal();
      expect(getState().cardWeek!.offers.find(o => o.grant === newest.grant)!.seen).toBe(true);
      vi.advanceTimersByTime(500);
      expect(pick()).toBeNull();

      const summary = weekSummary(before, weekSnapshot(getState()));
      expect(summary.newCardPicks).toBe(1);
      openWeekSummary(summary, { onAdvance: () => {}, onPick: () => { openCardPick(); } });
      body().querySelector('.nrl-summary-pick')!.querySelector('.nrl-btn-outline')!.click();
      assertShown();
      closeModal();

      body().querySelector('[data-tray-picks]')!.click();
      assertShown();
      closeModal();
      nav.destroy();
    }
    expect(getState().cardWeek!.history.map(h => h.action)).toEqual(['expire', 'expire']);
    expect(getState().cardWeek!.offers.map(o => o.grant)).toEqual([1, 2, 3, 6, 7, 8]);
    stop();
    loadState(JSON.parse(JSON.stringify(getState())));
    const stopReload = initCardWeekPick();
    vi.advanceTimersByTime(500);
    expect(pick()).toBeNull();
    stopReload();

    openCardPick();
    pick().querySelector('[data-pick-offer="6"]')!.click();
    expect(pick().getAttribute('data-card-grant')).toBe('6');
    selectTakeable().click();
    expect(pick().getAttribute('data-card-grant')).toBe('6');
    selectTakeable().click();
    expect(getState().cardWeek!.offers.map(o => o.grant)).toEqual([1, 2, 3, 7, 8]);
    expect(getState().cardWeek!.starterLeft).toBe(3);
    expect(getState().cardWeek!.owed).toBe(2);
  });

  it('keeps older match grants unshown when opening a newer match first', async () => {
    const s = await fresh();
    const matchOffers = [4, 5].map(grant => ({ ...s.cardWeek!.offers[0]!, kind: 'match' as const, grant }));
    loadState({ ...s, cardWeek: { ...s.cardWeek!, offers: [...s.cardWeek!.offers, ...matchOffers], grants: 5, owed: 2 } });
    vi.useFakeTimers();
    const stop = initCardWeekPick();
    openCardPick();
    expect(pick().getAttribute('data-card-grant')).toBe('5');
    expect(getState().cardWeek!.offers[3]!.seen).toBeUndefined();
    closeModal();
    vi.advanceTimersByTime(400);
    expect(pick().getAttribute('data-card-grant')).toBe('4');
    stop();
  });

});

describe('legacy Cards saves', () => {
  const fixture = () => gunzipSync(readFileSync(new URL('../fixtures/saves/v39-card-week-legacy-steals.json.gz', import.meta.url))).toString();

  it.each(['pick', 'hand'] as const)('loads, shows and plays a stolen recruit via the %s and a held stolen set play', async source => {
    const storage = stubLocalStorage();
    __unlockSaves();
    setActiveSlot(1);
    const original = fixture();
    storage.setItem(slotKey(1), original);
    const base = JSON.parse(original) as GameState;

    const continueFromSlot = async () => {
      loadState(await fresh());
      const root = new StubNode('div');
      const title = showTitleFlow(root as unknown as HTMLElement);
      root.querySelector('[data-nrl-continue-1]')!.click();
      expect(await title).toEqual({ mode: 'continue' });
      const loaded = loadCareer();
      if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
      loadState(loaded.state);
      expect(getState().week).toBe(13);
      return loaded;
    };

    expect(await continueFromSlot()).toMatchObject({ outcome: 'valid', repairs: [] });
    expect(storage.getItem(slotKey(1))).toBe(original);
    expect(getState().cardWeek).toEqual({
      ...base.cardWeek, weeklyFatigue: {}, offers: base.cardWeek!.offers.map(offer => ({ ...offer, keptCardIds: [] })),
    });

    const winPick = base.cardWeek!.offers.slice(-1)[0]!;
    const index = winPick.cards.findIndex(card => card.fromClubId);
    const recruit = winPick.cards[index];
    const setPlay = base.cardWeek!.hand[0]?.offered;
    if (recruit?.kind !== 'player' || setPlay?.kind !== 'setPlay') throw new Error('Missing legacy cards');
    const id = recruit.player.id;
    const rival = base.league.clubs.find(club => club.id === recruit.fromClubId)!;
    expect(base.playbook.owned).not.toContain(setPlay.playId);

    openCardPick();
    const label = pick().querySelector(`[data-pick-offer="${winPick.grant}"]`)!.words();
    expect(label).toMatch(/^Match pick.*Latest/);
    expect(label).not.toContain(rival.name);
    closeModal();
    openCardHand();
    const heldPlay = body().querySelector(`[data-hand-card="${setPlay.cardId}"]`)!;
    expect(heldPlay.words()).toContain(PLAYS_BY_ID[setPlay.playId].name);
    expect(heldPlay.words()).toContain(`From ${rival.name}`);
    body().querySelector('[data-hand-play="0"]')!.click();
    expect(getState().playbook.owned).toContain(setPlay.playId);
    closeModal();

    openCardPick(winPick.grant);
    const face = pick().querySelectorAll('.nrl-card-face')[index]!;
    expect(face.words()).toContain('Reece Fenuamea');
    expect(face.words()).toContain(`From ${rival.name}`);
    if (source === 'hand') {
      selectCard(index);
      pick().querySelector(`[data-card-choice="${index}"]`)!.click();
      expect(getState().league.clubs.find(club => club.id === rival.id)).toEqual(rival);
      closeModal();
      openCardHand();
      const heldRecruit = body().querySelector(`[data-hand-card="${recruit.cardId}"]`)!;
      expect(heldRecruit.words()).toContain('Reece Fenuamea');
      body().querySelector('[data-hand-play="0"]')!.click();
      body().querySelector('[data-card-confirm]')!.click();
      closeModal();
    } else {
      selectCard(index);
      pick().querySelector(`[data-card-play-now="${index}"]`)!.click();
      pick().querySelector('[data-card-confirm]')!.click();
      closeModal();
    }

    const saved = JSON.parse(storage.getItem(slotKey(1))!) as GameState;
    expect(saved.cardWeek!.hand).toHaveLength(0);
    expect(saved.cardWeek!.cardPlayers).toEqual([id]);
    expect(saved.playbook.owned).toContain(setPlay.playId);
    expect(isCardWeek(saved.cardWeek)).toBe(true);
    expect(saved.squad.find(player => player.id === id)?.clubHistory?.spells.map(spell => spell.clubId))
      .toEqual([saved.clubId, rival.id, saved.clubId]);
    const updated = saved.league.clubs.find(club => club.id === rival.id)!;
    expect(updated.squad).toHaveLength(rival.squad!.length);
    expect(updated.squad!.some(p => p.id === id)).toBe(false);
    expect(updated.squad!.filter(p => !rival.squad!.some(old => old.id === p.id))).toMatchObject([{ position: recruit.player.position }]);
    expect(updated.squad!.filter(p => p.position === recruit.player.position && p.injuredWeeks === 0 && !p.suspendedWeeks).length)
      .toBeGreaterThanOrEqual(RIVAL_POSITION_MIN);
    expect(commitment(updated.squad!, saved.season)).toBeLessThanOrEqual(publishedCap(updated.capAccount!));
    expect(validatePlayerPopulation(saved)).toBeNull();
    expect(saved.rngSeed).toBe(base.rngSeed);
    expect(saved.eventDeck).toEqual(base.eventDeck);
    expect(await continueFromSlot()).toMatchObject({ outcome: 'valid', repairs: [] });
    expect(getState().cardWeek!.cardPlayers).toEqual([id]);
    expect(getState().squad.find(player => player.id === id)?.name).toBe('Reece Fenuamea');

    // Recreate the metadata written by the earlier v38 build and keep its bytes in recovery.
    const duplicate = JSON.stringify({ ...withoutClubLoop(saved), version: 38, cardWeek: { ...saved.cardWeek!, cardPlayers: [id, id] } });
    storage.setItem(slotKey(1), duplicate);
    expect(await continueFromSlot()).toMatchObject({ outcome: 'repaired', repairs: [{ field: 'cardWeek.cardPlayers' }] });
    expect(storage.getItem(slotKey(1))).toBe(duplicate);
    expect(storage.getItem(CORRUPT_SAVE_KEY)).toContain(id);
    expect(saveIfChanged(getState())).toBe(true);
    expect(await continueFromSlot()).toMatchObject({ outcome: 'valid', repairs: [] });
  });

  it('rerolls a saved steal into a normal match pick and keeps the hand', () => {
    const loaded = migrateState(JSON.parse(fixture()));
    if (!loaded.ok) throw new Error(loaded.message);
    const base = loaded.state;
    const winPick = base.cardWeek!.offers.slice(-1)[0]!;
    const rerolled = rerollCard(base, winPick.grant);
    if (typeof rerolled === 'string') throw new Error(rerolled);
    const next = rerolled.cardWeek!.offers.slice(-1)[0]!;
    expect(next).toMatchObject({ kind: 'match', season: winPick.season, week: winPick.week, grant: winPick.grant });
    expect(next.fromClubId).toBeUndefined();
    expect(next.cards.every(card => !card.fromClubId)).toBe(true);
    expect(rerolled.cardWeek!.hand).toEqual(base.cardWeek!.hand);
    expect(isCardWeek(rerolled.cardWeek)).toBe(true);
  });
});

describe('active card and strike displays', () => {
  it('shows the newest recruit record and source for the same player', async () => {
    const s = await fresh();
    const player = s.squad.find(p => p.position === 'hooker')!;
    const rival = s.league.clubs.find(c => c.id !== s.clubId)!;
    s.cardWeek!.cardPlayers = [player.id];
    s.cardWeek!.active = [{ kind: 'player', cardId: 'hookerSigning', level: 1, playerId: player.id }];
    loadState(s);
    openInPlaySheet();
    expect(body().querySelector('.nrl-cardpart-face')!.words()).toContain('Joined from a card');
    closeScreen();
    s.cardWeek!.active.push({ kind: 'player', cardId: `steal-player:hooker:${player.id}`, level: 2,
      playerId: player.id, fromClubId: rival.id });
    loadState(s);
    openInPlaySheet();
    const active = body().querySelector('.nrl-cardpart-face')!;
    expect(active.querySelector('.nrl-cardpart-title')!.textContent).toBe(player.name);
    expect(active.getAttribute('aria-label')).toContain('Rival signing');
    const line = active.words();
    expect(line).toContain(`From ${rival.name}`);
    expect(line).toContain('Level II');
    expect(line).not.toContain('Joined from a card');
  });

  it('keeps the board objective detail and counts strikes beside it in the goals block (#1379)', async () => {
    const base = await fresh();
    loadState({ ...base, money: 12_000, objectives: [
      { id: 'cash', kind: 'solvent', target: 20_000, status: 'pending', text: 'Finish with $20,000' },
    ] });
    // "The board wants" heads SEASON ▸ Ladder (#1379), drawn from the state each time.
    const board = boardWantsBlock(getState(), 'ladder', 2) as unknown as StubNode;
    expect(board.querySelector('.nrl-board-goal-detail')!.textContent).toBe('You have $12k');
    expect(board.querySelector('[data-board-strikes]')!.textContent).toBe('No strikes this season');

    setState({ cardWeek: { ...base.cardWeek!, strikes: { season: base.season, count: 1, lossRun: 0,
      log: [{ week: 1, reason: 'margin', margin: 24 }],
    } } });
    const struck = boardWantsBlock(getState(), 'ladder', 2) as unknown as StubNode;
    expect(struck.querySelector('.nrl-board-goal-detail')!.textContent).toBe('You have $12k');
    expect(struck.querySelector('[data-board-strikes]')!.textContent).toBe('1 strike this season · last: lost by 24');
  });

  it('shows strikes in words on Cards, the Ladder\'s goals block and the week summary', async () => {
    const before = await fresh();
    const after: GameState = { ...before, week: 4, boardPatience: 1, cardWeek: {
      ...before.cardWeek!, strikes: { season: 1, count: 3, lossRun: 0, log: [
        { week: 1, reason: 'margin', margin: 26 }, { week: 2, reason: 'run' }, { week: 3, reason: 'margin', margin: 30, absorbed: true },
      ] },
    } };
    loadState(after);
    const board = boardWantsBlock(getState(), 'ladder') as unknown as StubNode;
    expect(board.querySelector('[data-board-strikes]')!.words()).toContain('3 strikes this season · last: lost by 30 (absorbed)');
    expect(board.querySelector('[data-board-patience]')!.getAttribute('aria-label')).toBe('Board patience 1 of 5');
    openInPlaySheet();
    const section = body().querySelector('[data-card-strikes]')!;
    expect(section.words()).toContain('Strikes this season');
    expect(section.words()).toContain('3 strikes');
    expect(section.words()).toContain('Strike: lost by 30');
    expect(section.words()).toContain('Strike absorbed');
    closeScreen();
    const summary = weekSummary(weekSnapshot(before), weekSnapshot(after));
    expect(summary.strikes).toEqual(['Strike: lost by 26', 'Strike: third loss in a row', 'Strike absorbed']);
    openWeekSummary(summary, { onAdvance: () => {} });
    expect(body().querySelector('[data-week-summary]')!.words()).toContain('Strike absorbed');
  });
});

describe('the title option', () => {
  beforeEach(() => { stubLocalStorage(); });
  const start = async (labs: boolean, tick: boolean) => {
    __setLabs({ visible: true, on: { 'card-week': labs }, hintsSeen: [] });
    const root = new StubNode('div');
    const result = showTitleFlow(root as unknown as HTMLElement);
    await vi.dynamicImportSettled();
    const box = root.querySelector('[data-nrl-card-week]');
    if (box) (box as unknown as HTMLInputElement).checked = tick;
    root.querySelector('[data-nrl-start]')!.click();
    root.querySelector('[data-nrl-start-confirm]')?.click();
    return { box, row: box?.parentNode ?? null, choice: await result };
  };

  it('is absent with the Labs switch off', async () => {
    const { box, choice } = await start(false, true);
    expect(box).toBeNull();
    expect(choice.cardWeek).toBeUndefined();
  });

  it('carries the tick to a League career with the switch on', async () => {
    const { box, choice } = await start(true, true);
    expect(box).not.toBeNull();
    expect(choice).toMatchObject({ careerMode: 'league', cardWeek: true });
  });

  it('leaves it off unticked', async () => {
    const { choice } = await start(true, false);
    expect(choice.cardWeek).toBeUndefined();
  });
});

describe('each kind of face (#846 play-test)', () => {
  const rich = async (): Promise<GameState> => ({ ...(await fresh()), money: 10_000_000, boardPatience: 4 });
  const SIGNINGS = { propSigning: 'prop', hookerSigning: 'hooker', centreSigning: 'centre', fullbackSigning: 'fullback' } as const;
  const faceWords = (s: GameState, id: string): string => {
    loadState(plant(s, id));
    openCardPick();
    const words = pick().querySelector('[data-card-select="0"]')!.words();
    closeModal();
    return words;
  };
  const taken = <T,>(r: T | string): T => { if (typeof r === 'string') throw new Error(r); return r; };

  it('shows each kind\'s facts on the face', async () => {
    const s = await rich();
    // A player card at a position that is not the club's best man's (none is offered there).
    const id = (Object.keys(SIGNINGS) as (keyof typeof SIGNINGS)[]).find((c) => typeof plantCard(s, c) !== 'string')!;
    const player = faceWords(s, id);
    expect(player).toMatch(new RegExp(`Your best ${SIGNINGS[id]} now: .+ \\d+`));
    expect(player).toMatch(/\+\d+ better/);
    expect(faceWords(s, 'marqueeGamble')).toContain('Board patience 4 → 3 of 5');
    const trait = faceWords(s, 'lastLine');
    expect(trait).toContain(TRAITS.lastLine.blurb);
    expect(trait).toContain('Suits: fullback, winger');
    const analyst = faceWords(s, 'analyst');
    expect(analyst).toContain(STAFF.analyst.blurb);
    expect(analyst).toContain(`Wage ${fmtMoney(staffWage(s, 'analyst'))} a week`);
    expect(analyst).toContain('Saves the $12,000 fee');
    const coach = faceWords(s, 'directAttackCoach');
    expect(coach).toContain('Opens Block play, Inside ball, Short-side raid');
    expect(coach).toContain('each still bought separately');
    const coached = { ...s, staff: [{ role: 'attackCoach' as const, name: 'Coach', wage: 1, hiredSeason: 1, speciality: 'direct' as const }] };
    const play = faceWords(coached, 'setPlay');
    const card = getState().cardWeek!.offers[0]!.cards[0]!;
    if (card.kind !== 'setPlay') throw new Error('not a set play');
    const named = PLAYS_BY_ID[card.playId];
    expect(play).toContain(named.blurb);
    expect(play).toContain(`Saves ${fmtMoney(named.price)}`);
    expect(play.split(named.name)).toHaveLength(2); // named once, not twice
    const cash = faceWords(s, 'cashInjection');
    expect(cash).not.toMatch(/Saves|Wage|Suits|Your best|Board patience/);
  });

  it('shows no floor and no fee on an upgrade, and the cut wage', async () => {
    const s = await rich();
    const id = (Object.keys(SIGNINGS) as (keyof typeof SIGNINGS)[]).find((c) => typeof plantCard(s, c) !== 'string')!;
    const joined = taken(playPickCard(plant(s, id), 0)).state;
    const upgrade = faceWords(joined, id);
    expect(upgrade).toContain('Upgrade → II');
    expect(upgrade).not.toMatch(/Your best|Nobody plays there|better/);
    const hired = taken(playPickCard(plant(s, 'analyst'), 0)).state;
    const staff = faceWords(hired, 'analyst');
    expect(staff).toContain(`Wage ${fmtMoney(Math.round(staffWage(s, 'analyst') * 0.75))} a week`);
    expect(staff).not.toContain('Saves the');
  });

  it('makes no "better" claim when the gap is not above nothing', async () => {
    const base = cardOfferView(plant(await fresh(), 'cashInjection')).cards[0]!;
    const lines = faceLines({ ...base, floor: { line: 'Your best prop now: A 60', gap: 0 } }).map((l) => l.text);
    expect(lines).toEqual(['Your best prop now: A 60']);
    expect(faceLines({ ...base, floor: { line: 'Nobody plays there now', gap: null } }).map((l) => l.text)).toEqual(['Nobody plays there now']);
  });

  it('lists each target\'s step, a Level II card\'s too, and marks men the trait suits', async () => {
    const s = await rich();
    const holder = s.squad[0]!;
    const withOne = { ...s, squad: s.squad.map((p) => (p === holder ? { ...p, traits: [{ id: 'lastLine' as const, level: 1 as const }] } : p)) };
    loadState(plant(withOne, 'lastLine'));
    openCardPick();
    selectCard(0);
    pick().querySelector('[data-card-play-now="0"]')!.click();
    expect(pick().words()).toContain(TRAITS.lastLine.blurb);
    expect(pick().querySelector(`[data-card-target="${holder.id}"]`)!.words()).toContain('Last Line I → II');
    const other = getState().squad.find((p) => p.id !== holder.id)!;
    expect(pick().querySelector(`[data-card-target="${other.id}"]`)!.words()).toContain('Last Line new → I');
    const suited = pick().querySelectorAll('[data-card-suited]');
    expect(suited.length).toBe(getState().squad.filter((p) => ['fullback', 'winger'].includes(p.position)).length);
    expect(suited.every((n) => n.words().includes('suits'))).toBe(true);
    closeModal();
    // Held at I, the next copy is Level II: he would go from I to III, a new man to II.
    loadState(plant(taken(takeCard(plant(withOne, 'lastLine'), 0)), 'lastLine'));
    openCardPick();
    selectCard(0);
    pick().querySelector('[data-card-play-now="0"]')!.click();
    expect(pick().querySelector(`[data-card-target="${holder.id}"]`)!.words()).toContain('Last Line I → III');
    expect(pick().querySelector(`[data-card-target="${other.id}"]`)!.words()).toContain('Last Line new → II');
  });

  it('shows the same facts on a held card in Cards', async () => {
    loadState(plant(await rich(), 'analyst'));
    openCardPick();
    selectCard(0);
    pick().querySelector('[data-card-choice="0"]')!.click();
    closeModal();
    openCardHand();
    const held = body().querySelector('[data-hand-card="analyst"]')!.words();
    expect(held).toContain(STAFF.analyst.blurb);
    expect(held).toContain('Saves the $12,000 fee');
  });
});

it('prints the recovery hold limit beside Take but keeps Play now available', async () => {
  const base = await fresh();
  const playerId = base.squad[0]!.id;
  loadState({ ...base, cardWeek: { ...base.cardWeek!, weeklyFatigue: { [playerId]: 55 } } });
  for (let i = 0; i < 2; i++) {
    loadState(plant(getState(), 'iceBaths'));
    expect(chooseCard(0).ok).toBe(true);
  }
  loadState(plant(getState(), 'iceBaths'));
  openCardPick();
  const face = pick().querySelector('.nrl-card-face')!;
  expect(face.words()).toContain('You can hold 2 recovery cards. Play one first.');
  expect(face.words()).not.toContain('Level I');
  selectCard(0);
  expect(pick().querySelector('[data-card-choice="0"]')!.disabled).toBe(true);
  const play = pick().querySelector('[data-card-play-now="0"]')!;
  expect(play.disabled).toBe(false);
  play.click();
  expect(getState().cardWeek!.hand).toHaveLength(2);
  expect(getState().cardWeek!.weeklyFatigue[playerId]).toBe(25);
});

it('shows a refused player on the pitch and keeps the card until a target is confirmed', async () => {
  const base = await fresh();
  const tired = base.lineup.starters[0]!;
  const rested = base.lineup.starters[1]!;
  loadState(plant({ ...base, cardWeek: { ...base.cardWeek!, weeklyFatigue: { [tired]: 70 } } }, 'fatigueWipe'));
  openCardPick();
  selectCard(0);
  pick().querySelector('[data-card-play-now="0"]')!.click();
  const confirm = pick().querySelector('[data-card-confirm]')!;
  expect(confirm.disabled).toBe(true);
  const refused = pick().querySelector(`[data-card-target-refused="${rested}"]`)!;
  expect(refused.getAttribute('aria-disabled')).toBe('true');
  expect(refused.words()).toContain('Choose a squad player carrying fatigue.');
  pick().querySelector(`[data-card-target="${tired}"]`)!.click();
  expect(confirm.disabled).toBe(false);
  expect(confirm.textContent).toContain(getState().squad.find(p => p.id === tired)!.name);
  expect(getState().cardWeek!.weeklyFatigue[tired]).toBe(70);
  pick().querySelector('[data-card-back]')!.click();
  expect(getState().cardWeek!.weeklyFatigue[tired]).toBe(70);
  expect(pick().querySelector('[data-card-select="0"]')!.getAttribute('aria-pressed')).toBe('true');
});

it('quotes a player card against the real signing result and charges only on confirmation', async () => {
  stubLocalStorage();
  const base = await fresh();
  const waiting = plant({ ...base, money: 1_000_000 }, 'propSigning');
  const card = waiting.cardWeek!.offers[0]!.cards[0]!;
  if (card.kind !== 'player') throw new Error('Expected a player card');
  const replaced = waiting.squad.find(p => !waiting.lineup.starters.includes(p.id))!;
  Object.assign(card, { replacesId: replaced.id, replacesName: replaced.name });
  const expected = playPickCard(waiting, 0);
  if (typeof expected === 'string') throw new Error(expected);
  const release = expected.money.find(m => m.reason === `release:${replaced.id}`)!;
  loadState(waiting);
  openCardPick();
  selectCard(0);
  pick().querySelector('[data-card-play-now="0"]')!.click();
  const signing = pick().querySelector('[data-card-signing]')!;
  const joined = expected.joined!;
  expect(signing.words()).toContain(`Replaces ${replaced.name}`);
  expect(signing.words()).toContain(`Release payout ${fmtMoney(-release.amount)}`);
  expect(signing.words()).toContain(`${fmtMoney(waiting.money)} → ${fmtMoney(expected.state.money)}`);
  expect(signing.words()).toContain(`${fmtMoney(joined.deal!.salary)} a year`);
  expect(signing.words()).toContain(`${joined.contractWeeks} weeks · rest of season`);
  expect(signing.words()).toContain('goes straight into the nine at prop');
  expect(getState().squad).toEqual(waiting.squad);
  expect(getState().money).toBe(waiting.money);
  pick().querySelector('[data-card-confirm]')!.click();
  expect(getState().money).toBe(expected.state.money);
  expect(getState().lineup).toEqual(expected.state.lineup);
  expect(getState().squad).toEqual(expected.state.squad);
});

it.each([
  ['propSigning', [49, 50, 50, 50], 'common', false, '$8k', '$8,000'],
  ['rare-signing:prop', [82, 82, 82, 82], 'gold', true, '$16k', '$16,000'],
  ['starHalfback', [71, 72, 72, 72], 'rare', false, '$24k', '$24,000'],
] as const)('shows the %s draw fee and the player’s star tier before play',
async (id, stats, tier, fiveStar, shortPrice, price) => {
  const base = await prepareLeagueCareer({ clubName: 'Card FC', seed: 103, cardWeek: true });
  const state = plant({ ...base, capAccount: { ...base.capAccount, tier: 'premier' } }, id);
  const card = state.cardWeek!.offers[0]!.cards[0]!;
  if (card.kind !== 'player') throw new Error('Expected a player card');
  shownStats(card.player.position).forEach((stat, index) => { card.player.stats[stat] = stats[index]!; });
  const view = cardOfferView(state).cards[0]!;
  loadState(state);
  openCardPick();
  const face = pick().querySelector('.nrl-cardpart-face')!;
  expect(face.querySelector('.nrl-cardpart-title')!.textContent).toBe(view.player!.name);
  expect(face.getAttribute('data-tier')).toBe(tier);
  expect(face.getAttribute('data-five-star') !== null).toBe(fiveStar);
  expect(face.querySelector('.nrl-cardpart-price')!.textContent).toBe(shortPrice);
  expect(face.getAttribute('aria-label')).toBe(`Player, ${tierWord[tier]}, ${view.title}, ${price}`);
});

it('names the player being released and shows the combined total once on the face', async () => {
  const state = plant(await prepareLeagueCareer({ clubName: 'Card FC', seed: 37, cardWeek: true }), 'propSigning');
  const card = state.cardWeek!.offers[0]!.cards[0]!;
  if (card.kind !== 'player') throw new Error('Expected a player card');
  const target = state.squad[0]!;
  Object.assign(card, { replacesId: target.id, replacesName: target.name });
  const release = releasedState(state, target.id);
  if (!('state' in release)) throw new Error(release.message);
  const price = fmtMoney(8_000 + release.terms.payout);
  loadState(state);
  openCardPick();
  const face = pick().querySelector('.nrl-cardpart-face')!;
  expect(face.querySelector('.nrl-cardpart-price')!.children[0]!.getAttribute('aria-label')).toBe(price);
  expect(face.querySelectorAll('.nrl-cardpart-pill').map(pill => pill.textContent)).toContain(`Replaces ${target.name}`);
  expect(face.getAttribute('aria-label')).toContain(price);
});
