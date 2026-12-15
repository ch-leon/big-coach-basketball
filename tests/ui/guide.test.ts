// tests/ui/guide.test.ts — the Guide's pages (N7, #188). The DOM screen is
// not rendered here (the vitest env is 'node'); the pages are data.
import { describe, it, expect, vi } from 'vitest';
import { GUIDE_PAGES, GUIDE_SCREENS, guidePage, renderGuidePage } from '../../src/ui/guide/guide';
import { CLUB_PAGES, guidePageForCareer, sponsorBullet } from '../../src/ui/guide/pages';
import { NINES_FACTS, NINES_PAGE } from '../../src/ui/guide/nines';
import { NINES } from '../../src/match/league/rules';
import { BIN } from '../../src/match/league/sinbin';
import { DEFAULT_FIELD_LENGTH } from '../../src/labs/fieldLength';
import { GOALS } from '../../src/match/league/goals';
import { PENALTY } from '../../src/match/league/penalties';
import { BENCH } from '../../src/match/league/bench';
import { ATTACK_PRESETS, DEFENCE_PRESETS, PRESET_LABEL } from '../../src/match/league/presets';
import { TACTIC_BLURB } from '../../src/ui/tacticsBlurbs';
import { STAFF, STAFF_ROLES } from '../../src/systems/staff';
import { BOARD, DIFFICULTY, ECON, ON_FIELD, PRIZE, PROGRESSION, SET_TACKLES } from '../../src/config';
import { createNewGame, newCardWeek, setState } from '../../src/core/state';
import { FACILITY_CATALOG, upgradeCost } from '../../src/data/facility';
import { FINANCE_TIERS, GRANDSTAND_PURCHASE_PRICES, matchCashQuote, releasePayoutQuote, signingFeeQuote, STAFF_APPOINTMENT_PRICES } from '../../src/data/financeRules';
import { weeklyIncome } from '../../src/systems/economy';
import { fmtMoney } from '../../src/utils/money';
import { IN_GOAL } from '../../src/match/core/field';
import { bonusZoneSvg, zonePictureGeometry } from '../../src/ui/guide/zonePicture';
import { stubDocument, type StubNode } from './stubDom';

