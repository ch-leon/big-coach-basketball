// src/ui/guide/pages.ts — the Guide's club-side pages (N7, GitHub #188).
//
// Short pages a phone can read between weeks: what a week does, where the
// money comes from and goes, the squad and its contracts, event cards, the
// ladder and finals, and the grounds. Plain data; the numbers are the game's
// (config.ts, data/facility.ts, the systems) and a test keeps the ones most
// likely to move in step. "How Nines works" is its own file, nines.ts, so the
// match session can update it alone. No Phaser, no DOM.

import { GEAR, gearDef } from '../../data/gear';
import { gearSourceText } from '../gearCopy';
import { ATTACK_PRESETS, DEFENCE_PRESETS, PRESET_LABEL } from '../../match/league/presets';
import { NINES } from '../../match/league/rules';
import { TACTIC_BLURB } from '../tacticsBlurbs';
import { getState, type GameState } from '../../core/state';
import { fmtMoney } from '../../utils/money';
import { BOARD, DIFFICULTY, ECON, GROUNDS, LEAGUE, PRIZE, PROGRESSION } from '../../config';
import { activePack } from '../../content';
import { AU_CAREER_PROFILE } from '../../content/career/au';
import { INITIAL_CALENDAR, INITIAL_TRIAL_SLOTS } from '../../content/career/calendar';
import { inlineIqStat } from '../../content/pack';
import { ATTACK_COACHES, ATTACK_SPECIALITIES, STAFF } from '../../systems/staff';
import { playsOfFamily } from '../../data/plays';
import { PLAYS } from '../../match/league/plays';
import { sponsorReturn } from '../../systems/economy';
import { matchIncomeTier } from '../../systems/matchIncome';
import { leagueSeasonView } from '../../systems/leagueSeasonView';
import { officeUnlockLine } from '../coachCallsText';
import { LEAGUE_TITLE_CASH } from '../../data/leagueCareer';
import { CURRENCY_LABEL, CURRENCY_ROLE, FACILITY_CATALOG, type FacilityDefId } from '../../data/facility';
import { drillsFor } from '../../data/drills';
import { clubLoopOn, SUPPORTERS_PER_SNAG } from '../../systems/clubLoop';
import { OUTREACH_DAY_IDS, OUTREACH_DAYS, OUTREACH_GAP_SLOTS, OUTREACH_REST_SLOTS, SUPPORTERS_TOP } from '../../data/outreach';
import { SUPPORTER_MILESTONES } from '../../data/supporters';
import { LUNCH_SPONSOR_IDS, SIGN_SPACES, SPONSOR_IDS, SPONSOR_QUESTS, SPONSORS, type SponsorDef } from '../../data/sponsors';
import { sponsorPerkText } from '../screens/sponsors';
import { outreachLockText } from '../../systems/outreach';
import { fmtSupporters, signedSupporters, supporterChangeText, supporterDelta, supportersText } from '../../systems/supporters';
import { REP_BASELINE, REP_DECAY, REP_FINALS_WIN, REP_GRAND_FINAL_LOSS } from '../../systems/league';
import { LOWER_LEAGUE_TITLE_REP_BONUS, PREMIERSHIP_REP_BONUS } from '../../systems/fixtures';
import { REFRESH_NEW_FACES, REFRESH_PRICE_STEP } from '../../systems/recruitRefresh';
import { MISSION_OFFER_RULES, MISSIONS } from '../../data/missions';
import { FINANCE_TIERS, GRANDSTAND_PURCHASE_PRICES, matchCashQuote, STAFF_APPOINTMENT_PRICES } from '../../data/financeRules';

const percent = (x: number): string => `${Math.round(x * 100)}%`;
const titleCashRule = `First League titles pay ${fmtMoney(LEAGUE_TITLE_CASH[0]!)} in Local, ${fmtMoney(LEAGUE_TITLE_CASH[1]!)} in Championship and ${fmtMoney(LEAGUE_TITLE_CASH[2]!)} in Premier League. A title the club has already won pays 25%. A title below one the club has already won pays 50%.`;

const matchRates = { matchBase: 100, kind: 'played', venue: 'home', result: 'loss' } as const;
const homeRate = matchCashQuote(matchRates).home;
const sponsorRates = ([1, 2, 3] as const).map(sponsorLevel => `${matchCashQuote({ ...matchRates, sponsorLevel }).sponsor}%`).join(' / ');
const grandstandRates = ([1, 2, 3] as const).map(grandstandLevel => `${matchCashQuote({ ...matchRates, grandstandLevel }).home - homeRate}%`).join(' / ');
const facilityFees = `Moving costs ${percent(GROUNDS.MOVE_FEE_RATE)} of the build price. Demolishing refunds ${percent(GROUNDS.DEMOLISH_REFUND_RATE)} of what you paid to build and upgrade.`;
/** A facility's build price, read from the catalog so the guide cannot drift from it (#836). */
const price = (id: FacilityDefId): string => fmtMoney(FACILITY_CATALOG[id].cost);
const seats = (level: 1 | 2 | 3): string => ECON.CAPACITY[level]!.toLocaleString('en-AU');
/** The `footyIQ` stat as the content pack names it (#361): "Footy IQ", and "footy IQ" mid-sentence. */
const IQ = activePack().vocab.iqStat;
const IQ_INLINE = inlineIqStat(activePack());

/** The club the page is read for; null before a game is loaded (the Guide's text then quotes a new club). */
function clubNow(): GameState | null {
  try {
    return getState();
  } catch {
    return null;
  }
}

/**
 * The Money page's Sponsor Board line (N12): the rule, then what the club's own
 * board pays at its current sporting tier (or what a new one would). Worked
 * out each time the page is shown using the same basis as match income.
 */
export function sponsorBullet(club: GameState | (Pick<GameState, 'reputation' | 'facilities'> & Partial<Pick<GameState, 'capAccount'>>) | null = clubNow()): string {
  const level = (club?.facilities ?? []).reduce((m, f) => (f.defId === 'sponsorBoard' ? Math.max(m, f.level) : m), 0);
  const tier = club && 'clubId' in club ? matchIncomeTier(club) : club?.capAccount?.tier ?? 'premier';
  const amount = fmtMoney(sponsorReturn(level || 1, 0, tier));
  return `A Sponsor Board pays ${sponsorRates} of match base at levels 1 / 2 / 3 on played non-trial matches. ${level ? `Yours (level ${level}) pays` : 'A new one would pay'} ${amount} per eligible match. No income while idle.`;
}

