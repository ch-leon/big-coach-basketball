// src/ui/screens/seasonReview.ts — the season review at rollover (N7, GitHub #190).
//
// The season used to end in a one-line toast. Now two season hooks bracket the
// rollover: one just before anything else runs takes a snapshot (squad, rival
// strengths, reputation), and one after the fixtures and board hooks stamps a
// SeasonReview on the season's record from what they left behind (the
// reviewed objectives before the new season's replace them, the books the
// closing lines just completed, who retired, the juniors in the pool, the
// rival movers). `season:ended` then opens the modal, after any match on
// screen. History reopens the review of any season that has one. The
// builders are pure and unit-tested; the DOM renders them. No Phaser.

import { inFinalsTrial } from '../../prologue/finalsTrial';
import { EXPANSION_COPY } from '../expansionCopy';
import { academyClubUnlocked } from '../../core/rogueliteProfile';
import { getActiveSlot, retryRogueliteProfile, saveIfChanged } from '../../core/save';
import { careerNamespace } from '../../core/storage/local';
import { bus } from '../../core/events';
import {
  getState, stateInstallation, type GameState, type SeasonRecord, type SeasonReview,
} from '../../core/state';
import { registerSeasonReview } from '../../systems/stats';
import { BOARD, FINALS_WEEKS, SEASON_ROUNDS } from '../../config';
import { backButton, button, closeScreen, el, openScreen } from '../dom';
import { ordinal } from '../hud';
import { whenNoMatch } from '../updatePrompt';
import { fmtMoney, seasonBooks } from './finance';
import { ensureHistoryStyles, fmtFinalsOutcome, fmtSeasonEndToast, openHistoryScreen, seasonEndToastKind } from './history';
import { signedSupporters, supportersText } from '../../systems/supporters';
import { boardVerdictReason } from '../../systems/board';
import { championsSeriesInvitation } from '../../systems/championsSeries';
import { LEAGUE_TITLE_REWARDS, titleRewardsEarnedIn } from '../../systems/leagueTitleRewards';
import { gearIcon } from '../clubLoop';
import { gearDef } from '../../data/gear';
import { honourIcon, premiershipArtwork } from '../honoursArt';
import { libraryReview } from './rogueliteLibraryReview';

// ── Pure builders ───────────────────────────────────────────────────────────

export type { RolloverSnapshot } from '../../systems/stats';
export { addPotm, buildSeasonReview, finalsRun, MOVERS_SHOWN, potmSummary, snapshotBeforeRollover } from '../../systems/stats';

/** "W12 L10 D2 · 480 for, 400 against" or '' for a record without one. */
export function fmtRecord(e: SeasonRecord): string {
  if (e.wins === undefined) return '';
  return `W${e.wins} L${e.losses ?? 0} D${e.draws ?? 0} · ${e.pointsFor ?? 0} for, ${e.pointsAgainst ?? 0} against`;
}

/** "In $812,000 · Out $790,000 · Net +$22,000". */
export function fmtMoneyInOut(m: NonNullable<SeasonReview['money']>): string {
  const net = m.in - m.out;
  return `In ${fmtMoney(m.in)} · Out ${fmtMoney(m.out)} · Net ${net >= 0 ? '+' : '−'}${fmtMoney(Math.abs(net))}`;
}

/** "Redcliffe Reapers 70→73 rising, Launceston Larrikins 42→40 sliding". */
export function fmtMovers(movers: NonNullable<SeasonReview['movers']>): string {
  return movers.map((m) => `${m.name} ${m.from}→${m.to} ${m.to > m.from ? 'rising' : 'sliding'}`).join(', ');
}

// ── Hooks and the modal ─────────────────────────────────────────────────────

/**
 * Register the rollover hooks and the season:ended listener. Called once from
 * initSeasonEndFeedback (history.ts, which main.ts calls at boot). Headless
 * (no document) the season still ends in the toast it always did. Returns the
 * listener's unsubscribe.
 */
export function initSeasonReview(opts: { onChooseLeague?: (invitationLeagueId?: string) => HTMLElement } = {}): () => void {
  registerSeasonReview();
  let lastReview: string | undefined;
  return bus.on('season:ended', ({ season, ladderPosition, premiership, unlockedLeagueId }) => {
    if (inFinalsTrial()) return; // The launch demo ends on its own screen (#1321).
    // The event carries enough for the toast on its own (a listener must not throw).
    let state: GameState | null = null;
    try { state = getState(); } catch { /* no game loaded */ }
    const entry = state?.history.find((h) => h.season === season) ?? { season, ladderPosition, premiership };
    if (typeof document === 'undefined') {
      bus.emit('ui:notify', { text: fmtSeasonEndToast(entry), kind: seasonEndToastKind(entry) });
      return;
    }
    // The sacked screen is up and says its piece; the review waits in History.
    if (state?.sacked?.season === season) return;
    const installation = stateInstallation();
    const reviewKey = `${installation}:${entry.league?.closeId ?? season}`;
    if (reviewKey === lastReview) return;
    lastReview = reviewKey;
    whenNoMatch(() => {
      if (stateInstallation() !== installation) return;
      const current = getState();
      if (current.sacked) return;
      const progress = current.competitions?.leagueCareer;
      if (entry.league && (progress?.phase !== 'next-season-choice' || progress.close?.id !== entry.league.closeId)) return;
      openSeasonReview(entry, { ...opts, ...(unlockedLeagueId ? { invitationLeagueId: unlockedLeagueId } : {}) });
    });
  });
}