describe('GUIDE_PAGES', () => {
  it('is the club pages then How Nines works, each with an id, a title and something to read', () => {
    expect(GUIDE_PAGES.map((p) => p.id)).toEqual(['week', 'money', 'squad', 'tactics', 'events', 'ladder', 'grounds', 'nines']);
    expect(GUIDE_PAGES.length).toBe(CLUB_PAGES.length + 1);
    expect(GUIDE_PAGES[GUIDE_PAGES.length - 1]).toBe(NINES_PAGE);
    expect(new Set(GUIDE_PAGES.map((p) => p.id)).size).toBe(GUIDE_PAGES.length);
    for (const p of GUIDE_PAGES) {
      expect(p.title.length).toBeGreaterThan(0);
      expect(p.short.length).toBeGreaterThan(0);
      expect(p.sections.length).toBeGreaterThan(0);
      for (const s of p.sections) {
        expect((s.text?.length ?? 0) + (s.bullets?.join('').length ?? 0)).toBeGreaterThan(20);
      }
    }
  });

  it('the Tactics page (N11) names every preset in its chip words and quotes the training focus', () => {
    const tactics = GUIDE_PAGES.find((p) => p.id === 'tactics')!;
    const text = tactics.sections.flatMap((s) => [s.text ?? '', ...(s.bullets ?? [])]).join(' ');
    for (const p of [...ATTACK_PRESETS, ...DEFENCE_PRESETS]) expect(text).toContain(`${PRESET_LABEL[p]}: ${TACTIC_BLURB[p]}`);
    expect(text).toContain('When points are spent automatically');
    expect(text).toContain('Balanced spends each point on the rating with the most room');
    expect(text).toContain('On Matchday ▸ Lineup, open Roles to choose a starter as Captain or Goal-kicker.');
  });

  it('explains XP and stat points on the Squad page and facility XP on Grounds', () => {
    const pageText = (id: string) => guidePage(id).sections.flatMap((s) => [s.text ?? '', ...(s.bullets ?? [])]).join(' ');
    const squad = pageText('squad');
    expect(squad).toContain(`Every ${PROGRESSION.XP_PER_LEVEL} XP raises the player’s level and earns ${PROGRESSION.POINTS_PER_LEVEL} stat point`);
    expect(squad).toContain('Spend points myself');
    expect(pageText('grounds')).toContain(`combined cap of +${PROGRESSION.FACILITY_XP_CAP * 100}%`);
  });

  it('the Ladder page quotes golden point from the rule', () => {
    const ladder = GUIDE_PAGES.find((p) => p.id === 'ladder')!;
    const text = ladder.sections.flatMap((s) => [s.text ?? '', ...(s.bullets ?? [])]).join(' ');
    expect(text).toContain(`golden point: ${NINES.goldenPointMinutes} more minutes`);
  });

  it('teaches the League season, not the retired Classic one (#819)', () => {
    const page = (id: string): string => GUIDE_PAGES.find((p) => p.id === id)!.sections
      .flatMap((s) => [s.text ?? '', ...(s.bullets ?? [])]).join(' ');
    const ladder = page('ladder');
    expect(ladder).toContain('Local League: 8 clubs play 14 rounds');
    expect(ladder).toContain('The top 4 play the finals');
    expect(ladder).not.toMatch(/top eight|quarter final|1 v 8/);
    expect(ladder).toContain('an old Classic save is no longer loadable');
    expect(ladder).not.toMatch(/deleted/);
    expect(ladder).not.toMatch(/exported/);
    const week = page('week');
    expect(week).toContain('14 league rounds, then finals for the top 4');
    expect(week).not.toMatch(/make the eight|Older careers keep/);
  });

  it('falls back to the first page for an unknown id', () => {
    expect(guidePage('nines').id).toBe('nines');
    expect(guidePage('nope').id).toBe('week');
    expect(guidePage(undefined).id).toBe('week');
  });
});

describe('the Money page stays true to the economy', () => {
  const money = CLUB_PAGES.find((p) => p.id === 'money')!;
  const text = money.sections.map((s) => `${s.text ?? ''} ${s.bullets?.join(' ') ?? ''}`).join(' ');
  const dollars = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

  it('quotes the cash that leaves the bank, not a weekly wage bill', () => {
    expect(text).toContain('A signing fee');
    expect(text).toContain('Releasing a player');
    expect(text).toContain('A renewal costs no cash');
    expect(text).not.toContain('Wages every week');
    expect(text).not.toContain('Running costs');
    expect(text).not.toContain('turns amber');
    expect(text).toContain('The balance at the left of the dock is the cash in the bank');
  });

  it('quotes fixed match income rather than ticket multiplication', () => {
    expect(text).toContain('Local $8,000');
    expect(text).toContain('not an extra ticket payment');
  });

  it('quotes the finals prize money, the board\'s grant, the fire-sale floor and its morale hit (N12.7)', () => {
    expect(text).toContain(`Finals prize money at the rollover: ${dollars(PRIZE.PER_FINALS_WEEK)} for every finals week played, `
      + `${dollars(PRIZE.GRAND_FINAL)} more for a grand final and ${dollars(PRIZE.PREMIERSHIP)} for the premiership.`);
    expect(text).toContain(`The board pays ${dollars(BOARD.GRANT_PER_MET)} for every objective met`);
    expect(text).toContain(`Easy pays ${Math.round(DIFFICULTY.easy.prize * 100)}% of that and Hard ${Math.round(DIFFICULTY.hard.prize * 100)}%`);
    expect(text).toContain(`Easy ${Math.round(DIFFICULTY.easy.prize * 100)}%, Hard ${Math.round(DIFFICULTY.hard.prize * 100)}%`);
    expect(text).toContain('a negative balance does not sell a player');
    expect(text).toContain('Salaries sit on the cap');
    const all = CLUB_PAGES.flatMap((p) => p.sections.map((s) => `${s.text ?? ''} ${s.bullets?.join(' ') ?? ''}`)).join(' ');
    expect(all).toContain(`Each one met pays ${dollars(BOARD.GRANT_PER_MET)} and +${BOARD.REP_PER_MET * 30} supporters.`);
    expect(all).toContain(`the week the balance passes the -${dollars(-ECON.FORCED_SALE_FLOOR)} floor`);
  });
});

