// src/ui/screens/supporters.ts — Office ▸ Supporters (#987, docs/specs/club-loop-stage-2.md,
// On screen). Club loop careers only (League, Card Week off). Outreach cards show
// each day's terms and why it can't run. The bar opens the existing booking preview,
// and the supporter count, milestones and Snags breakdown sit below the catalogue.
import { bus } from '../../core/events';
import { getState, type GameState } from '../../core/state';
import { divisionForClub } from '../../data/competitionDivisions';
import { MISSION_FIRST_WEEK, MISSION_LAST_AWAY_WEEK, MISSIONS, missionCost } from '../../data/missions';
import { FACILITY_CATALOG } from '../../data/facility';
import { gearDef } from '../../data/gear';
import { missionGearOnOffer } from '../../systems/missions';
import { OUTREACH_DAYS, SUPPORTERS_TOP, type OutreachDayDef, type OutreachDayId } from '../../data/outreach';
import { SUPPORTER_MILESTONES, type SupporterMilestone } from '../../data/supporters';
import { leagueAskStepUp, leagueFinalsTop } from '../../systems/board';
import { REP_BASELINE, REP_DECAY } from '../../systems/league';
import { clubLoopOn, milestoneNoticeText, SUPPORTERS_PER_SNAG, weeklyClubIncome, type WeeklyClubIncome } from '../../systems/clubLoop';
import { SPONSOR_IDS, SPONSORS } from '../../data/sponsors';
import { outreachBlockText, outreachGain, outreachNow, outreachOptions, type OutreachBlock, type OutreachOption, type OutreachPreview } from '../../systems/outreach';
import { captureOutreachPreview, confirmOutreach, outreachHeldProblem } from '../../systems/outreachCommit';
import { fmtSupporters, supporterCount, supportersText } from '../../systems/supporters';
import { cardFace, ensureCardPartStyles, priceBadge, type CardPrice } from '../cards';
import { ensureClubOfferStyles } from '../cards/clubOffers';
import { currencyAmount } from '../clubLoop';
import { button, closeModal, el, openModal, openScreen, screenHead } from '../dom';
import { ensureDrillStyles } from './drills';
import { ensurePlayerTableStyles } from '../playerTable';

export const SUPPORTERS_TITLE = 'Supporters';

/**
 * The week's Snags, one part a line of `weeklyClubIncome`: "Each week: 4 from
 * buildings, 4 from the supporters (1 for every 300) and 2 from Nan's Scarf, 10 in
 * all." The sponsors and the scarf are named only while they pay.
 */
export function weeklySnagsText(income: WeeklyClubIncome): string {
  const parts = [`${income.buildings.snags} from buildings`, `${income.supporterSnags} from the supporters (1 for every ${SUPPORTERS_PER_SNAG})`,
    ...(income.sponsors.snags > 0 ? [`${income.sponsors.snags} from the sponsors`] : []),
    ...(income.scarfSnags > 0 ? [`${income.scarfSnags} from Nan's Scarf`] : []),
    ...(income.goldLacesSnags ? [`${income.goldLacesSnags} from Gold Laces`] : [])];
  return `Each week: ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}, ${income.total.snags} in all.`;
}

/** The Office tile's line: "1,230 supporters · 14 Snags". */
export function supportersStatus(state: Pick<GameState, 'reputation' | 'clubLoop'>): string {
  return `${supportersText(state.reputation)} supporters · ${state.clubLoop.snags} Snags`;
}

/** "+30 since the season started", "−60 since the season started", or level. */
export function seasonChangeText(state: Pick<GameState, 'reputation' | 'clubLoop'>): string {
  const d = supporterCount(state.reputation) - state.clubLoop.supporters.seasonStart;
  if (d === 0) return 'Level with the start of the season';
  return `${d > 0 ? '+' : '−'}${fmtSupporters(Math.abs(d))} since the season started`;
}