const tick = (met: boolean): string => (met ? '✓' : '✗');

/**
 * "6 awards this season · most: Jack Taufa (3)". Every club match gives one, watched
 * or simulated (#1647), so the count is the season's, not the matches watched.
 */
export function fmtPotmTotal(p: NonNullable<SeasonReview['potm']>): string {
  return `${p.total} award${p.total === 1 ? '' : 's'} this season${p.best ? ` · most: ${p.best.name} (${p.best.count})` : ''}`;
}

/** The money line is a warning only when the season closed in debt, not whenever more went out than came in. */
export function moneyLineBad(closing: number | undefined): boolean {
  return closing !== undefined && closing < 0;
}

/**
 * The review of a season. A nav sheet rather than a dialog: the dock stays
 * usable under it (the next week can be advanced, History opened). One header
 * row: "◂ HISTORY" and the title when opened from History (`back`); at the
 * rollover, the title with HISTORY and the one primary, CARRY ON, which closes it.
 */
export function openSeasonReview(entry: SeasonRecord, opts: {
  back?: () => void;
  onChooseLeague?: (invitationLeagueId?: string) => HTMLElement;
  invitationLeagueId?: string;
} = {}): HTMLElement {
  ensureHistoryStyles();
  const r = entry.review ?? {};
  const body = el('div', { class: 'nrl-review-body' });
  const line = (label: string, value: string | (Node | string)[], cls = ''): HTMLElement =>
    el('div', { class: `nrl-review-line ${cls}`.trim() }, el('span', { class: 'nrl-label', text: label }),
      el('span', {}, ...(typeof value === 'string' ? [value] : value)));
  // Isolate the name, not its adjoining count or age (#624).
  const nameCount = (name: string, count: number): (Node | string)[] => [el('bdi', { text: name }), ` (${count})`];

  const toHistory = (): void => { closeScreen(); (opts.back ?? openHistoryScreen)(); };
  const history = opts.back ? backButton('History', toHistory) : button('History', toHistory, { class: 'nrl-btn-outline' });
  history.classList.add('nrl-review-history');
  const installation = stateInstallation();
  const canChoose = (): boolean => {
    const state = getState();
    const progress = state.competitions?.leagueCareer;
    return stateInstallation() === installation && !!opts.onChooseLeague && !opts.back && !state.sacked && !!entry.league
      && progress?.phase === 'next-season-choice' && state.season === entry.season
      && progress.close?.season === entry.season && progress.close.id === entry.league.closeId;
  };
  const choosing = canChoose();
  const state = getState();
  const invitation = entry.season === state.season ? championsSeriesInvitation(state) : undefined;
  const divisions = state.competitions?.world?.divisions;
  const move = divisions?.find(d => d.id === opts.invitationLeagueId);
  const premier = divisions?.find(d => d.rank === 2);
  const seriesDecision = invitation && premier ? `Confirm ${premier.name} to play ${invitation.rivalName} next preseason.` : undefined;
  const decision = seriesDecision ?? (move ? `${move.name} unlocked permanently. Choose your league for next season.`
    : 'Choose your league for next season.');
  const done = choosing ? button(`Season ${entry.season + 1} ▸`, () => {
    if (!canChoose()) return;
    closeScreen(); opts.onChooseLeague!(opts.invitationLeagueId);
  }, { class: 'nrl-btn-primary nrl-review-done' }) : button(`Season ${entry.season + 1} ▸`, () => closeScreen(), { class: 'nrl-btn-primary nrl-review-done' });
  if (choosing) done.setAttribute('data-review-choose-league', '');

  // The finish banner: the big finish, how the season ended, History and the one primary beside it.
  const pos = entry.ladderPosition > 0 ? ordinal(entry.ladderPosition) : 'unranked';
  const minor = entry.league ? entry.league.minorPremierId === state.clubId : entry.ladderPosition === 1;
  const ended = entry.premiership ? 'Premiership won!' : fmtFinalsOutcome(entry);
  const what = el('div', { class: 'nrl-review-what' },
    el('span', { class: 'nrl-review-kicker', text: `Season ${entry.season} review` }),
    el('span', { class: 'nrl-review-finish', text: ended ? ended.charAt(0).toUpperCase() + ended.slice(1) : `Finished ${pos}`,
      attrs: entry.premiership ? { 'data-season-honour': 'premiership' } : {} }),
    el('span', { class: 'nrl-review-place', text: minor ? 'Minor premiers · 1st on the regular-season ladder' : `${pos} on the regular-season ladder`,
      attrs: minor ? { 'data-season-honour': 'minor-premiership' } : {} }),
    ...(choosing ? [el('span', { class: 'nrl-review-place', attrs: { 'data-review-career-next': '' }, text: decision })] : []));
  const medals = [
    ...(entry.premiership ? [honourIcon(premiershipArtwork(state, entry.league?.leagueId))] : []),
    ...(minor ? [honourIcon('shield')] : []),
  ];
  const head = el('div', { class: `nrl-review-head${entry.premiership ? ' nrl-review-premiers' : ''}` },
    ...(medals.length ? [el('div', { class: 'nrl-review-medals', attrs: { 'aria-hidden': 'true' } }, ...medals)] : []),
    what,
    el('div', { class: 'nrl-review-tools' }, history, ...(opts.back ? [] : [done])));
  // Two columns on a landscape phone: how the club did, then the club around it.
  const season = el('div', { class: 'nrl-review-col' });
  const club = el('div', { class: 'nrl-review-col' });
  // Both rewards share one profile write. Either retry can change both verdicts.
  const slot = getActiveSlot();
  const namespace = careerNamespace();
  let showAcademyAward: (() => void) | undefined;
  const retryAwards = (): void => {
    if (stateInstallation() !== installation || slot !== getActiveSlot() || namespace !== careerNamespace()) return;
    // An identical saved career already retries profile writes without changing its revision.
    saveIfChanged(getState(), true);
    if (!library) retryRogueliteProfile();
    library?.refresh(true);
    showAcademyAward?.();
  };
  const library = libraryReview(entry, retryAwards);
  if (library) club.append(library.node);
  const record = fmtRecord(entry);
  if (record) season.append(line('Season record', record));
  if (entry.league) season.append(line('Format', `${entry.league.regularRounds} regular rounds · ${entry.league.fieldSize} clubs · ${entry.league.finalsSize ? `Top ${entry.league.finalsSize} finals` : 'No finals'} · ${entry.league.slotCount} weeks`));
  else if (record) season.append(line('Format', `${SEASON_ROUNDS} rounds${entry.ladderPosition > 0 && entry.ladderPosition <= 8 ? ` · ${FINALS_WEEKS} finals weeks` : ''}`));
  if (entry.league) {
    if (entry.league.final) {
      const final = entry.league.final;
      const name = (id: string): string => getState().league.clubs.find(c => c.id === id)?.name ?? id;
      season.append(line('Grand Final', `${name(final.homeId)} ${final.result.homeScore}–${final.result.awayScore} ${name(final.awayId)} · ${name(final.result.winnerId!)} won${final.result.decider === 'score' ? '' : ` by ${final.result.decider.replace(/-/g, ' ')}`}`));
    }
    const access = getState().competitions?.leagueCareer?.access.filter(a => a.earnedFrom?.season === entry.season && a.earnedFrom.instanceId === entry.league!.instanceId) ?? [];
    for (const a of access) {
      const name = getState().competitions?.world?.divisions.find(d => d.id === a.leagueId)?.name ?? a.leagueId;
      season.append(line('Permanent access', `${name} unlocked by the finals title. Choose whether to stay or enter an earned league.`));
    }
    const series = entry.league.championsSeries;
    if (series) {
      const rival = getState().league.clubs.find(c => c.id === series.rivalId)?.name ?? series.rivalId;
      season.append(line('Champions Series', `${series.wins === 2 ? 'Won' : 'Lost'} ${series.wins}–${series.losses} against ${rival}`));
    }
    if (seriesDecision && !choosing) season.append(line('Champions Series invitation', seriesDecision));
    const prize = entry.league.titlePrize;
    if (prize) club.append(line('League title prize',
      `+${fmtMoney(prize.amount)}${prize.reason === 'repeat-title' ? ' · repeat title (25%)' : prize.reason === 'lower-title' ? ' · below a title already won (50%)' : ''}`));
  }
  for (const reward of titleRewardsEarnedIn(state, entry.season)) {
    const art = reward === LEAGUE_TITLE_REWARDS[0] ? gearIcon('scrumCap')
      : honourIcon(reward === LEAGUE_TITLE_REWARDS[1] ? 'pennant' : 'lid');
    const row = line('Title reward', [el('span', { class: 'nrl-review-reward' }, art, `${reward.name}. ${reward.earned}`)]);
    row.setAttribute('data-nrl-title-reward-earned', '');
    club.append(row);
  }
  if (state.clubLoop.gear.owned.some(item => item.gearId === 'goldLaces' && item.season === entry.season)) {
    const laces = gearDef('goldLaces');
    club.append(line('Minor premiership reward', [el('span', { class: 'nrl-review-reward' },
      gearIcon(laces.id), `${laces.name} unlocked in the Kit Bag. ${laces.effect}`)]));
  }
  if (r.academy) {
    const academy = r.academy;
    const verdict = el('span', { attrs: { 'data-academy-review-verdict': '', role: 'status' } });
    const retry = button('Retry unlock', retryAwards, { class: 'nrl-btn-outline' });
    showAcademyAward = (): void => {
      const unlocked = academyClubUnlocked();
      verdict.textContent = academy.met ? unlocked ? 'Academy Club unlocked for new roguelite careers.'
        : 'Goal met. Save the unlock to make Academy Club available.' : 'Academy Club goal missed this season.';
      retry.hidden = !academy.met || unlocked;
    };
    showAcademyAward();
    const juniors = academy.juniors.map(junior => el('li', {}, el('bdi', { text: junior.name }),
      ` · ${junior.starts}/${academy.startsRequired} regular-season starts`));
    season.append(el('section', { attrs: { 'data-academy-review': '' } },
      line('Academy Club goal', academy.finalsQualified ? 'Qualified for finals' : 'Missed finals'),
      juniors.length ? el('ul', { class: 'nrl-review-objectives' }, ...juniors)
        : el('p', { text: 'No qualifying junior starts.' }),
      line('Starting club', [verdict]), retry));
  }
  if (entry.topScorer) season.append(line('Top try-scorer', nameCount(entry.topScorer.name, entry.topScorer.tries)));
  if (r.potm) {
    const { total, best } = r.potm;
    const awards = fmtPotmTotal({ total });
    season.append(line('Player of the match', best ? [awards, ' · most: ', ...nameCount(best.name, best.count)] : awards));
  }
  if (r.board) {
    const b = r.board;
    const verdict = b.sacked ? 'sacked' : b.missed === 0 ? 'all met' : `${b.met} met, ${b.missed} missed`;
    season.append(line('Board', `${verdict} · patience ${b.patience}/${BOARD.MAX_PATIENCE}`, b.missed === 0 ? 'nrl-review-good' : 'nrl-review-bad'));
    const why = boardVerdictReason(entry);
    if (why) season.append(el('p', { class: 'nrl-review-why', text: why, attrs: { 'data-review-board-why': '' } }));
    season.append(el('ul', { class: 'nrl-review-objectives' }, ...b.objectives.map((o) => el('li', { class: o.met ? 'nrl-review-good' : 'nrl-review-bad', text: `${tick(o.met)} ${o.text}` }))));
  }
  if (r.reputation) {
    const d = r.reputation.to - r.reputation.from;
    // The saved reputation, shown as supporters (#983).
    season.append(line('Supporters', `${supportersText(r.reputation.from)} → ${supportersText(r.reputation.to)}${d === 0 ? '' : ` (${signedSupporters(d)})`}`, d < 0 ? 'nrl-review-bad' : d > 0 ? 'nrl-review-good' : ''));
  }
  if (r.money) {
    // The closing balance from the books (N14, #262), where they were kept.
    const books = seasonBooks(getState(), entry.season);
    club.append(line('Money', `${fmtMoneyInOut(r.money)}${books ? ` · closed on ${fmtMoney(books.closing)}` : ''}`, moneyLineBad(books?.closing) ? 'nrl-review-bad' : ''));
  }
  if (r.retired && r.retired.length > 0) {
    club.append(line('Retired', r.retired.flatMap((p, i) => [...(i ? [', '] : []), ...nameCount(p.name, p.age)])));
  }
  if (r.juniors) club.append(line('Academy', `${r.juniors} prospect${r.juniors === 1 ? '' : 's'} in the free-agent pool`));
  if (r.movers && r.movers.length > 0) club.append(line('Rivals', fmtMovers(r.movers)));
  if (entry.season === 1) season.append(el('p', { class: 'nrl-review-note', text: EXPANSION_COPY.review, attrs: { 'data-expansion-review': '' } }));
  body.append(el('div', { class: 'nrl-review-lines' }, season, ...(club.childElementCount > 0 ? [club] : [])));

  const sheet = el('div', { class: 'nrl-screen nrl-season-review', attrs: { 'data-season-review': String(entry.season) } }, head, body);
  return openScreen(sheet, undefined, 'history');
}