describe('How Nines works stays true to the live sim', () => {
  // The page is a data file owned by the match session (src/ui/guide/nines.ts).
  // When one of these fails, the rules moved: update NINES_FACTS and the text.
  it('quotes the rule constants', () => {
    expect(NINES_FACTS.aSide).toBe(ON_FIELD);
    expect(NINES_FACTS.halfMinutes).toBe(NINES.halfMinutes);
    expect(NINES_FACTS.tackles).toBe(SET_TACKLES);
    expect(NINES_FACTS.tryPoints).toBe(NINES.tryPoints);
    expect(NINES_FACTS.bonusTryPoints).toBe(NINES.bonusTryPoints);
    expect(NINES_FACTS.conversionPoints).toBe(NINES.conversionPoints);
    expect(NINES_FACTS.fieldGoalPoints).toBe(NINES.fieldGoalPoints);
    expect(NINES_FACTS.penaltyGoalPoints).toBe(PENALTY.goalPoints);
    expect(NINES_FACTS.benchSize).toBe(BENCH.size);
    expect(NINES_FACTS.fieldGoalLastS).toBe(GOALS.fieldGoalLastS);
    expect(NINES_FACTS.fieldGoalRangeM).toBe(GOALS.fieldGoalRangeM);
    expect(NINES_FACTS.halfTimeLegsBack).toBe(NINES.halfTimeLegsBack);
    expect(NINES_FACTS.sinBinMinutes).toBe(BIN.minutes);
    expect(NINES_FACTS.goldenPointMinutes).toBe(NINES.goldenPointMinutes);
    expect(NINES_FACTS.postGapM).toBe(2 * GOALS.halfPosts);
    expect(NINES_FACTS.inGoalM).toBe(IN_GOAL);
    expect(NINES_FACTS.fieldM).toBe(DEFAULT_FIELD_LENGTH);
  });

  it('puts the numbers in the text', () => {
    const text = NINES_PAGE.sections.map((s) => `${s.text ?? ''} ${s.bullets?.join(' ') ?? ''}`).join(' ');
    expect(text).toContain(`${NINES_FACTS.aSide} a side`);
    expect(text).toContain(`two halves of ${NINES_FACTS.halfMinutes} minutes`);
    expect(text).toContain(`A set is ${NINES_FACTS.tackles} tackles`);
    expect(text).toContain(`A try is ${NINES_FACTS.tryPoints} points`);
    expect(text).toContain(`it is ${NINES_FACTS.bonusTryPoints}`);
    expect(text).toContain(`bench of ${NINES_FACTS.benchSize}`);
  });
});

describe('the Money page says the real numbers (N12)', () => {
  const bullets = (pageId: string): string => CLUB_PAGES.find((p) => p.id === pageId)!.sections.map((s) => s.bullets?.join(' ') ?? '').join(' ');
  const board = (level: 1 | 2 | 3) => [{ id: 'sb', defId: 'sponsorBoard' as const, level, x: 0, y: 0 }];

  it('the Sponsor Board line states the rule, then what one pays at the club\'s reputation', () => {
    expect(sponsorBullet(null)).toBe('A Sponsor Board pays 3% / 9% / 18% of match base at levels 1 / 2 / 3 on played non-trial matches. A new one would pay $540 per eligible match. No income while idle.');
    expect(sponsorBullet({ reputation: 60, facilities: [] })).toContain('A new one would pay $540 per eligible match.');
    expect(sponsorBullet({ reputation: 80, facilities: board(3) })).toContain('Yours (level 3) pays $3,240 per eligible match.');
  });

  it('is worked out each time the page is shown, for the club in play', () => {
    createNewGame('Guide FC', 4);
    expect(bullets('money')).toContain('A new one would pay $540 per eligible match');
    setState({ reputation: 100, facilities: board(1) });
    expect(bullets('money')).toContain('Yours (level 1) pays $540 per eligible match.');
    expect(bullets('money')).not.toContain('$3,000');
  });

  it('quotes the signing fee and the pool\'s level', () => {
    expect(bullets('money')).toContain('difficulty does not scale');
    expect(bullets('squad')).toContain('about 52 overall');
  });
});

