import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, getState, newCardWeek } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { GEAR, GEAR_SOURCE_TEXT } from '../../src/data/gear';
import { applyGear, grantClubGear, grantGear, previewGear } from '../../src/systems/gear';
import { gearPrizeText, gearReviewCopy, gearSourceText } from '../../src/ui/gearCopy';
import { CLUB_PAGES, guidePageForCareer } from '../../src/ui/guide/pages';
import { leagueCareer } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

describe('gear on screen', () => {
  it('lists the source of every Kit Bag item', () => {
    expect(GEAR.map(item => gearSourceText(item))).toEqual([
      GEAR_SOURCE_TEXT.openCupTie, GEAR_SOURCE_TEXT.breakTheLine, GEAR_SOURCE_TEXT.micksInvitational,
      GEAR_SOURCE_TEXT.longInjury, GEAR_SOURCE_TEXT.leagueTitle, 'Sign Studs & Duds Sports',
      'Sign Crackin\' Backs Physio', 'The Show and Tell mission comes back',
      'Finish first on the regular-season League ladder', "Kev's Specialist Session comes back", 'Win the Open Cup',
    ]);
  });

  it('shows the name and effect while the prize is available in this career', async () => {
    await leagueCareer();
    const state = getState();
    const cardWeek = { ...state, cardWeek: newCardWeek(state.rngSeed) };
    const offer = (s: typeof state) => gearPrizeText(s, 'quietMouthguard', 'Win the contest');
    expect(offer(state)).toBe("Win the contest to earn The Quiet Mouthguard. A ban on the wearer is one week shorter. A one-week ban doesn't stick.");
    expect(offer(grantClubGear(state, 'quietMouthguard'))).toBeNull();
    expect(offer(cardWeek)).toBeNull();
    expect(grantClubGear(cardWeek, 'quietMouthguard')).toBe(cardWeek);
  });

  it('shows the current item, both legs of a swap and when each starts working', async () => {
    await leagueCareer();
    let state = grantGear(getState(), 'nogginBucket', 'openCupTie').state;
    state = grantGear(state, 'whiteBoots', 'micksInvitational').state;
    const [first, second] = state.squad;
    const preview = (id: 'nogginBucket' | 'whiteBoots', to: string | null) => {
      const result = previewGear(state, id, to);
      if (!result.ok) throw new Error(result.message);
      return result.preview;
    };
    state = applyGear(state, preview('nogginBucket', first!.id));
    state = applyGear(state, preview('whiteBoots', second!.id));
    expect(gearReviewCopy(preview('nogginBucket', second!.id))).toEqual({
      current: `${second!.name} wears White Boots now.`,
      moves: [
        `The Noggin Bucket · ${first!.name} → ${second!.name}. Works from next week.`,
        `White Boots · ${second!.name} → ${first!.name}. Works from next week.`,
      ],
    });
    expect(gearReviewCopy(preview('nogginBucket', null))).toEqual({
      current: null,
      moves: [`The Noggin Bucket · ${first!.name} → Kit bag. Off straight away.`],
    });
  });

  it('shows the Squad Guide gear section only in club loop careers', async () => {
    const squadPage = CLUB_PAGES.find(page => page.id === 'squad')!;
    const gearSection = (state: ReturnType<typeof getState>) =>
      guidePageForCareer(squadPage, state).sections.find(section => section.heading === 'Gear');
    expect(gearSection(createNewGame('Legacy FC', 1011))).toBeUndefined();
    await leagueCareer();
    const state = getState();
    expect(gearSection(state)?.bullets).toEqual(GEAR.map(item => `${item.name} · ${gearSourceText(item)}`));
    expect(gearSection({ ...state, cardWeek: newCardWeek(state.rngSeed) })).toBeUndefined();
  });
});