/**
 * The Grounds page's Coach's Office line (N9.6): training XP, morale, and the
 * coach calls it unlocks, with what the club's next level unlocks (from CALLS.unlocks).
 * In the club loop (#965, `loop`) buildings train nothing, so the line starts at morale.
 */
export function coachsOfficeBullet(club: Pick<GameState, 'facilities'> | null = clubNow(), loop = false): string {
  const level = (club?.facilities ?? []).reduce((m, f) => (f.defId === 'coachsOffice' ? Math.max(m, f.level) : m), 0);
  const yours = level > 0 ? `Yours is level ${level}. ` : '';
  return `The Coach’s Office (${price('coachsOffice')}) boosts ${loop ? 'morale' : 'XP and morale'} and unlocks coach calls. Find them under Matchday ▸ Game plan ▸ Coach calls. ${yours}${officeUnlockLine(level)}`;
}

/**
 * The Tactics page's set plays (#326), worded from the catalogue and the
 * staff table so they move with them: the four attack coaches and their
 * appointment fees, what each opens, the three taken in, and what IQ and style do.
 */
export function setPlaysBullets(): string[] {
  const coaches = ATTACK_SPECIALITIES.map((sp) => `${ATTACK_COACHES[sp].short} (${fmtMoney(STAFF_APPOINTMENT_PRICES[sp])} upfront)`).join(', ');
  const families = ATTACK_SPECIALITIES.map((sp) => `${ATTACK_COACHES[sp].short}: ${playsOfFamily(sp).map((p) => p.name).join(', ')}`).join('. ');
  return [
    `Hire one attack coach at a time on Staff & Board: ${coaches}. The Razzle coach needs ${supportersText(PLAYS.razzleRep)} supporters. Each opens a family of plays to buy once on Matchday ▸ Plays ▸ Playbook; plays you buy stay if he goes.`,
    `${families}.`,
    `Take up to ${PLAYS.takeMax} into a match with PLAYS on the Lineup screen. Your half calls them himself when one is on, in your order, from the play-the-ball or a tap restart, at most ${PLAYS.auto.perHalf} a half.`,
    `Each play needs ${IQ_INLINE} from the men who run it; the Playbook shows who falls short. Short of it, a play breaks down more often: mostly a wasted tackle, now and then an intercept.`,
    'A play of your own attack style breaks down less and pays off more when the squad fits the style; some defences read some plays (Slide reads the shifts).',
  ];
}

/** A picture a section can show under its text (guide.ts draws it). */
export type GuideFigure = 'bonus-zone';

export interface GuideSection {
  heading?: string;
  text?: string;
  bullets?: string[];
  figure?: GuideFigure;
  /** A screen the section links to, under its text (guide.ts draws the button). */
  link?: GuideScreen;
}

/** A nav screen a page can link to (N14, #263): guide.ts opens it. */
export type GuideScreen = 'finance' | 'squad' | 'lineup' | 'news' | 'ladder' | 'build' | 'calls' | 'playbook';

export interface GuidePage {
  id: string;
  /** Tab label (short). */
  short: string;
  title: string;
  /** The screen this page describes, opened from a button under the title. */
  screen?: GuideScreen;
  sections: GuideSection[];
}

/** The league every new career starts in (Local: eight clubs, four-team finals). */
const LOCAL = AU_CAREER_PROFILE.divisions.find((d) => d.id === AU_CAREER_PROFILE.startingDivisionId)!;

/** What the Physio Centre, Medical Bay, Academy and Scout Office do besides training: the club loop's lines keep these (#965). */
const PHYSIO_LINE = `injuries heal a week faster. Medical Bay (${price('medicalBay')}): injuries heal faster by its level.`;
const ACADEMY_LINE = `more and better juniors each pre-season. Scout Office (${price('scoutOffice')}): a better free-agent pool and signing fees 10% cheaper per level.`;