// N14 (#263): each page links to the screen it describes.

describe('Guide links', () => {
  it('Money opens Finance and Tactics opens Lineup; every link names a screen', () => {
    expect(guidePage('money').screen).toBe('finance');
    expect(guidePage('tactics').screen).toBe('lineup');
    expect(GUIDE_PAGES.filter((p) => p.screen).map((p) => [p.id, p.screen])).toEqual([
      ['money', 'finance'], ['squad', 'squad'], ['tactics', 'lineup'], ['events', 'news'], ['ladder', 'ladder'], ['grounds', 'build'],
    ]);
    for (const p of GUIDE_PAGES) if (p.screen) expect(GUIDE_SCREENS[p.screen].label).toMatch(/^Open /);
  });
});

describe('the Squad page stays true to the cascade (N14.3)', () => {
  const squad = CLUB_PAGES.find((p) => p.id === 'squad')!;
  const text = squad.sections.map((s) => `${s.text ?? ''} ${s.bullets?.join(' ') ?? ''}`).join(' ');

  it('says the board does not lend, and quotes the call-up', () => {
    expect(text).toContain('The board does not lend');
    expect(text).not.toContain('finished solvent');
    expect(text).toContain('There is no minimum squad');
    expect(text).not.toContain('Emergency scholarships fill');
    expect(text).toContain('injuries and bans do not create replacements');
    expect(text).toContain('Sell previews a real buying club');
    expect(text).toContain('it does not replace the people already in the world');
    expect(text).not.toContain('There is no buyer for a sale yet');
  });
});

describe('the Squad page\'s Staff section stays true to the hires (N14.5)', () => {
  const squad = CLUB_PAGES.find((p) => p.id === 'squad')!;
  const text = squad.sections.map((s) => `${s.text ?? ''} ${s.bullets?.join(' ') ?? ''}`).join(' ');

  it('quotes each role\'s one-off appointment price', () => {
    for (const role of STAFF_ROLES) {
      expect(text).toContain(`${STAFF[role].title} (${fmtMoney(STAFF_APPOINTMENT_PRICES[role])} upfront)`);
    }
  });

  it('quotes the Welfare Manager\'s cut on a new agreement', () => {
    expect(text).toContain('takes 3% off a new agreement');
  });
});

// Nines (#77): the page shows the bonus zone, drawn to the rule's measurements.
describe('the bonus zone picture', () => {
  it('sits on the Nines page under its own heading', () => {
    const sec = NINES_PAGE.sections.find((x) => x.figure === 'bonus-zone');
    expect(sec?.heading).toBe('The bonus zone');
    expect(sec?.text).toContain(`${NINES_FACTS.postGapM} m wide and ${NINES_FACTS.inGoalM} m deep`);
  });

  it('draws the zone as wide as the posts are apart and as deep as the in-goal, at one scale', () => {
    const g = zonePictureGeometry();
    expect(g.zone.y).toBe(g.deadBallY);
    expect(g.zone.y + g.zone.h).toBe(g.tryLineY);
    expect(g.zone.w / g.zone.h).toBeCloseTo(NINES_FACTS.postGapM / NINES_FACTS.inGoalM);
    const svg = bonusZoneSvg();
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain(`width="${g.zone.w}" height="${g.zone.h}"`);
    expect(svg).toContain('stroke-dasharray');
    expect(svg).toContain(`>${NINES_FACTS.bonusTryPoints}</text>`);
  });
});