/** What a milestone brings in Stage 2: its gift, and the doors it opens. */
export function milestoneBrings(m: SupporterMilestone): string {
  const gift = `${m.giftSnags} Snags from the supporters' club`;
  // The sponsor the milestone opens (Stage 3b, #1023): it will take a sit-down on Office ▸ Sponsors.
  const sponsor = SPONSOR_IDS.map(id => SPONSORS[id]).find(d => d.unlock.kind === 'supporters' && d.unlock.milestone === m.id)?.name;
  if (m.id === 'standingRoom') return `${gift}, and the Grandstand opens`;
  if (m.id === 'gotASong') return `${gift}. The Razzle coach will take the job, Club Song Karaoke Night opens${sponsor ? `, and ${sponsor} will take a sit-down` : ''}`;
  return sponsor ? `${gift}, and ${sponsor} will take a sit-down` : gift;
}

/** The next milestone and how many short, or null when every one is reached. */
export function nextMilestone(state: Pick<GameState, 'reputation' | 'clubLoop'>): { milestone: SupporterMilestone; short: number } | null {
  const count = supporterCount(state.reputation);
  const m = SUPPORTER_MILESTONES.find(x => !state.clubLoop.supporters.reached.includes(x.id));
  return m ? { milestone: m, short: Math.max(0, m.supporters - count) } : null;
}

/**
 * "The board asks for top 4 this season. At 1,980 supporters the ask steps up to top 3."
 * When the count has already passed a step since the season's ask was set, it says so:
 * "…At today's count it would be top 4, and at 1,980 supporters top 3."
 */
export function boardAskText(state: GameState): string {
  const finals = state.objectives.find(o => o.kind === 'finals');
  const now = finals ? `The board asks for top ${finals.target} this season.` : 'The board sets its ladder ask when a season starts.';
  const c = state.competitions;
  const membership = c?.world ? divisionForClub(c.world, c.instances, state.clubId) : undefined;
  if (!membership) return now;
  const field = membership.instance.entrantIds;
  const today = leagueFinalsTop(state, field);
  const step = leagueAskStepUp(state, field);
  if (finals?.target !== undefined && today < finals.target)
    return `${now} At today's count it would be top ${today}${step ? `, and at ${supportersText(step.reputation)} supporters top ${step.top}` : ''}.`;
  return step ? `${now} At ${supportersText(step.reputation)} supporters the ask steps up to top ${step.top}.` : now;
}

/** The count's lines: what moves it, then what it already does. */
const OUTREACH_GAINS = [...new Set(Object.values(OUTREACH_DAYS).map(d => d.supporters))].sort((a, b) => a - b);
export const SUPPORTERS_MOVES = [
  'Results move them: a title, a top-four finish, finals wins, the board\'s objectives and cup wins bring them in; a bottom-four finish sends some home.',
  'News choices can win or lose a few.',
  `Each off-season the count settles ${Math.round(REP_DECAY * 100)}% of the way back toward ${supportersText(REP_BASELINE)}.`,
  `An outreach day brings ${OUTREACH_GAINS.map(n => fmtSupporters(n)).join(' or ')}.`,
];

function alreadyDoes(state: GameState): string[] {
  return [
    'The crowd: home crowds and the fans on the grounds follow the count. Match cash does not.',
    `Recruits: the free-agent list is about one rating point better for every 300 supporters above ${supportersText(REP_BASELINE)}, each time it refreshes.`,
    `The board: ${boardAskText(state)}`,
  ];
}

/** The school visit is a separate decision, not part of the price of outreach. */
export function outreachMissionForecast(state: Pick<GameState, 'week' | 'facilities' | 'clubLoop'>, snagsAfter: number): string {
  const mission = MISSIONS.showAndTell;
  const cost = missionCost(mission.id).snags;
  const nextWeek = state.week + 1;
  const lastWeek = MISSION_LAST_AWAY_WEEK - mission.weeks + 1;
  const placed = state.facilities.some(f => f.defId === mission.building);
  const timing = nextWeek < MISSION_FIRST_WEEK
    ? `This outreach is too early for Show and Tell. The first possible offer is Week ${MISSION_FIRST_WEEK}, after an outreach day.`
    : nextWeek > lastWeek ? 'This outreach is too late for a Show and Tell offer this season.'
      : `This outreach can lead to Show and Tell in Week ${nextWeek} if the club has a Canteen and the visit is available.`;
  const gear = missionGearOnOffer(state, mission.id);
  const short = Math.max(0, cost - snagsAfter);
  const bank = `Bank after this day: ${snagsAfter} Snags${short ? `, ${short} short before any weekly income` : ''}.`;
  return `${timing}${!placed ? ' No Canteen is placed.' : ''} The visit itself costs ${cost} Snags. ${bank}${gear ? ` The first completed visit brings back ${gearDef(gear).name}.` : ''}`;
}