export const CLUB_PAGES: readonly GuidePage[] = [
  {
    id: 'week',
    short: 'Your week',
    title: 'Your week',
    sections: [
      {
        text: `A League career’s year is ${INITIAL_CALENDAR.length} calendar weeks: ${INITIAL_TRIAL_SLOTS.length} pre-season trials (try a lineup, earn a small match payment, no ladder points), ${LOCAL.regularRounds} league rounds, then finals for the top ${LOCAL.finalsSize}, with quiet weeks between. Play Week runs one week: training and injuries, income, any scheduled match and the rivals’, the ladder, the free-agent pool (it refreshes every 4 weeks), then an autosave.`,
      },
      {
        heading: 'Career path',
        text: 'Season ▸ Fixtures shows your career path beside the ladder: your current league, leagues you can choose next season and the finals title needed for the next step. Local opens Championship, and Championship opens Premier. Open Cup is optional. Once the regular season ends, your finals sit at the top of the fixtures. After a Series win, the path links to your first win in History.',
        link: 'ladder',
      },
      {
        heading: 'Champions Series',
        text: 'In a League career with Card Week off, win the Premier finals and confirm Premier again to face its strongest rival. Play at home in Week 1, away in Week 3 and at home in Week 4 if a decider is needed. The regular season opens in Week 5. Played Games 1 and 2 earn the usual trial payments in Weeks 1 and 4. Win twice to complete your career and earn a banner in History. Lose and you can qualify again.',
      },
      {
        heading: 'Career score',
        bullets: [
          'Season 5 is par at 10,000 points. Add 1,000 per season earlier or take off 1,000 per season later. A 2–0 sweep adds 50.',
          'Add 50 for each finals title at a new highest league, up to 150. The first Open Cup, Break the Line and Invitational wins add 100, 50 and 100 respectively.',
          'Starting difficulty adds 0 on Easy, 100 on Normal or 200 on Hard. The first Series win locks the score in History and on your save slot.',
          'Keep Playing resumes the same club in Week 4 after a sweep, or Week 5 after a decider. The Week 4 trial payment is still due after a sweep. Back to Title keeps the save ready to continue.',
        ],
      },
      {
        heading: 'Advancing further',
        bullets: [
          'Play Week starts the club fixture when one is scheduled. Once the match is on screen, you can Skip to full time.',
          `A long advance stops early when something needs you: nobody fit to play (sign someone or the round is forfeited), an injury, a contract about to run out, a decision card in the inbox, or money: the week the balance goes into the red, and the week the balance passes the ${fmtMoney(ECON.FORCED_SALE_FLOOR)} floor (not every week in the red). A negative balance does not sell a player.`,
        ],
      },
      {
        heading: 'Saving',
        bullets: [
          'The game saves at the end of every week into the slot you chose on the title screen (three slots; Import and Export move a save between devices).',
          'A live match holds the week until full time; if the app is closed mid-match, advancing again resumes the same match.',
        ],
      },
    ],
  },
  {
    id: 'money',
    short: 'Money',
    title: 'Money',
    screen: 'finance',
    sections: [
      {
        heading: 'Coming in',
        // A getter, so the Sponsor Board line quotes the club's reputation each time the page is shown (N12).
        get bullets(): string[] {
          return [
            `Played matches pay a guaranteed base: Local ${fmtMoney(FINANCE_TIERS.local.matchBase)}, Championship ${fmtMoney(FINANCE_TIERS.championship.matchBase)}, Premier ${fmtMoney(FINANCE_TIERS.premier.matchBase)}. Home venue income adds ${homeRate}% of that base, plus ${grandstandRates} with a Grandstand at levels 1 / 2 / 3. Crowds remain a visual measure of supporters and form, not an extra ticket payment.`,
            `Wins add ${matchCashQuote({ ...matchRates, result: 'win' }).performance}% of the base; draws add ${matchCashQuote({ ...matchRates, result: 'draw' }).performance}%. Trials pay ${matchCashQuote({ ...matchRates, kind: 'trial' }).base}% of the base only. Byes, unplayed fixtures and idle weeks earn nothing.`,
            sponsorBullet(),
            `Finals prize money at the rollover: ${fmtMoney(PRIZE.PER_FINALS_WEEK)} for every finals week played, ${fmtMoney(PRIZE.GRAND_FINAL)} more for a grand final and ${fmtMoney(PRIZE.PREMIERSHIP)} for the premiership. Easy pays ${percent(DIFFICULTY.easy.prize)} of that and Hard ${percent(DIFFICULTY.hard.prize)}; Normal pays it as written.`,
            `The board pays ${fmtMoney(BOARD.GRANT_PER_MET)} for every objective met (Easy ${percent(DIFFICULTY.easy.prize)}, Hard ${percent(DIFFICULTY.hard.prize)}); some event cards pay too.`,
          ];
        },
      },
      {
        heading: 'Going out',
        bullets: [
          'A signing fee: one year’s wage up front, or a quarter of that for an Academy prospect. A Scout Office takes 10% off the fee per level. The salary then sits on the cap, not the bank, and difficulty does not scale either number.',
          'Releasing a player: a quarter of the salary still to run, and never more than one year’s salary. It is refused when the cash is short. The signing fee is not refunded.',
          `Building and upgrading take cash. ${facilityFees}`,
          'A renewal costs no cash. The new salary starts when the current deal ends.',
        ],
      },
      {
        heading: 'The Finance screen',
        text: 'This season’s books by line, the cash in the bank, and the salary cap: what this season’s deals add up to and what is already promised next season. Salaries sit on the cap. They are not a weekly bill, and a negative balance does not sell a player. The balance at the left of the dock is the cash in the bank; tap it to open this screen.',
      },
    ],
  },
  {
    id: 'squad',
    short: 'Squad',
    title: 'Squad and contracts',
    screen: 'squad',
    sections: [
      {
        text: 'Up to 30 players. A full match-day side is nine starters and a four-man bench. With fewer players you play a man down or with empty bench spots. A player’s overall is the average of the four ratings shown for his position. Tap any player card for his stats, traits, contract and record.',
      },
      {
        heading: 'Player development',
        bullets: [
          `Weekly training gives ${PROGRESSION.WEEKLY_XP} base XP. A match adds ${PROGRESSION.STARTER_XP} for a starter or ${PROGRESSION.BENCH_XP} for a bench player, with extra XP for tries, line breaks and player of the match. Injuries reduce weekly training XP.`,
          `Every ${PROGRESSION.XP_PER_LEVEL} XP raises the player’s level and earns ${PROGRESSION.POINTS_PER_LEVEL} stat point. Spend a point to raise one of the four ratings by 1, up to that player’s ceiling. A player can reach Level 2 with Speed 50 and raise it to 51 by spending the point there.`,
          'The Stats tab shows Development and XP. Standard League banks new points by default. Card Week uses the squad’s Training focus to spend them. Use Spend points myself in Settings to choose how points are spent. The Card Week summary shows rating gains and points ready to spend.',
          'Younger players earn XP faster. Workhorse and Young Gun boost XP. From age 31, a player’s Speed and Stamina can fall if those ratings are shown for his position.',
          'Traits are rare special skills with a level (I–III) that fire in a moment: a step, a big hit, an offload. Double-edged ones (Hothead, Razzle Dazzle, Gambler) are brilliant some days and costly on others.',
          'At the rollover everyone is a year older; retirement starts at 34 and is certain at 38.',
        ],
      },
      {
        heading: 'Morale',
        text: 'Wins lift it (+4), losses drop it (−4), and it drifts back toward 50. A player paid under the market for his rating, or with 8 weeks or fewer on his deal, loses a point a week; a Canteen or Coach’s Office adds one. In a match a happy player has surer hands and a sharper head, and a cranky one drops it and gets caught ball-watching. His speed and strength never change. Card Week matches leave morale out.',
      },
      {
        heading: 'Contracts',
        bullets: [
          'A new signing covers the rest of this season and needs both the cash for the fee and room under the salary cap. You are warned at 8, 4 and 1 weeks, unless a renewal is already queued. When the deal ends he is unsigned unless you have renewed. Renewing queues one new season after this deal, and a second renewal in the same season does nothing. The board does not lend.',
          'The renewal ask follows his ability now, with a small change for age and potential. It does not move because he is unhappy, and the club’s supporter count does not inflate it. A signed salary stays fixed until that deal ends.',
          'Sell previews a real buying club, its fee and the existing contract before you confirm. The buyer must have cash, squad space and salary-cap room. With no eligible buyer, nothing moves. Release costs the payout shown and is refused when cash is short. Neither action is blocked by squad size.',
        ],
      },
      {
        heading: 'Staff',
        bullets: [
          'Hire staff on Staff & Board in Club. You pay a one-off appointment fee, and they stay until you let them go.',
          `${STAFF.assistantCoach.title} (${fmtMoney(STAFF_APPOINTMENT_PRICES.assistantCoach)} upfront). Your match stays on the plan you set when you watch or Skip.`,
          `${STAFF.analyst.title} (${fmtMoney(STAFF_APPOINTMENT_PRICES.analyst)} upfront): on the next-match card and the rival’s squad page, says what they switch to when they are behind.`,
          `${STAFF.welfare.title} (${fmtMoney(STAFF_APPOINTMENT_PRICES.welfare)} upfront): halves the odds of a player’s grievance card (a meeting, a pay-rise demand, a homesick youngster) and takes 3% off a new agreement.`,
        ],
      },
      {
        heading: 'Recruiting',
        bullets: [
          'Scouting discovers up to 12 unsigned players every 4 weeks; it does not replace the people already in the world. Earlier Academy prospects and your club’s released or expired players remain accessible. Rivals recruit from that same population and need cash and salary-cap room. A signing costs one year’s wage up front (a quarter for an Academy prospect’s first signing). A Scout Office takes 10% off the fee per level.',
          `The pool sits around the league: at a new club its players are about ${LEAGUE.MEAN - LEAGUE.POOL_BELOW} overall, with a star now and then. More supporters, a Scout Office and an Academy lift it.`,
          'Each pre-season the Academy brings 3 prospects aged 17–19 into the pool, 4 with an Academy built and 5 at level 3; from level 2 they arrive as Young Guns.',
          'There is no minimum squad. A new club starts small, and you sign as many players as you want to cover injuries and expiring contracts. If you are short, the match still goes ahead: a man down, or with an empty bench. Nobody is signed for you: injuries and bans do not create replacements.',
        ],
      },
    ],
  },
  {
    id: 'tactics',
    short: 'Tactics',
    title: 'Tactics and the coach',
    screen: 'lineup',
    sections: [
      {
        text: 'Your side plays a plan: an attack and a defence, picked on the Lineup screen (PLAN in its header). It stays the plan for the match until you change it at a break.',
      },
      {
        heading: 'Attack',
        bullets: ATTACK_PRESETS.map((p) => `${PRESET_LABEL[p]}: ${TACTIC_BLURB[p]}`),
      },
      {
        heading: 'Defence',
        bullets: DEFENCE_PRESETS.map((p) => `${PRESET_LABEL[p]}: ${TACTIC_BLURB[p]}`),
      },
      {
        heading: 'Changing it in a match',
        bullets: [
          'At half-time (and before golden point) a sheet comes up from the bottom with the score, possession and the calls that paid off, and the attack and defence rows: change the plan, then Start 2nd half. The match waits for Start 2nd half at any speed.',
          'After a score, the Plan chip opens the same sheet until the kick-off. A change comes in at the kick-off; it never changes mid-set.',
          'Coach calls are the moment-to-moment layer on top: one call a set each way.',
        ],
      },
      {
        heading: 'Set plays',
        bullets: setPlaysBullets(),
        link: 'playbook',
      },
      {
        heading: 'Kicker and captain',
        bullets: [
          'On Matchday ▸ Lineup, open Roles to choose a starter as Captain or Goal-kicker. Choose Automatic for the default. C and K mark them on the field.',
          'Your goal-kicker takes the conversions and penalty goals, and a field goal when he has the ball; his Kicking (and Big Boot) is what goes over. Unpicked, or off the field, your best-kicking half takes them. Kicks in play stay with the halfback.',
          `Your captain makes the penalty call: a smart one (${IQ}) takes the points on a slimmer chance; a Hothead taps and runs from further out.`,
          `Leave them unpicked and the best-kicking half kicks and the starter with the best ${IQ} captains.`,
        ],
      },
      {
        heading: 'Training focus',
        bullets: [
          'Choose a Training focus on the Squad screen. When points are spent automatically, the focus gets first pick if it’s one of the player’s four ratings and has room to grow.',
          'Balanced spends each point on the rating with the most room before its ceiling. The same rule applies when the chosen focus is unavailable. All focuses earn XP at the same rate.',
        ],
      },
      {
        heading: 'Reading the opposition',
        bullets: [
          'Every rival plays a style. On Easy it keeps its own squad style. On Normal and Hard rivals read your last three league plans, never your upcoming pick; Hard also weighs your squad fit and can react to the plan seen in the first half. Vary your plans to keep them guessing.',
          'The next-match card says how they play (“They play Expansive · Rush”); the ladder tags each club (EXP·RSH) and a rival’s squad page names it.',
        ],
      },
    ],
  },
  {
    id: 'events',
    short: 'Events',
    title: 'Events',
    screen: 'news',
    sections: [
      {
        text: 'Every few weeks a decision turns up: a fan day, a sponsor’s offer, a player unsettled at a rival, a story about one of yours. The ✉ top right turns red and counts them, and the inbox lists them under Needs you; Review opens the card. While one has weeks left, Play Week wears a small red count. When this week would take its default, Play Week turns red and reads Answer 1 first: a tap opens the card, and you can still take the default and advance. Each choice says what surely happens and, on its own line, any risk.',
      },
      {
        bullets: [
          'Most cards give you two weeks to answer. A storm decision closes at kickoff, and a sponsor call gives you a shorter window. The season-end trip is due before you play the first week of the new season.',
          'Play Week never takes a default without asking: when a card would fall due it opens it first, and with one that has weeks left it asks whether to answer now or later.',
          'Money from a choice goes through the ledger like everything else, and the outcome is posted to News. Some choices leave a temporary effect for a few weeks.',
          `A risky choice shows the odds and what can happen. A Welfare Manager halves the risk. A ban shows as BAN on the squad and the player misses the stated number of fixture weeks. After the season the boys ask for a trip to ${activePack().events.trip.destination}, and you can hold a local send-off instead.`,
          'A new card stops a multi-week advance and opens; once it is answered, Keep advancing carries on to the same end.',
        ],
      },
    ],
  },
  {
    id: 'ladder',
    short: 'Ladder',
    title: 'Ladder and finals',
    screen: 'ladder',
    sections: [
      {
        heading: 'League career',
        text: 'League career is the only mode. A new club starts in Local, in Australia or the UK: eight clubs, and a finals title unlocks the next league. Classic mode has been retired: an old Classic save is no longer loadable, and its slot shows as empty. It is overwritten when you start a League career in that slot.',
      },
      {
        text: `${LOCAL.name}: ${LOCAL.entrants.length} clubs play ${LOCAL.regularRounds} rounds, home and away: 2 points for a win, 1 for a draw, points difference splits ties. A match level at full time goes to ${NINES.goldenPointMinutes} minutes of golden point, and the next score wins; still level after that, it’s a draw. The Ladder tab shows every club’s form (the last five), and a club’s name opens its squad. The Fixtures tab previews your next match.`,
      },
      {
        heading: 'Finals',
        bullets: [
          `The top ${LOCAL.finalsSize} play the finals: two semi finals, then a grand final at a neutral ground. A final level at full time goes to golden point: ${NINES.goldenPointMinutes} more minutes, and the next score wins (a try needs no conversion). Still level after that, the saved tie draw decides who goes through.`,
          `The finals title unlocks the next league and is worth ${supporterChangeText(PREMIERSHIP_REP_BONUS)}; a title in a league below your highest unlocked one is worth ${signedSupporters(LOWER_LEAGUE_TITLE_REP_BONUS)}.`,
          titleCashRule,
        ],
      },
      {
        heading: 'Supporters and the board',
        bullets: [
          `A new club has ${supportersText(REP_BASELINE)} supporters, and home crowds follow the count. Supporters move with the finish: the top four gain (${signedSupporters(4)} for first, down to ${signedSupporters(1)}), the bottom four lose (${signedSupporters(-1)} to ${signedSupporters(-4)}), each finals win adds ${fmtSupporters(supporterDelta(REP_FINALS_WIN))} and a lost grand final ${fmtSupporters(supporterDelta(REP_GRAND_FINAL_LOSS))}. The count then settles ${percent(REP_DECAY)} of the way back toward ${supportersText(REP_BASELINE)}, so a club has to keep earning them.`,
          `The board sets objectives each season (a ladder finish, beating a rival, or building) and keeps 5 points of patience: a missed objective costs one, a clean sweep earns one back, and zero means the sack. Reaching the grand final, or winning the premiership, meets the ladder finish from any place on the table, and a premiership season is never a sacking. Cash is not an objective. A building goal asks only for facilities the cash can pay for when the goals are set, at the cheapest build price, and it is left off when the cash cannot buy one. Each one met pays ${fmtMoney(BOARD.GRANT_PER_MET)} and ${supporterChangeText(BOARD.REP_PER_MET)}. Easy pays ${percent(DIFFICULTY.easy.prize)} of the grant and Hard ${percent(DIFFICULTY.hard.prize)}. "The board wants", at the top of Season ▸ Ladder and on Staff & Board, shows how each objective stands: tap one for where you are.`,
        ],
      },
      {
        heading: 'Rivals',
        text: 'Rival squads age and develop. Each club’s rating comes from its best nine. At the start of a new season, rivals renew or release players. Clubs with cash and salary-cap room can sign free agents to fill gaps. Rivals play a little above their rating on Hard and below it on Easy.',
      },
    ],
  },
  {
    id: 'grounds',
    short: 'Grounds',
    title: 'Grounds',
    screen: 'build',
    sections: [
      {
        text: `Build from the Build menu, tap a spot on the grounds, and the facility goes up. Tap a building to see its options. An upgrade costs the build price × the new level (up to level 3, with about 1.6× then 2.2× the effect). ${facilityFees}`,
      },
      {
        heading: 'What each one does',
        // A getter, so the Coach's Office line names what the club's next level unlocks each time the page is shown.
        get bullets(): string[] {
          return [
            `Training buildings listed in Build boost weekly and match XP. Each gives +${percent(PROGRESSION.FACILITY_XP_BONUS)} at level 1, with a combined cap of +${percent(PROGRESSION.FACILITY_XP_CAP)}.`,
            coachsOfficeBullet(),
            `Physio Centre (${price('physioCentre')}): boosts XP, and ${PHYSIO_LINE}`,
            `Canteen (${price('canteen')}): morale. Sponsor Board (${price('sponsorBoard')}, one only): ${sponsorRates} of the match base on played non-trial matches at levels 1 / 2 / 3.`,
            `Academy (${price('academy')}): boosts XP, with ${ACADEMY_LINE}`,
            `Grandstand (one only): build for ${fmtMoney(GRANDSTAND_PURCHASE_PRICES[0])}, then upgrade for ${fmtMoney(GRANDSTAND_PURCHASE_PRICES[1])} and ${fmtMoney(GRANDSTAND_PURCHASE_PRICES[2])}. Seats ${seats(1)}, ${seats(2)} or ${seats(3)} and adds ${grandstandRates} of the base at played home matches (excluding trials).`,
          ];
        },
      },
      {
        heading: 'Life on the grounds',
        text: 'Players, staff and (on match weeks) fans walk the paths; buildings pop up with scaffolding and come down the same way. Those animations are for show.',
      },
    ],
  },
];