describe('League career guide pages (#836)', () => {
  it('explains rival recruiting at the start of a new League season', async () => {
    const { prepareLeagueCareer } = await import('../../src/systems/leagueCareerSetup');
    const state = await prepareLeagueCareer({ clubName: 'Guide FC', seed: 575 });
    const ladder = guidePageForCareer(CLUB_PAGES.find(p => p.id === 'ladder')!, state);
    const text = ladder.sections.find(section => section.heading === 'Rivals')?.text;
    expect(text).toContain('At the start of a new season');
    expect(text).toContain('can sign free agents');
    expect(text).toContain('cash and salary-cap room');
    expect(text).not.toMatch(/\bnews\b/i);
  });

  it('explains Common, Rare and Gold only in Card week careers', async () => {
    const { prepareLeagueCareer } = await import('../../src/systems/leagueCareerSetup');
    const state = await prepareLeagueCareer({ clubName: 'Guide FC', seed: 575 });
    const week = CLUB_PAGES.find(page => page.id === 'week')!;
    const cardSection = (sections: typeof week.sections) => sections.find(section => section.heading === 'Card week');
    expect(cardSection(guidePageForCareer(week, state).sections)).toBeUndefined();
    const text = cardSection(guidePageForCareer(week, { ...state, cardWeek: newCardWeek(575) }).sections)?.text;
    expect(text).toContain('Common, Rare or Gold');
    expect(text).not.toMatch(/\bgrey\b/i);
  });

  it('quotes what a title pays in supporters, in the top league and below it (#833)', async () => {
    const { prepareLeagueCareer } = await import('../../src/systems/leagueCareerSetup');
    const { leagueTitleReputation } = await import('../../src/systems/leagueCareer');
    const { supporterChangeText, signedSupporters } = await import('../../src/systems/supporters');
    const state = await prepareLeagueCareer({ clubName: 'Guide FC', seed: 575 });
    const world = state.competitions!.world!;
    const [local, championship] = [...world.divisions].sort((a, b) => a.rank - b.rank).map(d => d.id) as [string, string];
    const access = [{ leagueId: local }, { leagueId: championship }];
    const full = leagueTitleReputation(world, access, championship);
    const lower = leagueTitleReputation(world, access, local);
    expect([supporterChangeText(full), supporterChangeText(lower)]).toEqual(['+450 supporters', '+210 supporters']);
    const ladder = CLUB_PAGES.find(p => p.id === 'ladder')!;
    const text = (page: typeof ladder) => page.sections.flatMap(s => [s.text ?? '', ...(s.bullets ?? [])]).join(' ');
    expect(text(ladder)).toContain(`is worth ${supporterChangeText(full)}; a title in a league below your highest unlocked one is worth ${signedSupporters(lower)}.`);
    const career = text(guidePageForCareer(ladder, state));
    expect(career).toContain(`A title in a league below your highest unlocked one is worth ${supporterChangeText(lower)}, not the usual ${signedSupporters(full)}.`);
    expect(`${text(ladder)} ${career}`).not.toMatch(/worth half/);
  });

  it('says story cards run in a League career', async () => {
    const { prepareLeagueCareer } = await import('../../src/systems/leagueCareerSetup');
    const state = await prepareLeagueCareer({ clubName: 'Guide FC', seed: 575 });
    const events = guidePageForCareer(CLUB_PAGES.find(p => p.id === 'events')!, state);
    const text = events.sections.map(x => [x.heading, x.text, ...(x.bullets ?? [])].join(' ')).join(' ');
    expect(text).not.toContain('not enabled');
    expect(text).toContain('In a League career');
    expect(text).toContain('Skills Camp');
  });

  it('renders League match income and facility prices from the finance rules', async () => {
    const { prepareLeagueCareer } = await import('../../src/systems/leagueCareerSetup');
    const state = await prepareLeagueCareer({ clubName: 'Guide FC', seed: 575 });
    stubDocument();
    const words = (id: string) => {
      const page = guidePageForCareer(CLUB_PAGES.find(p => p.id === id)!, state);
      return (renderGuidePage(page) as unknown as StubNode).words();
    };
    try {
      const money = words('money');
      const grounds = words('grounds');
      const matchBase = FINANCE_TIERS.local.matchBase;
      const quote = { matchBase, kind: 'played', venue: 'home', result: 'loss' } as const;
      const rate = (amount: number) => `${amount / matchBase * 100}%`;
      const home = matchCashQuote(quote).home;
      const levels = [1, 2, 3] as const;
      const sponsor = levels.map(sponsorLevel => rate(matchCashQuote({ ...quote, sponsorLevel }).sponsor)).join(' / ');
      const grandstand = levels.map(grandstandLevel => rate(matchCashQuote({ ...quote, grandstandLevel }).home - home)).join(' / ');
      for (const [tier, { matchBase }] of Object.entries(FINANCE_TIERS)) {
        expect(money).toContain(`${tier[0]!.toUpperCase()}${tier.slice(1)} ${fmtMoney(matchBase)}`);
      }
      expect(money).toContain(`Home venue income adds ${rate(home)} of that base, plus ${grandstand}`);
      expect(money).toContain(`Wins add ${rate(matchCashQuote({ ...quote, result: 'win' }).performance)}`);
      expect(money).toContain(`draws add ${rate(matchCashQuote({ ...quote, result: 'draw' }).performance)}`);
      expect(money).toContain(`Trials pay ${rate(matchCashQuote({ ...quote, kind: 'trial' }).base)} of the base only`);
      expect(money).toContain(`A Sponsor Board pays ${sponsor}`);
      expect(money).toContain(`A new one would pay ${fmtMoney(matchCashQuote({ ...quote, sponsorLevel: 1 }).sponsor)} per eligible match`);
      expect(weeklyIncome(state)).toBe(0);
      expect(money).toContain('Byes, unplayed fixtures and idle weeks earn nothing');
      expect(money).toContain('First League titles pay $40,000 in Local, $50,000 in Championship and $75,000 in Premier League');
      expect(money).toContain('A title the club has already won pays 25%');
      expect(money).toContain('A title below one the club has already won pays 50%');
      expect(money).not.toContain('pays no cash');
      expect(money).not.toMatch(/finals prize money at the rollover|Easy pays|Hard pays|\bpays? [^.!?]* (?:a|per) week\b/i);

      for (const def of Object.values(FACILITY_CATALOG)) {
        if (def.id === 'grandstand') continue;
        expect(grounds).toContain(`${def.name.replace("'", '’')} (${fmtMoney(def.cost)}`);
      }
      const [build, upgrade2, upgrade3] = GRANDSTAND_PURCHASE_PRICES.map(fmtMoney);
      expect(grounds).toContain(`Grandstand (one only): build for ${build}, then upgrade for ${upgrade2} and ${upgrade3}`);
      expect(levels.map(level => upgradeCost(FACILITY_CATALOG.grandstand, level))).toEqual([...GRANDSTAND_PURCHASE_PRICES]);
      expect(grounds).toContain(`adds ${grandstand} of the base at played home matches`);
      expect(grounds).toContain(`Sponsor Board (${fmtMoney(FACILITY_CATALOG.sponsorBoard.cost)}, one only): ${sponsor}`);
      expect(grounds).not.toContain('a reputation point');

      expect(signingFeeQuote(matchBase, false)).toBe(matchBase);
      expect(signingFeeQuote(matchBase, true)).toBe(matchBase / 4);
      expect(releasePayoutQuote(matchBase, 2)).toBe(matchBase * 2 / 4);
      const scoutDiscount = rate(matchBase - signingFeeQuote(matchBase, false, 1));
      expect(money).toContain('one year’s wage up front, or a quarter of that for an Academy prospect');
      expect(money).toContain('a quarter of the salary still to run, and never more than one year’s salary');
      expect(money).toContain(`A Scout Office takes ${scoutDiscount} off the fee per level`);
      expect(grounds).toContain(`signing fees ${scoutDiscount} cheaper per level`);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