const OUTREACH_ICONS: Readonly<Record<OutreachDayId, string>> = {
  chaosHour: 'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M9 10h.01M15 10h.01M9 15c2 2 4 2 6 0',
  sausageSizzle: 'M3 12h18M5 12c0 4 3 7 7 7s7-3 7-7M8 8c0-2 2-2 2-4M14 8c0-2 2-2 2-4',
  autographs: 'M4 20l12-12 4 4L8 24M14 6l4 4',
  nanDay: 'M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z',
  karaoke: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0M21 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
};

function outreachPrice(day: OutreachDayDef): CardPrice {
  return { kind: 'currency', currency: 'snags', amount: day.cost };
}

let selectedDay: OutreachDayId | null = null;

/** Open Office ▸ Supporters. Returns null (opening nothing) outside the club loop. */
export function openSupportersScreen(): HTMLElement | null {
  if (!clubLoopOn(getState())) return null;
  ensurePlayerTableStyles();
  ensureCardPartStyles();
  ensureClubOfferStyles();
  ensureDrillStyles();
  ensureSupportersStyles();
  let message = '';
  let receipt: OutreachPreview | null = null;

  const sub = el('div', { class: 'nrl-screen-sub nrl-drills-bank', attrs: { 'data-supporters-sub': '' } });
  const info = el('div', { class: 'nrl-sup-info', attrs: { 'data-supporters-info': '', tabindex: '0', 'aria-label': 'Supporters' } });
  const daysCol = el('div', { class: 'nrl-club-offers-grid', attrs: { role: 'group', 'aria-label': 'Outreach days' } });
  const status = el('p', { class: 'nrl-drills-status', attrs: { role: 'status', 'data-supporters-status': '' } });
  const summary = el('div', { class: 'nrl-drills-summary', attrs: { 'data-supporters-summary': '' } });
  const book = button('Book day', () => review(), { class: 'nrl-btn-primary' });
  book.setAttribute('data-supporters-book', '');
  const bar = el('div', { class: 'nrl-club-offers-bar' },
    el('div', { class: 'nrl-club-offers-details' }, summary, status), book);

  function dayCard(s: GameState, day: OutreachDayDef, block: OutreachBlock | null, held: string | undefined): HTMLElement {
    const gain = outreachGain(s, day);
    const effect = `+${gain.supporters} supporters${day.needsHomeGame ? ' · home weeks' : ''}`;
    const boost = gain.was === null ? undefined : `${SPONSORS.shedsFm.name} gave it a plug`;
    const why = block ? outreachBlockText(day, block) : held;
    const card = cardFace({
      family: 'Club', type: 'Outreach day', title: day.name, iconPath: OUTREACH_ICONS[day.id],
      ...(day.unlock.kind === 'building' ? { artTag: FACILITY_CATALOG[day.unlock.building].name } : {}),
      effect, ...(boost ? { hint: boost } : {}), promise: 'Book day', price: outreachPrice(day),
      ...(why ? { availability: { kind: 'refused', reason: why } } : {}),
      description: [effect, boost].filter(Boolean).join('. '),
    }, {
      selected: selectedDay === day.id,
      onSelect: () => {
        selectedDay = day.id;
        message = '';
        const state = getState();
        renderBar(state, outreachOptions(state));
      },
    });
    card.setAttribute('data-outreach-day', day.id);
    if (block) card.setAttribute('data-outreach-block', block.reason);
    card.querySelector('.nrl-cardpart-reason')?.setAttribute('data-outreach-why', '');
    const gainLine = card.querySelector('.nrl-cardpart-effect')!;
    gainLine.setAttribute('data-outreach-gain', String(gain.supporters));
    if (gain.was !== null) gainLine.replaceChildren(
      el('s', { class: 'nrl-loop-was', text: `+${gain.was}`, attrs: { 'aria-label': `Usually +${gain.was}` } }), ' ', effect);
    return card;
  }

  function renderInfo(s: GameState): void {
    const count = supporterCount(s.reputation);
    const next = nextMilestone(s);
    const reached = SUPPORTER_MILESTONES.filter(m => s.clubLoop.supporters.reached.includes(m.id));
    const income = weeklyClubIncome(s);
    info.replaceChildren(
      el('p', { class: 'nrl-sup-mick', text: 'That\'s the hill, coach. Feed them and they multiply.' }),
      el('div', { class: 'nrl-sup-count' },
        el('span', { class: 'nrl-sup-big nrl-num', text: fmtSupporters(count), attrs: { 'data-supporters-count': '' } }),
        el('span', { class: 'nrl-sup-label', text: ' supporters' })),
      el('p', { class: 'nrl-sup-line', text: seasonChangeText(s), attrs: { 'data-supporters-change': '' } }),
      el('h3', { class: 'nrl-sup-h', text: 'Milestones' }),
      next
        ? el('p', { class: 'nrl-sup-line', attrs: { 'data-supporters-next': next.milestone.id } },
          next.short > 0
            ? `Next: ${next.milestone.name} at ${fmtSupporters(next.milestone.supporters)}, ${fmtSupporters(next.short)} short. Brings ${milestoneBrings(next.milestone)}.`
            : `${next.milestone.name}: ${fmtSupporters(next.milestone.supporters)} reached. It lands when the week settles, and brings ${milestoneBrings(next.milestone)}.`)
        : el('p', { class: 'nrl-sup-line', text: 'Every milestone reached. The whole town knows the song.', attrs: { 'data-supporters-next': '' } }),
      el('p', { class: 'nrl-sup-line', attrs: { 'data-supporters-reached': '' } },
        reached.length ? `Reached: ${reached.map(m => m.name).join(', ')}.` : 'None reached yet.'),
      el('h3', { class: 'nrl-sup-h', text: 'Snags' }),
      el('p', { class: 'nrl-sup-line nrl-sup-snags' }, el('span', { text: 'Bank ' }), currencyAmount('snags', s.clubLoop.snags, { attr: 'data-supporters-snags' })),
      el('p', { class: 'nrl-sup-line', attrs: { 'data-supporters-weekly': '' } },
        weeklySnagsText(income)),
      el('h3', { class: 'nrl-sup-h', text: 'What moves the count' }),
      el('ul', { class: 'nrl-sup-list' }, ...SUPPORTERS_MOVES.map(t => el('li', { text: t }))),
      el('h3', { class: 'nrl-sup-h', text: 'What it already does' }),
      el('ul', { class: 'nrl-sup-list', attrs: { 'data-supporters-does': '' } }, ...alreadyDoes(s).map(t => el('li', { text: t }))));
  }

  function render(): void {
    const s = getState();
    if (!clubLoopOn(s)) return;
    sub.replaceChildren(el('span', { class: 'nrl-num', text: `${supportersText(s.reputation)} supporters` }), currencyAmount('snags', s.clubLoop.snags));
    renderInfo(s);
    const options = outreachOptions(s);
    const focused = document.activeElement?.getAttribute('data-outreach-day');
    const held = outreachHeldProblem(s)?.message;
    daysCol.replaceChildren(...options.map(o => dayCard(s, o.day, o.block, held)));
    renderBar(s, options);
    if (focused) daysCol.querySelector<HTMLElement>(`[data-outreach-day="${focused}"]`)?.focus({ preventScroll: true });
  }

  function renderBar(s: GameState, options: OutreachOption[]): void {
    for (const card of daysCol.querySelectorAll<HTMLElement>('[data-outreach-day]')) {
      const on = card.getAttribute('data-outreach-day') === selectedDay;
      card.setAttribute('aria-pressed', String(on));
      card.toggleAttribute('data-selected', on);
    }
    const picked = selectedDay ? options.find(o => o.day.id === selectedDay) : undefined;
    const blocked = options.find(o => o.block?.reason === 'too-soon' || o.block?.reason === 'full') ?? picked;
    const why = outreachHeldProblem(s)?.message ?? (blocked?.block ? outreachBlockText(blocked.day, blocked.block) : null);
    if (receipt && (receipt.at !== outreachNow(s) || receipt.at !== s.clubLoop.outreach.lastRun[receipt.dayId])) receipt = null;
    if (receipt) {
      summary.replaceChildren(
        el('span', { class: 'nrl-drills-sumlabel', text: `${OUTREACH_DAYS[receipt.dayId].name} done` }),
        el('span', { class: 'nrl-drills-sumline nrl-num', text: `${fmtSupporters(receipt.supportersBefore)} → ${fmtSupporters(receipt.supportersAfter)} supporters` }));
    } else if (picked) {
      const count = supporterCount(s.reputation);
      const after = Math.min(SUPPORTERS_TOP, count + outreachGain(s, picked.day).supporters);
      summary.replaceChildren(
        el('strong', { text: picked.day.name }),
        priceBadge(outreachPrice(picked.day), 'long'),
        ...(!why ? [
          el('span', { class: 'nrl-drills-sumline', attrs: { 'data-supporters-left': '' } },
            el('span', { class: 'nrl-drills-sumlabel', text: 'Left after ' }), currencyAmount('snags', s.clubLoop.snags - picked.day.cost)),
          el('span', { class: 'nrl-drills-sumline nrl-num', attrs: { 'data-supporters-after': '' } },
            `${fmtSupporters(count)} → ${fmtSupporters(after)}`),
        ] : []));
    } else {
      summary.replaceChildren(...(why ? [] : [el('span', { class: 'nrl-drills-sumlabel', text: 'One outreach day every three weeks. Pick one.' })]));
    }
    book.disabled = !picked || !!why;
    status.textContent = message || why || '';
    status.classList.toggle('nrl-drills-warn', !!(message || why));
  }

  function review(): void {
    if (!selectedDay) return;
    const captured = captureOutreachPreview(selectedDay);
    if (!captured.ok) { message = captured.message; render(); return; }
    openConfirm(captured.preview);
  }

  function previewLines(p: OutreachPreview, done: boolean): HTMLElement[] {
    return [
      el('div', { class: 'nrl-drills-dline', attrs: { 'data-outreach-supporters': '' } },
        el('span', { text: 'Supporters' }),
        el('span', { class: 'nrl-num' }, `${fmtSupporters(p.supportersBefore)} → ${fmtSupporters(p.supportersAfter)}`,
          el('span', { class: 'nrl-pos', text: ` +${fmtSupporters(p.supportersAfter - p.supportersBefore)}` }))),
      // Sheds FM's share of the day (#1021), already in the count above.
      ...(p.sponsorSupporters ? [el('div', { class: 'nrl-drills-dline', attrs: { 'data-outreach-sponsor': String(p.sponsorSupporters) } },
        el('span', { text: `${SPONSORS.shedsFm.name} gave it a plug` }), el('span', { class: 'nrl-num', text: `+${p.sponsorSupporters} of those` }))] : []),
      el('div', { class: 'nrl-drills-dline' }, el('span', { text: done ? 'Paid' : 'Price' }), currencyAmount('snags', p.cost)),
      ...p.milestones.map(m => el('div', { class: 'nrl-drills-dline', attrs: { 'data-outreach-milestone': m.id } },
        el('span', { text: done ? milestoneNoticeText(m) : `${m.name}: +${m.giftSnags} Snags from the supporters' club` }))),
      el('div', { class: 'nrl-drills-dline', attrs: { 'data-outreach-left': '' } }, el('span', { text: done ? 'Bank' : 'Left after' }), currencyAmount('snags', p.snagsAfter)),
    ];
  }

  function openConfirm(preview: OutreachPreview, notice = ''): void {
    const day = OUTREACH_DAYS[preview.dayId];
    const note = el('p', { class: `nrl-drills-status${notice ? ' nrl-drills-warn' : ''}`, text: notice, attrs: { role: 'status', 'data-outreach-confirm-status': '' } });
    const confirm = button('Confirm', () => {
      const result = confirmOutreach(preview);
      if (result.ok) {
        message = '';
        selectedDay = null;
        receipt = result.preview;
        closeModal();
        render();
        openApplied(result.preview);
        return;
      }
      if (result.reason === 'changed') { openConfirm(result.preview, result.message); return; }
      closeModal();
      message = result.message;
      render();
    }, { class: 'nrl-btn-primary' });
    confirm.setAttribute('data-outreach-confirm', '');
    const cancel = button('Cancel', () => closeModal(), { class: 'nrl-btn-outline' });
    cancel.setAttribute('data-outreach-cancel', '');
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': `Book ${day.name}`, 'data-outreach-dialog': '' } },
      el('h2', { text: `Book ${day.name}?` }),
      el('div', { class: 'nrl-drills-dlist' }, ...previewLines(preview, false),
        el('p', { class: 'nrl-drills-status', text: outreachMissionForecast(getState(), preview.snagsAfter), attrs: { 'data-outreach-mission-forecast': '' } })),
      note,
      el('div', { class: 'nrl-drills-actions' }, cancel, confirm)), { region: true, class: 'nrl-drills-modal' });
    confirm.focus();
  }

  function openApplied(preview: OutreachPreview): void {
    const day = OUTREACH_DAYS[preview.dayId];
    const done = button('Done', () => closeModal(), { class: 'nrl-btn-primary' });
    done.setAttribute('data-outreach-done', '');
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${day.name} done`, 'data-outreach-applied': '' } },
      el('h2', { text: `${day.name}: done` }),
      el('p', { class: 'nrl-drills-status', text: DONE_LINES[preview.dayId] }),
      el('div', { class: 'nrl-drills-dlist' }, ...previewLines(preview, true)),
      el('div', { class: 'nrl-drills-actions' }, done)), { region: true, class: 'nrl-drills-modal' });
    done.focus();
  }

  const screen = el('div', { class: 'nrl-screen nrl-drills nrl-supporters nrl-club-offers', attrs: { 'data-supporters-screen': '', 'data-screen-action-bar': '' } },
    screenHead(SUPPORTERS_TITLE, { sub }),
    el('div', { class: 'nrl-sup-body' }, daysCol, info),
    bar);
  const off = bus.on('state:changed', () => { if (screen.isConnected) render(); });
  openScreen(screen, off, 'supporters');
  render();
  return screen;
}

/** The line after a day, one per day. */
const DONE_LINES: Readonly<Record<OutreachDayId, string>> = {
  chaosHour: 'Thirty under-9s, one ball, no rules. Their parents are coming back.',
  sausageSizzle: 'The queue went past the servo. Onions everywhere.',
  autographs: 'The lads signed caps, shirts and one bloke\'s ute.',
  nanDay: 'Sixty new faces and one pitch invasion by a woman with a thermos.',
  karaoke: 'The club song, eleven times. The town knows the words now.',
};

const SUPPORTERS_STYLE_ID = 'nrl-supporters-styles';
function ensureSupportersStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(SUPPORTERS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SUPPORTERS_STYLE_ID;
  style.textContent = SUPPORTERS_CSS;
  document.head.appendChild(style);
}

export const SUPPORTERS_CSS = `
.nrl-sup-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-sup-info { display: flex; flex-direction: column; gap: 4px; padding: 8px 6px 4px; }
.nrl-sup-mick { margin: 0; font-size: 0.8125rem; font-style: italic; color: var(--nrl-text-2); }
.nrl-sup-count { display: flex; align-items: baseline; gap: 4px; }
.nrl-sup-big { font-family: var(--nrl-f-num); font-size: 1.75rem; font-weight: 700; color: var(--nrl-accent); line-height: 1; }
.nrl-sup-label { font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
.nrl-sup-h { margin: 6px 0 0; font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-muted); font-weight: 700; }
.nrl-sup-line { margin: 0; font-size: 0.8125rem; line-height: 1.3; color: var(--nrl-text); overflow-wrap: anywhere; }
.nrl-sup-snags { display: flex; align-items: center; gap: 6px; }
.nrl-sup-list { margin: 0; padding-left: 1.1em; font-size: 0.75rem; line-height: 1.3; color: var(--nrl-text-2); display: flex; flex-direction: column; gap: 2px; }
`;