/** What a building costs, makes and unlocks: "Training Paddock ($8,000): 4 / 6 / 8 Protein a week by level; unlocks Chase the Ute and Hot Potato". */
function loopBuildingLine(id: FacilityDefId): string {
  const def = FACILITY_CATALOG[id];
  const made = def.production
    ? `${def.production.weekly.join(' / ')} ${CURRENCY_LABEL[def.production.currency]} a week by level` : null;
  const drills = drillsFor(id).map(d => d.name);
  const scouts = id === 'scoutOffice' ? `sends the scouts (${REFRESH_NEW_FACES.join(' / ')} new faces by level)` : null;
  const bushBus = id === MISSIONS.bushBus.building ? 'lets the Bush Bus turn up' : null;
  const outreach = OUTREACH_DAY_IDS.map(d => OUTREACH_DAYS[d]).filter(d => d.unlock.kind === 'building' && d.unlock.building === id).map(d => d.name);
  return `${def.name.replace("'", '’')} (${price(id)}): ${[made, drills.length ? `unlocks ${drills.join(' and ')}` : null, scouts, bushBus,
    outreach.length ? `opens ${outreach.join(' and ')}` : null].filter(Boolean).join('; ')}`;
}

/** The club loop's Guide copy (#965): League careers with Card Week off, where drills replace the buildings' XP bonus. */
export const CLUB_LOOP_GUIDE = {
  gear: {
    heading: 'Gear',
    text: 'Find the Kit bag under Training ▸ Kit bag. A signed player can wear one item. Put it on, swap it or take it off for free between matches. Give it a week to wear in. A player who’s away keeps his gear on until he’s back.',
    bullets: GEAR.map(item => `${item.name} · ${gearSourceText(item)}`),
  } satisfies GuideSection,
  /** The squad page's Recruiting (#994): what sending the scouts does. */
  scouts: `Send the scouts (Recruit, beside Sort) for new names mid-season. It needs a Scout Office and costs ${REFRESH_PRICE_STEP} Electrolytes the first time in a season and ${REFRESH_PRICE_STEP} more each time after; the count starts again each season. They bring ${REFRESH_NEW_FACES.join(' / ')} new faces by Scout Office level, as good as the usual list, and the list is rebuilt with them first. The confirm shows the price, the Electrolytes left and how many; who they are, you see once they’re back.`,
  /** The squad page's Missions (#999): what a mission is and where they live. */
  get missions(): GuideSection {
    const r = MISSIONS.roundabout, b = MISSIONS.bushBus, l = MISSIONS.longLunch, t = MISSIONS.showAndTell, k = MISSIONS.kevSession;
    const SCARF = gearDef('nansScarf'), BOOTS = gearDef('kevsLastPair');
    const tellSupporters = t.reward.kind === 'supporters' ? t.reward.amount : 0;
    const lunchNames = LUNCH_SPONSOR_IDS.map(id => SPONSORS[id].name.replace(/'/g, '’')).join(', ');
    const lunchSteps = l.reward.kind === 'sponsorProgress' ? l.reward.steps : 0;
    return {
      heading: 'Missions',
      bullets: [
        'Now and then a job turns up for one of your players. Season ▸ Events lists who’s away, the jobs on offer and how long each stays open (three weeks), the Skills Camp and Big Mick’s contests, and what came back. Jobs turn up from Round 1; you can’t go looking for them.',
        `Only one of your best nine can go, and the cost is going without him: he misses every match in the weeks he’s away and earns no XP for them. ${r.name}: ${r.weeks} week, free, back with ${fmtMoney(r.reward.kind === 'cash' ? r.reward.amount : 0)}. ${b.name}: ${b.weeks} weeks for ${b.cost.smarts ?? 0} Electrolytes, needs a Scout Office, back with a recruit in the position you ask for, who lands on the Recruit list.`,
        `${l.name}: once a sponsor with a longer bar (${lunchNames}) is half won over, it asks to meet the star. Your best fit player goes for ${l.weeks} week, for the Snags of one sit-down with that sponsor, and its bar moves ${lunchSteps} steps when he’s back. It needs a Sponsor Board, comes once for each sponsor and no sooner than ${MISSION_OFFER_RULES.longLunch.gapWeeks} weeks after the last lunch offer. While he’s at lunch that sponsor takes no sit-downs. If the board is full when he’s back, the bar stops one step short and waits.`,
        `${t.name}: the week after an outreach day, the local primary asks for a first-grader. One of your best nine goes for ${t.weeks} week for ${t.cost.snags ?? 0} Snags and brings back ${tellSupporters} supporters, with any milestone they reach. It needs a Canteen. With no minimum squad he can go even if it leaves you short, and you play a man down.`,
        'The confirm shows every match he misses, the week he’s back for, the price and the Electrolytes (or, for a lunch or Show and Tell, the Snags) left. One job is out at a time. Call him home any time between matches: he’s back for the next one with nothing, and what you paid stays spent.',
        `The first ${t.name} back while the kit bag hasn’t got ${SCARF.name.replace(/'/g, '’')} brings it home too: ${SCARF.effect} One scarf a club; called home, he brings none.`,
        `${k.name.replace(/'/g, '’')} turns up now and then until you have the boots it hands out. One of your best nine goes for ${k.weeks} week for ${k.cost.snags ?? 0} Snags and comes home with ${BOOTS.name.replace(/'/g, '’')}. ${BOOTS.effect} Put them on a player in the Kit bag and, a week later, his team sheet carries that trait for the match. Take them off and the next sheet doesn’t.`,
      ],
    };
  },
  training: 'In this career, buildings unlock drills under Training ▸ Drills. Drills can lift one stat for up to three players at a time, up to each player’s ceiling. Buildings give no XP bonus.',
  get grounds(): GuideSection {
    const makers = (Object.keys(FACILITY_CATALOG) as FacilityDefId[]).filter(id => FACILITY_CATALOG[id].production || drillsFor(id).length);
    return {
      heading: 'Protein, Electrolytes, Snags and drills',
      bullets: [
        'Each week that settles (trials, rests and byes included), every building type pays its currency once, at its best level: a second copy adds nothing. Building or upgrading changes the next week’s pay, not one already paid. Buildings give no XP bonus in this career.',
        ...Object.entries(CURRENCY_ROLE).map(([key, role]) => `${CURRENCY_LABEL[key as keyof typeof CURRENCY_LABEL]}: ${role}`),
        ...makers.map(loopBuildingLine),
        'Spend Protein and Electrolytes from Training ▸ Drills: one drill, one to three players, one price. Younger players gain more, and a player near his ceiling gains less.',
        `Snags buy outreach days on Club ▸ Supporters and sit-downs on Club ▸ Sponsors. The supporters chip in too: 1 Snag a week for every ${SUPPORTERS_PER_SNAG} of them.`,
      ],
    };
  },
  /** The ladder page's "Supporters and the board" in the club loop (#987): Snags, outreach days and milestones. */
  get supporters(): GuideSection {
    const days = OUTREACH_DAY_IDS.map(id => OUTREACH_DAYS[id]);
    return {
      heading: 'Supporters and the board',
      bullets: [
        `A new club has ${supportersText(REP_BASELINE)} supporters, and home crowds follow the count. Results, finals, the board's objectives, cup wins and News move it, and each off-season it settles ${percent(REP_DECAY)} of the way back toward ${supportersText(REP_BASELINE)}. A bigger crowd expects more: the board's ladder ask, set when a season starts, steps up as the count grows.`,
        `Each week that settles, the supporters chip in 1 Snag for every ${SUPPORTERS_PER_SNAG} of them, on top of what the Canteen, Grandstand and Sponsor Board make.`,
        `Outreach days (Club ▸ Supporters) spend Snags on supporters: ${days.map(d => `${d.name} (${outreachLockText(d).replace(/^Needs/, 'needs').replace('Always open', 'always open')}, ${d.cost} Snags, +${d.supporters}${d.needsHomeGame ? ', home weeks only' : ''})`).join('; ')}. One day every ${OUTREACH_GAP_SLOTS} weeks, and the same day rests ${OUTREACH_REST_SLOTS}. Outreach stops at ${fmtSupporters(SUPPORTERS_TOP)}. Supporters only: no cash, morale or XP.`,
        `Milestones: ${SUPPORTER_MILESTONES.map(m => `${fmtSupporters(m.supporters)}, ${m.name} (+${m.giftSnags} Snags)`).join('; ')}. The supporters' club pays each gift once, the week the count gets there, and a milestone stays reached if the count slips. They've Got a Song Now brings the Razzle coach round and opens the Karaoke Night.`,
      ],
    };
  },
  /** The money page's Sponsors (#1023): the board's sign spaces, sit-downs, quests, what pays when and each perk, and taking a sign down (#1062). */
  get sponsors(): GuideSection {
    const all = SPONSOR_IDS.map(id => SPONSORS[id]);
    const pays = (d: SponsorDef): string => d.pay ? `${d.pay.percent}% of the match base each ${d.pay.when === 'home' ? 'home game' : d.pay.when}` : 'no cash';
    // The store's perk is its boots; the physio hands its tape over on top of its perk (#1014).
    const gives = (d: SponsorDef): string => {
      const gear = d.gear ? `${GEAR.find(g => g.id === d.gear)!.name} for the kit bag` : null;
      return gear && d.perk.kind === 'boots' ? gear : `${sponsorPerkText(d.perk)}${gear ? `, and ${gear}` : ''}`;
    };
    const unlock = (d: SponsorDef): string => d.unlock.kind === 'board' ? 'open with the board'
      : d.unlock.kind === 'supporters' ? `${fmtSupporters(d.unlock.supporters)} supporters`
        : d.unlock.quest === 'winDerby' ? 'win three played league or finals matches'
          : d.unlock.quest === 'outreachDays' ? `run ${SPONSOR_QUESTS.outreachDays.target} outreach days` : 'place a Physio Centre';
    return {
      heading: 'Sponsors',
      bullets: [
        `Club ▸ Sponsors lists eight local businesses. The Sponsor Board is where their signs hang: ${SIGN_SPACES.slice(1).join(' / ')} sign spaces at levels 1 / 2 / 3, on top of the board's own match cash. No board, no sponsors.`,
        'A sit-down costs Snags and fills one step of a sponsor\'s bar; the last step signs it. One sit-down a week across all of them, and every step needs a free sign space. There\'s no cash cost and it can\'t fail. A part-filled bar keeps.',
        'Some open at a supporter milestone and three want to see something first. A quest has no deadline and can\'t be failed, and its row shows the count.',
        `Who, how they open, the bar, what they pay and the perk: ${all.map(d => `${d.name} (${unlock(d)}; ${d.sitDowns} × ${d.price} Snags; ${pays(d)}; ${gives(d)})`).join('. ')}.`,
        'A signed sponsor pays from the next match that kicks off: league rounds, finals and Open Cup ties, not trials, byes or forfeits. The match report names each payment and the Sponsors screen totals the season. Perks start at once, and the drill prices and outreach gains quoted elsewhere in this Guide are the usual ones, before any perk.',
        'The first sponsors signed hold the sign spaces. If the board goes, or comes back smaller, the ones past the last space stop paying and their perks stop until there\'s room again. Nobody is lost, and gear a sponsor handed over stays in the kit bag.',
        'A signed sponsor stays signed until you take its sign down: pick it and TAKE SIGN DOWN. It\'s free, any week. Its cash and perk stop at once, and a signed sponsor waiting without a space goes up in its place. Its gear stays in the kit bag, its unlock stays done and a Long Lunch already had stays had. Want it back? Sit-downs again from an empty bar, and no second lot of gear.',
      ],
    };
  },
};

/** Saved season facts replace legacy timing/rewards only for an opted-in League career; the club loop's pages replace the XP copy. */
export function guidePageForCareer(page: GuidePage, state: GameState | null = clubNow()): GuidePage {
  const career = leagueCareerPage(page, state);
  if (!state || !clubLoopOn(state)) return career;
  if (career.id === 'squad') return { ...career, sections: [...career.sections.map(section => section.heading === 'Player development'
    ? { ...section, bullets: [...section.bullets!, CLUB_LOOP_GUIDE.training] }
    : section.heading === 'Recruiting' ? { ...section, bullets: [...section.bullets!, CLUB_LOOP_GUIDE.scouts] } : section), CLUB_LOOP_GUIDE.missions, CLUB_LOOP_GUIDE.gear] };
  if (career.id === 'money') return { ...career, sections: [...career.sections, CLUB_LOOP_GUIDE.sponsors] };
  if (career.id === 'ladder') {
    const at = Math.max(0, career.sections.length - 1);
    return { ...career, sections: [...career.sections.slice(0, at), CLUB_LOOP_GUIDE.supporters, ...career.sections.slice(at)] };
  }
  if (career.id === 'grounds') return { ...career, sections: [
    { text: `Build from the Build menu, tap a spot on the grounds, and the facility goes up. Tap a building to see its options. An upgrade costs the build price × the new level (up to level 3). ${facilityFees}` },
    CLUB_LOOP_GUIDE.grounds,
    // The buildings' stat training was the old XP bonus: the section above replaces the training
    // buildings' line, and the rest keep only what they still do.
    ...career.sections.slice(1).map(section => section.heading === 'What each one does' ? { heading: section.heading, bullets: clubLoopBuildingBullets(section.bullets!, state) } : section),
  ] };
  return career;
}

/** "What each one does" in the club loop: no stats trained, the rest of each line kept. Its order is CLUB_PAGES's grounds page. */
function clubLoopBuildingBullets(bullets: readonly string[], state: GameState): string[] {
  const [, , , canteen, , grandstand] = bullets;
  return [
    coachsOfficeBullet(state, true),
    `Physio Centre (${price('physioCentre')}): ${PHYSIO_LINE}`,
    canteen!,
    `Academy (${price('academy')}): ${ACADEMY_LINE}`,
    grandstand!,
  ];
}

function leagueCareerPage(page: GuidePage, state: GameState | null): GuidePage {
  const view = state ? leagueSeasonView(state) : null;
  if (!view || !state) return page;
  const definition = view.instance.definition;
  const dates = definition.stages.map(stage => `${stage.name}: ${stage.slotIds?.length ? `weeks ${stage.slotIds.join(', ')}` : 'dates not recorded'}`).join(' · ');
  const rules = definition.matchRules;
  const tie = definition.drawnKnockout === 'higher-seed' ? 'the higher seed advances' : 'the saved tie draw decides who advances';
  const rewards = `${titleCashRule} Played finals still earn ordinary match income. Titles do not grant salary-cap capacity.`;
  if (page.id === 'week') return { ...page, sections: [
    { text: `This saved year has ${view.calendar.slots.length} weeks, including trials, competition dates and quiet weeks. Play Week advances one calendar interval: training, recovery and any scheduled matches, followed by an autosave. Quiet weeks still count toward the year and contracts; they earn no match income. Salaries sit on the cap and are not weekly cash deductions.` },
    { heading: 'Your dates', text: dates },
    { heading: 'Choosing next season', text: 'Choose a league before play begins. At the end of the full calendar, review the completed year and deliberately choose any earned league. Time stays paused at that choice; confirming runs ageing, contracts and the new schedule once. League choice never lowers the club’s attained capacity.' },
    ...(state.cardWeek ? [{
      heading: 'Card week',
      text: 'Card faces show the family, type, tier (Common, Rare or Gold) and play price. Family colours match across your picks, hand and active cards. On Club and Squad, use the tray to open a pick, play from your hand or see what’s In play.',
    }] : []),
    ...page.sections.slice(1),
  ] };
  if (page.id === 'events') return { ...page, sections: [...page.sections, { heading: 'In a League career', text: 'Cards follow the saved calendar. A card about the next match waits for a real fixture, never a rest week, and a player away at Skills Camp or booked for an event is never its subject. A ban counts down on fixtures played. The trip away is offered when the season closes. The Open Cup, Skills Camp and Big Mick’s events are offered on their own screens.' }] };
  if (page.id === 'money') return { ...page, sections: page.sections.map(section => section.heading === 'Coming in'
    ? { ...section, bullets: [...section.bullets!.slice(0, 2), sponsorBullet(state), rewards,
      'The match base follows the home club’s division, or the lower division at a neutral venue. Your salary-cap capacity stays with your club when you switch leagues.'] } : section) };
  if (page.id === 'ladder') return { ...page, sections: [
    { text: `${view.division.name}: ${view.fieldSize} clubs, ${view.regularRounds} regular rounds. ${definition.standings!.win} points for a win, ${definition.standings!.draw} for a draw and ${definition.standings!.loss} for a loss. Ties use ${definition.standings!.tieBreakers.map(t => t.replace(/-/g, ' ')).join(', ')} in that order.` },
    { heading: 'Finals and dates', text: `${view.finalsSize ? `Top ${view.finalsSize} qualify for finals.` : 'No finals this season.'} ${dates}. A tied league match plays ${rules.goldenPointMinutes} minutes of golden point, next score wins; if still tied, it’s a draw. A tied knockout plays the same golden point; if still tied, ${tie}.` },
    { heading: 'Permanent league access', text: `${view.goal} A title in a league below your highest unlocked one is worth ${supporterChangeText(LOWER_LEAGUE_TITLE_REP_BONUS)}, not the usual ${signedSupporters(PREMIERSHIP_REP_BONUS)}. A cancelled, withdrawn or missing final does not award a title. There is no automatic promotion or relegation.` },
    { heading: 'Minor premiership', text: 'Finish first on the regular-season ladder to earn the Minor Premiership Shield in History. With Card Week off, the first one also unlocks Gold Laces in your Kit Bag.' },
    { heading: 'Rewards and the board', text: `${rewards} The board’s saved objectives use this league’s field. Results move supporters and patience; missing an objective costs one patience, a clean sweep earns one back, and zero means dismissal. Reaching this league’s final, or winning the title, meets the ladder finish from any place, and a title season is never a sacking.` },
    { heading: 'Your current objectives', bullets: state.objectives.map(o => o.text) },
    page.sections[page.sections.length - 1]!,
  ] };
  if (page.id === 'nines') return { ...page, sections: page.sections.map((section, index) => index === 0
    ? { text: `This competition’s saved rules: ${definition.lineup.onField} a side, ${definition.lineup.benchSize} on the bench, two halves of ${rules.halfMinutes} minutes. The clock stops after a try until the restart; after the siren, play continues until the ball is dead. At half-time players recover ${Math.round(rules.halfTimeLegsBack * 100)}% of lost legs. A league match or knockout level at full time plays ${rules.goldenPointMinutes} minutes of golden point: the next score wins. Still level, a league match is a draw and in a knockout ${tie}.` }
    : section.heading === 'Sets and scoring' ? { ...section, bullets: [section.bullets![0]!,
      `A try is ${rules.tryPoints} points, or ${rules.bonusTryPoints} in the bonus zone. Conversions are ${rules.conversionPoints}-point drop kicks, taken by your named goal-kicker when on the field, otherwise your best-kicking half. Field goals score ${rules.fieldGoalPoints}.`] }
    : section.heading === 'The bonus zone' ? { ...section, text: `The marked in-goal area between the posts is the bonus zone: a try grounded there is worth ${rules.bonusTryPoints} points.` } : section) };
  if (page.id === 'squad') return { ...page, sections: page.sections.map(section => section.heading === 'Contracts'
    ? { ...section, bullets: ['While choosing next season, signing and renewal quotes cover that upcoming year. During play, remaining time follows the saved calendar. Existing signed terms and queued renewals survive league choice; new promises must fit the club’s retained salary-cap capacity.', ...section.bullets!.slice(1)] }
    : section) };
  return page;
}
