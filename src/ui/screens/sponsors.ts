// src/ui/screens/sponsors.ts — Office ▸ Sponsors (#1023, docs/specs/club-loop-stage-3b-sponsors.md;
// the card look is #1104, docs/specs/ui-cards.md §6). Club loop careers only (League, Card Week
// off). The board and bank sit beside the catalogue of sponsor cards. The selected sponsor's
// action opens the existing commit preview; Take sign down stands in for a signed sponsor (#1062).
import { bus } from '../../core/events';
import { getState, type GameState } from '../../core/state';
import { drillDef } from '../../data/drills';
import { gearDef } from '../../data/gear';
import { FINANCE_TIERS } from '../../data/financeRules';
import { lunchOfferSponsor, MISSIONS } from '../../data/missions';
import { SIGN_DOWN_COPY, SPONSOR_GAGS, SPONSOR_SIGNED_LINES } from '../../data/sponsorCopy';
import { LUNCH_SPONSOR_IDS, SIGN_SPACES, SPONSORS, type SponsorDef, type SponsorId, type SponsorPerk } from '../../data/sponsors';
import { clubLoopOn } from '../../systems/clubLoop';
import { CURRENCY_LABEL } from '../../data/facility';
import { matchIncomeTier } from '../../systems/matchIncome';
import { offerLastWeek } from '../../systems/missionOffers';
import {
  captureRenewalPreview, confirmRenewal, captureSignDownPreview, captureSitDownPreview, confirmSignDown, confirmSitDown, signDownHeldProblem, sitDownHeldProblem,
} from '../../systems/sponsorCommit';
import {
  renewalPrice, renewalsDue, signSpaces, sitDownUsed, sponsorBoardLevel, sponsorOptions, sponsorPayAmount, sponsorPerkOn, sponsorSeasonPaid, sponsorWeekly,
  type SignDownPreview, type SitDownPreview, type SponsorMissing, type SponsorOption,
} from '../../systems/sponsors';
import { fmtSupporters } from '../../systems/supporters';
import { fmtMoney } from '../../utils/money';
import { cardFace, ensureCardPartStyles, priceBadge, type CardCurrencyAmount } from '../cards';
import { currencyAmount, gearIcon } from '../clubLoop';
import { button, closeModal, el, openModal, openScreen, screenHead } from '../dom';
import { openBuildScreen } from './build';
import { ensureDrillStyles } from './drills';
import { openMissionsScreen } from './missions';
import { ensurePlayerTableStyles } from '../playerTable';

export const SPONSORS_TITLE = 'Sponsors';

/** Mick, at the top of the screen. */
export const SPONSORS_MICK = 'Sponsors, coach. You don\'t ask them for money. You turn up with a tray of snags and let them think it was their idea.';
/** Over the greyed list, with no Sponsor Board. */
export const NO_BOARD_TEXT = 'Build a Sponsor Board. Nobody signs with a club that has nowhere to hang the sign.';
/** Every sign space taken. */
export const BOARD_FULL_TEXT = 'The board\'s full, coach. Either buy a bigger board or stop being so popular.';
/** After a sit-down that did not sign. */
const STEP_LINE = 'They took the snags and kept talking. That\'s a yes so far.';

const SPONSOR_ICONS: Record<SponsorId, string> = {
  dazzasUtes: 'M4 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M2 16v-5l3-4h7v4h8l2 3v2',
  wanderingDimSim: 'M3 12h18a9 9 0 0 1-18 0zM8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4',
  dummyHalfPizza: 'M12 21L3 6c6-3 12-3 18 0zM9 10h.01M14 12h.01M12 16h.01',
  shedsFm: 'M4 9h16v11H4zM8 9l8-5M8 14a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M14 13h3M14 16h3',
  crackinBacks: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 8v8M8 12h8',
  studsAndDuds: 'M3 6h8v6l9 3c1 .3 2 1 2 3v2H3zM3 17h19M11 12l-2 2M14 13l-2 2',
  boltsAndAll: 'M8 3h8l5 9-5 9H8l-5-9zM8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0',
  bigRegs: 'M3 16c0 5 7 5 7 0V8a4 4 0 0 1 8 0v3h3M15 7h.01M18 11v4M6 18v2',
};

function sitDownPrice(def: SponsorDef): CardCurrencyAmount {
  return { kind: 'currency', currency: 'snags', amount: def.price };
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The Office tile's line: "1 of 3 signs up · 14 Snags", or "No Sponsor Board · 14 Snags". */
export function sponsorsStatus(state: Pick<GameState, 'clubLoop' | 'facilities'>): string {
  const spaces = signSpaces(state);
  const signed = state.clubLoop.sponsors.signed.length;
  return `${spaces ? `${Math.min(signed, spaces)} of ${plural(spaces, 'sign')} up` : 'No Sponsor Board'} · ${state.clubLoop.snags} Snags`;
}

/** The match base of the league the club is in: what the sponsors' percentages are of. */
export function clubMatchBase(state: GameState): number {
  return FINANCE_TIERS[matchIncomeTier(state)].matchBase;
}

/** "$160 a match", "$320 a home game", "$400 a win", or "No cash". */
export function sponsorPayText(def: Pick<SponsorDef, 'pay'>, matchBase: number): string {
  const amount = sponsorPayAmount(def, matchBase);
  if (!def.pay || amount === null) return 'No cash';
  return `${fmtMoney(amount)} ${def.pay.when === 'home' ? 'a home game' : def.pay.when === 'win' ? 'a win' : 'a match'}`;
}

/** A perk in a line: "Chase the Ute costs 6 Protein, not 8". */
export function sponsorPerkText(perk: SponsorPerk): string {
  switch (perk.kind) {
    case 'drillPrice': {
      const drill = drillDef(perk.drill);
      const usual = drill?.cost.electrolytes;
      const name = drill?.name ?? 'A drill';
      // "Ice baths cost", "Chase the Ute costs".
      const verb = /[^s]s$/.test(name) ? 'cost' : 'costs';
      return `${name} ${verb} ${perk.electrolytes} ${CURRENCY_LABEL.electrolytes}${usual === undefined ? '' : `, not ${usual}`}`;
    }
    case 'weekly': return `+${perk.amount} ${CURRENCY_LABEL[perk.currency]} a week`;
    case 'winElectrolytes': return `A feed after a win: +${perk.amount} ${CURRENCY_LABEL.electrolytes}`;
    case 'outreachSupporters': return `Every outreach day brings ${perk.amount} more supporters`;
    case 'buildDiscount': return `Buildings and upgrades cost ${perk.percent}% less`;
    // The pair itself is the sponsor's gear line (sponsorGearText).
    case 'boots': return 'A pair of boots for the kit bag';
  }
}

/** The gear a sponsor hands over when it signs, with what it does: "Industrial Strapping Tape for the kit bag. An injured wearer heals one extra week each week." Null for a sponsor with none. */
export function sponsorGearText(def: Pick<SponsorDef, 'gear'>): string | null {
  if (!def.gear) return null;
  const item = gearDef(def.gear);
  return `${item.name} for the kit bag. ${item.effect}`;
}

/** What a sponsor gives, a line each: its perk, then its gear. The store's perk is its boots, so its gear line stands alone. */
export function sponsorGivesLines(def: Pick<SponsorDef, 'perk' | 'gear'>): { perk: string | null; gear: string | null } {
  const gear = sponsorGearText(def);
  return { perk: def.perk.kind === 'boots' && gear ? null : `${sponsorPerkText(def.perk)}.`, gear };
}

/** How a locked sponsor unlocks, with what is still to go: supporters, or its quest and count. */
export function sponsorUnlockLine(state: Pick<GameState, 'league' | 'facilities'>, m: SponsorMissing): string {
  if (m.kind === 'supporters') return m.need > 0
    ? `Opens at ${fmtSupporters(m.supporters)} supporters: ${fmtSupporters(m.need)} to go`
    // The count is there; the milestone is marked by the slot that settles.
    : `${fmtSupporters(m.supporters)} supporters reached. Opens when the week settles`;
  const p = m.progress;
  const count = `${p.count} of ${p.target}`;
  switch (m.quest) {
    case 'winDerby': return `${p.name} (${count})`;
    case 'outreachDays': return `${p.name}: ${count} outreach days`;
    case 'physioCentre': return state.facilities.some(f => f.defId === 'physioCentre')
      ? `${p.name}: Physio Centre placed. Opens when the week settles`
      : `${p.name}: place a Physio Centre (${count})`;
  }
}

/** Why a sponsor can't be approached, as the screen says it; null when it can. Signed is not a reason here. */
export function sponsorWhyText(state: Pick<GameState, 'league' | 'facilities'>, o: Pick<SponsorOption, 'block' | 'missing'>): string | null {
  const block = o.block;
  if (!block || block.reason === 'signed') return null;
  switch (block.reason) {
    // With no board a locked sponsor still says how it unlocks.
    case 'no-board': return o.missing ? sponsorUnlockLine(state, o.missing) : 'Needs a Sponsor Board';
    case 'locked': return sponsorUnlockLine(state, block.missing);
    case 'at-lunch': return 'He’s at lunch with them now';
    case 'no-space': return block.boardLevel === null ? BOARD_FULL_TEXT
      : `${BOARD_FULL_TEXT} A level ${block.boardLevel} board holds ${SIGN_SPACES[block.boardLevel]} signs.`;
    case 'too-soon': return 'One sit-down a week, coach. Next one once this week settles';
    case 'short': return `Need ${block.need} more Snags`;
  }
}

/** The board's lines: spaces used and free (and any signed sponsor left without one), then what the next level adds. */
export function signSpaceLines(state: Pick<GameState, 'clubLoop' | 'facilities'>): string[] {
  const level = sponsorBoardLevel(state);
  const spaces = signSpaces(state);
  const signed = state.clubLoop.sponsors.signed.length;
  if (level === 0) return [`No Sponsor Board, so no sign spaces. A level 1 board holds ${SIGN_SPACES[1]} signs.`];
  const used = Math.min(signed, spaces);
  const over = signed - used;
  const next = SIGN_SPACES[level + 1];
  return [
    `Sign spaces: ${used} of ${spaces} used, ${spaces - used || 'none'} free.`,
    ...(over > 0 ? [`${plural(over, 'signed sponsor has', 'signed sponsors have')} no space: no cash and no perk until the board has room.`] : []),
    next === undefined ? `Level ${level} is as big as the board gets.` : `A level ${level + 1} board holds ${next}: ${next - spaces} more.`,
  ];
}

/** Whether a sit-down can still run this week, in a line. */
export function sitDownLine(state: GameState): string {
  const held = sitDownHeldProblem(state);
  if (held) return held.message;
  if (sponsorBoardLevel(state) === 0) return 'No sit-downs until there\'s a Sponsor Board.';
  return sitDownUsed(state)
    ? 'This week\'s sit-down is done. The next one can run once this week settles.'
    : 'One sit-down a week, across all sponsors. This week\'s is still to run.';
}

/** "2 Snags and 3 Electrolytes", what the signed sponsors add each week; null when nothing. */
export function sponsorWeeklyText(state: GameState): string | null {
  const weekly = sponsorWeekly(state);
  const parts = (['electrolytes', 'smarts', 'snags'] as const).filter(c => weekly[c] > 0).map(c => `${weekly[c]} ${CURRENCY_LABEL[c]}`);
  return parts.length ? parts.join(' and ') : null;
}

/**
 * The confirm's lines for taking a sign down (#1062), each with its test hook: what
 * stops, that they can be courted again, the gear that stays (if any), and what
 * happens to the space: who goes up in its place, a space freed, or none.
 */
export function signDownLines(p: SignDownPreview): [key: 'stops' | 'back' | 'gear' | 'space', text: string][] {
  const def = SPONSORS[p.sponsorId];
  const space = p.slidesIn ? SIGN_DOWN_COPY.slidesIn(SPONSORS[p.slidesIn].name)
    : p.freesSpace ? SIGN_DOWN_COPY.frees : !p.hadSpace ? SIGN_DOWN_COPY.noSpace : null;
  return [
    ['stops', SIGN_DOWN_COPY.stops(def.pay !== null)],
    ['back', SIGN_DOWN_COPY.back],
    ...(p.gearKept ? [['gear', SIGN_DOWN_COPY.gear(gearDef(p.gearKept).name)] as ['gear', string]] : []),
    ...(space ? [['space', space] as ['space', string]] : []),
  ];
}

let selected: SponsorId | null = null;

/** Open Office ▸ Sponsors. Returns null (opening nothing) outside the club loop. */
export function openSponsorsScreen(): HTMLElement | null {
  if (!clubLoopOn(getState())) return null;
  ensurePlayerTableStyles();
  ensureCardPartStyles();
  ensureDrillStyles();
  ensureSponsorsStyles();
  let message = '';

  const sub = el('div', { class: 'nrl-screen-sub nrl-drills-bank', attrs: { 'data-sponsors-sub': '' } });
  const info = el('div', { class: 'nrl-sup-info nrl-spon-info', attrs: { 'data-sponsors-info': '', tabindex: '0', 'aria-label': 'Sponsors' } });
  const list = el('div', { class: 'nrl-spon-cards', attrs: { role: 'group', 'aria-label': 'Sponsor cards', 'data-sponsors-list': '' } });
  const status = el('p', { class: 'nrl-drills-status', attrs: { role: 'status', 'data-sponsors-status': '' } });
  const summary = el('div', { class: 'nrl-spon-summary', attrs: { 'data-sponsors-summary': '' } });
  const gag = el('p', { class: 'nrl-spon-gag', attrs: { 'data-sponsors-gag': '' } });
  const sit = button('Sit down', () => review(), { class: 'nrl-btn-primary' });
  sit.setAttribute('data-sponsors-sit', '');
  const build = button('Build Sponsor Board', () => openBuildScreen(undefined, 'club'), { class: 'nrl-btn-primary' });
  build.setAttribute('data-sponsors-build', '');
  // In SIT DOWN's place while a signed sponsor is picked (#1062).
  const drop = button('Take sign down', () => reviewDrop(), { class: 'nrl-btn-outline' });
  drop.setAttribute('data-sponsor-drop', '');
  drop.hidden = true;
  const renew = button('', () => { if (selected) reviewRenewal(selected); }, { class: 'nrl-btn-primary' });
  const renewAll = button('', () => reviewRenewal('all'), { class: 'nrl-btn-outline' });
  const bar = el('div', { class: 'nrl-spon-action' },
    el('div', { class: 'nrl-spon-action-copy' }, summary, gag, status), sit, build, renew, drop);

  /** The bar as pips and words: "▮▯ 1 of 2 sit-downs". */
  function stepBar(steps: number, total: number): HTMLElement {
    const pips = el('span', { class: 'nrl-spon-pips', attrs: { 'aria-hidden': 'true' } });
    for (let i = 1; i <= total; i++) pips.append(el('i', i <= steps ? { class: 'nrl-spon-pip-on' } : {}));
    return el('span', { class: 'nrl-spon-bar', attrs: { 'data-sponsor-bar': `${steps}/${total}` } }, pips,
      el('span', { class: 'nrl-num', text: `${steps} of ${plural(total, 'sit-down')}` }));
  }

  function sponsorCard(o: SponsorOption, s: GameState, base: number, paid: number | undefined, lunchBy?: number): HTMLElement {
    const def = o.sponsor;
    const noBoard = o.block?.reason === 'no-board';
    const locked = noBoard || o.block?.reason === 'locked';
    const why = sponsorWhyText(s, o);
    const gives = sponsorGivesLines(def);
    const pay = sponsorPayText(def, base);
    const hasSteps = o.unlocked && !noBoard && !o.signed;
    const signed = !o.signed ? undefined
      : s.clubLoop.sponsors.renewed[def.id] !== s.season ? `Lapsed · Renew: ${renewalPrice(def.id, matchIncomeTier(s))} Snags`
      : sponsorPerkOn(s, def.id) ? `Renewed for season ${s.season}${paid ? ` · ${fmtMoney(paid)} this season` : ''}`
        : `Renewed for season ${s.season}. No sign space: no cash and no perk until the board has room`;
    const lunchName = MISSIONS.longLunch.name;
    const lunch = lunchBy !== undefined ? `${lunchName} invitation · take it by Week ${lunchBy} · up to 2 steps`
      : !locked && !o.signed && LUNCH_SPONSOR_IDS.some(id => id === def.id) && !s.clubLoop.sponsors.lunched.includes(def.id)
        ? `${lunchName} needs a half-full bar, at least 2 steps to go and a free sign space.` : null;
    const node = cardFace({
      family: 'Club',
      type: 'Sponsor',
      title: def.name,
      artTag: def.what,
      iconPath: SPONSOR_ICONS[def.id],
      facts: [[pay]],
      ...(gives.perk ? { effect: gives.perk } : {}),
      ...(hasSteps ? { price: sitDownPrice(def) } : {}),
      ...(signed ? { promise: signed } : {}),
      // Sponsor unlocks use the amber reason panel, like the other sit-down refusals.
      ...(why ? { availability: { kind: 'refused', reason: why } } : {}),
      description: [def.what, pay, gives.perk, gives.gear,
        signed ? `${signed}. Manage sign.` : hasSteps ? `${o.steps} of ${plural(def.sitDowns, 'sit-down')}` : null,
        lunch].filter(Boolean).join(' · '),
    }, {
      selected: def.id === selected,
      onSelect: () => {
        selected = def.id;
        message = '';
        render(def.id);
        if (o.signed && !drop.disabled) (renew.hidden ? drop : renew).focus();
      },
    });
    node.setAttribute('data-sponsor', def.id);
    node.setAttribute('data-sponsor-state', o.signed ? 'signed' : o.block?.reason ?? 'open');
    node.querySelector('.nrl-cardpart-facts')?.setAttribute('data-sponsor-pays', '');
    node.querySelector('.nrl-cardpart-effect')?.setAttribute('data-sponsor-perk', '');
    node.querySelector('.nrl-cardpart-reason')?.setAttribute('data-sponsor-why', '');
    node.querySelector('.nrl-cardpart-promise')?.setAttribute('data-sponsor-signed', '');
    if (hasSteps) node.querySelector('.nrl-cardpart-foot')?.prepend(stepBar(o.steps, def.sitDowns));
    const body = node.querySelector('.nrl-cardpart-body');
    if (gives.gear && def.gear) body?.append(el('span', {
      class: 'nrl-cardpart-effect', attrs: { 'data-sponsor-gear': def.gear },
    }, gearIcon(def.gear), gives.gear));
    if (signed) body?.append(el('span', { class: 'nrl-spon-manage', text: 'Manage sign ▸' }));
    if (lunch) body?.append(el('span', { class: 'nrl-cardpart-hint', text: lunch, attrs: { 'data-sponsor-lunch': '' } }));
    if (lunchBy === undefined) return node;
    const view = button('View lunch offer', () => {
      selected = def.id;
      openMissionsScreen(() => openSponsorsScreen(), { label: SPONSORS_TITLE, offer: 'longLunch' });
    }, { class: 'nrl-btn-outline' });
    view.setAttribute('data-sponsor-lunch-offer', def.id);
    return el('div', { class: 'nrl-spon-invited' }, node, view);
  }

  function renderInfo(s: GameState): void {
    const season = sponsorSeasonPaid(s);
    const signed = s.clubLoop.sponsors.signed;
    const weekly = sponsorWeeklyText(s);
    const due = renewalsDue(s);
    if (due.length >= 2) {
      const tier = matchIncomeTier(s);
      renewAll.textContent = `Renew all (${due.reduce((sum, id) => sum + renewalPrice(id, tier), 0)} Snags)`;
    }
    info.replaceChildren(
      ...(due.length ? [el('p', { class: 'nrl-sup-line', text: 'Sponsor deals are up for renewal.' })] : []),
      ...(due.length >= 2 ? [renewAll] : []),
      el('p', { class: 'nrl-sup-mick', text: SPONSORS_MICK }),
      el('h3', { class: 'nrl-sup-h', text: 'The board' }),
      ...signSpaceLines(s).map((t, i) => el('p', { class: 'nrl-sup-line', text: t, attrs: i === 0 ? { 'data-sponsors-spaces': '' } : { 'data-sponsors-board': '' } })),
      el('h3', { class: 'nrl-sup-h', text: 'Snags' }),
      el('p', { class: 'nrl-sup-line nrl-sup-snags' }, el('span', { text: 'Bank ' }), currencyAmount('snags', s.clubLoop.snags, { attr: 'data-sponsors-snags' })),
      el('p', { class: 'nrl-sup-line', text: sitDownLine(s), attrs: { 'data-sponsors-week': '' } }),
      el('h3', { class: 'nrl-sup-h', text: 'What they bring' }),
      el('p', { class: 'nrl-sup-line', attrs: { 'data-sponsors-paid': '' } },
        // A sign taken down (#1062) keeps what it paid on the season's total.
        signed.length || season.total ? `Signed sponsors have paid ${fmtMoney(season.total)} this season.` : 'Nobody\'s signed yet, so nobody\'s paid.'),
      ...(season.paid.length > 1 ? [el('ul', { class: 'nrl-sup-list', attrs: { 'data-sponsors-paid-list': '' } },
        ...season.paid.map(p => el('li', { text: `${SPONSORS[p.id].name}: ${fmtMoney(p.amount)}` })))] : []),
      // Big Reg's Electrolytes are paid with the week and show nowhere else.
      ...(weekly ? [el('p', { class: 'nrl-sup-line', text: `Each week the sponsors add ${weekly}.`, attrs: { 'data-sponsors-weekly': '' } })] : []),
      el('p', { class: 'nrl-sup-line nrl-spon-note', text: 'Renew each season to keep the cash and perk. Lapsed sponsors keep their space and you keep their gear.' }));
  }

  function render(focusSponsor?: SponsorId): void {
    const s = getState();
    if (!clubLoopOn(s)) return;
    const spaces = signSpaces(s);
    sub.replaceChildren(
      el('span', { class: 'nrl-num', text: spaces ? `${Math.min(s.clubLoop.sponsors.signed.length, spaces)} of ${plural(spaces, 'sign')} up` : 'No Sponsor Board' }),
      currencyAmount('snags', s.clubLoop.snags));
    renderInfo(s);
    const options = sponsorOptions(s);
    const base = clubMatchBase(s);
    const paid = new Map(sponsorSeasonPaid(s).paid.map(p => [p.id, p.amount]));
    const lunch = s.clubLoop.missions.offers.find(o => o.missionId === 'longLunch');
    const lunchBy = lunch ? offerLastWeek(s, lunch) : 0;
    const host = lunchBy >= s.week ? lunchOfferSponsor(lunch?.why) : null;
    const scrollTop = list.scrollTop;
    const focused = focusSponsor ?? document.activeElement?.getAttribute('data-sponsor');
    list.replaceChildren(
      ...(spaces ? [] : [el('p', { class: 'nrl-spon-noboard', text: NO_BOARD_TEXT, attrs: { 'data-sponsors-noboard': '' } })]),
      ...options.map(o => sponsorCard(o, s, base, paid.get(o.sponsor.id), o.sponsor.id === host && !o.signed ? lunchBy : undefined)));
    const picked = selected ? options.find(o => o.sponsor.id === selected) : undefined;
    const held = sitDownHeldProblem(s);
    const open = picked && !picked.block;
    summary.replaceChildren(...(picked ? [el('strong', { text: picked.sponsor.name }), ...(open ? [
      el('span', { class: 'nrl-num', attrs: { 'data-sponsors-after': '' } },
        `${picked.steps} of ${picked.sponsor.sitDowns} → ${picked.steps + 1} of ${picked.sponsor.sitDowns}${picked.steps + 1 >= picked.sponsor.sitDowns ? ' · signs' : ''}`),
      priceBadge(sitDownPrice(picked.sponsor), 'long'),
      el('span', { class: 'nrl-drills-sumline', attrs: { 'data-sponsors-left': '' } }, el('span', { class: 'nrl-drills-sumlabel', text: 'Left after' }),
        currencyAmount('snags', s.clubLoop.snags - picked.sponsor.price)),
    ] : [])] : ['One sit-down a week. Pick a sponsor.']));
    gag.textContent = picked ? SPONSOR_GAGS[picked.sponsor.id] : '';
    const dropHeld = picked?.signed ? signDownHeldProblem(s) : null;
    const lapsed = !!picked?.signed && renewalsDue(s).includes(picked.sponsor.id);
    const why = lapsed ? 'Lapsed. No cash or perk until renewed.' : picked?.signed ? dropHeld?.message ?? SPONSOR_SIGNED_LINES[picked.sponsor.id]
      : picked?.block?.reason === 'no-board' ? NO_BOARD_TEXT
        : (open ? held?.message : null) ?? (picked ? sponsorWhyText(s, picked) : null);
    sit.disabled = !open || !!held;
    // A signed sponsor picked: TAKE SIGN DOWN in SIT DOWN's place (#1062).
    sit.hidden = !spaces || !!picked?.signed;
    renew.hidden = !lapsed;
    if (picked && !renew.hidden) renew.textContent = `Renew: ${renewalPrice(picked.sponsor.id, matchIncomeTier(s))} Snags`;
    build.hidden = !!spaces || !!picked?.signed;
    drop.hidden = !picked?.signed;
    drop.disabled = !!dropHeld;
    status.textContent = message || (why ?? '');
    status.classList.toggle('nrl-drills-warn', !!message || !!dropHeld || (!!why && !picked?.signed));
    list.scrollTop = scrollTop;
    if (focused) list.querySelector<HTMLElement>(`[data-sponsor="${focused}"]`)?.focus({ preventScroll: true });
  }

  function reviewRenewal(target: SponsorId | 'all'): void {
    const result = captureRenewalPreview(target);
    if (!result.ok) { message = result.message; render(); return; }
    const p = result.preview;
    const title = target === 'all' ? `Renew all ${p.ids.length} deals?` : `Renew ${SPONSORS[target].name}?`;
    const confirm = button('Confirm', () => {
      const saved = confirmRenewal(p);
      closeModal();
      message = saved.ok ? '' : saved.message;
      render();
    }, { class: 'nrl-btn-primary' });
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-label': title } },
      el('h2', { text: title }),
      el('p', { text: `${p.price} Snags · ${p.snagsAfter} Snags left after renewal.` }),
      el('p', { text: 'Signs on the board start earning again immediately. No back pay.' }),
      el('div', { class: 'nrl-drills-actions' }, button('Cancel', () => closeModal()), confirm)),
    { region: true, class: 'nrl-drills-modal' });
    confirm.focus();
  }

  function review(): void {
    if (!selected) return;
    const captured = captureSitDownPreview(selected);
    if (!captured.ok) { message = captured.message; render(); return; }
    openConfirm(captured.preview);
  }

  /** What the sponsor pays and gives, on the step that signs. */
  function signLines(p: SitDownPreview): HTMLElement[] {
    if (!p.signs) return [];
    const base = clubMatchBase(getState());
    // The gear it hands over, by name and effect; the store's perk is that pair of boots, so one line says both.
    const perk = p.signs.gear && p.signs.perk.kind === 'boots' ? null : sponsorPerkText(p.signs.perk);
    return [
      el('div', { class: 'nrl-drills-dline', attrs: { 'data-sitdown-pays': '' } },
        el('span', { text: 'Pays' }), el('span', { class: 'nrl-num', text: p.signs.pay ? `${sponsorPayText(p.signs, base)}, from the next kick-off` : 'No cash' })),
      ...(perk ? [el('div', { class: 'nrl-drills-dline nrl-spon-gives', attrs: { 'data-sitdown-gives': '' } },
        el('span', { text: 'Gives' }), el('span', { text: perk }))] : []),
    ];
  }

  function previewLines(p: SitDownPreview, done: boolean): HTMLElement[] {
    // Lead the receipt with the prize so it stays visible above Done on a short phone.
    const item = p.signs?.gear ? gearDef(p.signs.gear) : null;
    const gear = item ? el('div', { class: 'nrl-drills-dline nrl-spon-gear', attrs: { 'data-sitdown-gear': item.id } },
      el('span', { text: 'Kit bag' }),
      el('span', {}, gearIcon(item.id, { size: done ? 48 : 16 }),
        el('span', {}, el('strong', { text: item.name }), `. ${item.effect}`))) : null;
    return [
      ...(done && gear ? [gear] : []),
      el('div', { class: 'nrl-drills-dline', attrs: { 'data-sitdown-bar': '' } },
        el('span', { text: 'The bar' }),
        el('span', { class: 'nrl-num' }, `${p.stepsBefore} of ${p.sitDowns} → ${p.stepsAfter} of ${p.sitDowns}`,
          // The step that signs says so on the bar, so what it pays and gives fit under it on a phone.
          ...(p.signs ? [el('span', { class: 'nrl-pos', text: done ? ' · signed' : ' · signs them', attrs: { 'data-sitdown-signs': '' } })] : []))),
      // The price and what is left share a row.
      el('div', { class: 'nrl-drills-dline' }, el('span', { text: done ? 'Paid' : 'Price' }),
        el('span', { class: 'nrl-loop-balance' }, currencyAmount('snags', p.price),
          el('span', { class: 'nrl-drills-sumlabel', text: done ? 'Bank' : 'Left after' }), currencyAmount('snags', p.snagsAfter, { attr: 'data-sitdown-left' }))),
      ...signLines(p),
      ...(!done && gear ? [gear] : []),
    ];
  }

  function openConfirm(preview: SitDownPreview, notice = ''): void {
    const def = SPONSORS[preview.sponsorId];
    const note = el('p', { class: `nrl-drills-status${notice ? ' nrl-drills-warn' : ''}`, text: notice, attrs: { role: 'status', 'data-sitdown-confirm-status': '' } });
    const confirm = button('Confirm', () => {
      const result = confirmSitDown(preview);
      if (result.ok) {
        message = '';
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
    confirm.setAttribute('data-sitdown-confirm', '');
    const cancel = button('Cancel', () => closeModal(), { class: 'nrl-btn-outline' });
    cancel.setAttribute('data-sitdown-cancel', '');
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': `Sit down with ${def.name}`, 'data-sitdown-dialog': '' } },
      el('h2', { text: `Sit down with ${def.name}?` }),
      el('div', { class: 'nrl-drills-dlist' }, ...previewLines(preview, false)),
      note,
      el('div', { class: 'nrl-drills-actions' }, cancel, confirm)), { region: true, class: 'nrl-drills-modal' });
    confirm.focus();
  }

  function reviewDrop(): void {
    if (!selected) return;
    const captured = captureSignDownPreview(selected);
    if (!captured.ok) { message = captured.message; render(); return; }
    openDropConfirm(captured.preview);
  }

  /** Taking a sign down (#1062): what stops, that they can come back, the gear that stays, and the space. */
  function openDropConfirm(preview: SignDownPreview, notice = ''): void {
    const def = SPONSORS[preview.sponsorId];
    const note = el('p', { class: `nrl-drills-status${notice ? ' nrl-drills-warn' : ''}`, text: notice, attrs: { role: 'status', 'data-sponsor-drop-status': '' } });
    const confirm = button(SIGN_DOWN_COPY.confirm, () => {
      const result = confirmSignDown(preview);
      if (result.ok) {
        message = '';
        closeModal();
        render();
        return;
      }
      if (result.reason === 'changed') { openDropConfirm(result.preview, result.message); return; }
      closeModal();
      message = result.message;
      render();
    }, { class: 'nrl-btn-primary' });
    confirm.setAttribute('data-sponsor-drop-confirm', '');
    const cancel = button('Cancel', () => closeModal(), { class: 'nrl-btn-outline' });
    cancel.setAttribute('data-sponsor-drop-cancel', '');
    const title = SIGN_DOWN_COPY.title(def.name);
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-sponsor-drop-dialog': '' } },
      el('h2', { text: title }),
      el('div', { class: 'nrl-spon-drop-lines' }, ...signDownLines(preview).map(([key, text]) => el('p', {
        class: 'nrl-drills-status', attrs: { [`data-sponsor-drop-${key}`]: '' },
      }, ...(key === 'gear' && preview.gearKept ? [gearIcon(preview.gearKept)] : []), text))),
      note,
      el('div', { class: 'nrl-drills-actions' }, cancel, confirm)), { region: true, class: 'nrl-drills-modal' });
    confirm.focus();
  }

  function openApplied(preview: SitDownPreview): void {
    const def = SPONSORS[preview.sponsorId];
    const done = button('Done', () => closeModal(), { class: 'nrl-btn-primary' });
    done.setAttribute('data-sitdown-done', '');
    const modal = preview.signs?.gear ? 'nrl-drills-modal nrl-spon-gear-receipt' : 'nrl-drills-modal';
    const title = preview.signs ? `${def.name}: signed` : `${def.name}: ${preview.stepsAfter} of ${preview.sitDowns}`;
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-sitdown-applied': preview.signs ? 'signed' : 'step' } },
      el('h2', { text: title }),
      el('p', { class: 'nrl-drills-status', text: preview.signs ? SPONSOR_SIGNED_LINES[def.id] : STEP_LINE }),
      el('div', { class: 'nrl-drills-dlist' }, ...previewLines(preview, true)),
      el('div', { class: 'nrl-drills-actions' }, done)), { region: true, class: modal });
    done.focus();
  }

  const screen = el('div', { class: 'nrl-screen nrl-drills nrl-sponsors', attrs: { 'data-sponsors-screen': '' } },
    screenHead(SPONSORS_TITLE, { sub }),
    el('div', { class: 'nrl-drills-body nrl-spon-body' }, info, list),
    bar);
  const off = bus.on('state:changed', () => { if (screen.isConnected) render(); });
  openScreen(screen, off, 'sponsors');
  render();
  return screen;
}

const SPONSORS_STYLE_ID = 'nrl-sponsors-styles';
function ensureSponsorsStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(SPONSORS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SPONSORS_STYLE_ID;
  style.textContent = SUPPORTERS_INFO_CSS + SPONSORS_CSS;
  document.head.appendChild(style);
}

/** The Supporters screen's left column, which this screen shares (its sheet may never have opened). */
const SUPPORTERS_INFO_CSS = `
.nrl-spon-info { min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 4px; padding-right: 4px; }
.nrl-spon-info .nrl-sup-mick { margin: 0; font-size: 0.8125rem; font-style: italic; color: var(--nrl-text-2); }
.nrl-spon-info .nrl-sup-h { margin: 6px 0 0; font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-muted); font-weight: 700; }
.nrl-spon-info .nrl-sup-line { margin: 0; font-size: 0.8125rem; line-height: 1.3; color: var(--nrl-text); overflow-wrap: anywhere; }
.nrl-spon-info .nrl-sup-snags { display: flex; align-items: center; gap: 6px; }
.nrl-spon-info .nrl-sup-list { margin: 0; padding-left: 1.1em; font-size: 0.75rem; line-height: 1.3; color: var(--nrl-text-2); display: flex; flex-direction: column; gap: 2px; }
`;

/** The Drills screen's two columns: the board and the bank (scrolls), then the eight sponsors. */
export const SPONSORS_CSS = `
.nrl-sponsors .nrl-drills-bank { flex-wrap: wrap; }
.nrl-sponsors .nrl-screen-titles { flex-wrap: wrap; column-gap: 10px; row-gap: 2px; }
.nrl-spon-body { grid-template-columns: minmax(0, 24%) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); gap: 10px; }
.nrl-spon-cards {
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, 148px);
  align-content: start;
  align-items: start;
  gap: 16px 10px;
  padding: 16px 6px 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding: 16px 0 6px;
}
.nrl-spon-invited { display: grid; min-width: 0; gap: 4px; }
.nrl-spon-invited > .nrl-btn { font-size: .75rem; }
.nrl-spon-gag { margin: 0; font-size: .75rem; font-style: italic; color: var(--nrl-text-2); line-height: 1.25; }
.nrl-spon-gag:empty { display: none; }
.nrl-spon-cards [data-sponsor-signed] { color: var(--nrl-pos); }
.nrl-spon-manage { font-weight: 700; color: var(--nrl-accent); }
.nrl-spon-bar { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 2px; font-size: .625rem; }
.nrl-spon-pips { display: inline-flex; gap: 2px; }
.nrl-spon-pips i { width: 9px; height: 6px; border-radius: 1px; box-shadow: inset 0 0 0 1px var(--nrl-outline, var(--nrl-line)); }
.nrl-spon-pips i.nrl-spon-pip-on { background: var(--nrl-cardpart-family); box-shadow: none; }
.nrl-spon-noboard { grid-column: 1 / -1; margin: 0; font-weight: 600; color: var(--nrl-neg); line-height: 1.3; }
.nrl-spon-note { color: var(--nrl-text-2); font-size: .75rem; }
.nrl-spon-gives { align-items: baseline; }
.nrl-spon-gives > span:last-child { text-align: right; }
.nrl-spon-gear > span:first-child { flex: none; }
.nrl-spon-gear > span:last-child { display: flex; align-items: center; gap: 6px; text-align: right; }
[data-sitdown-applied] .nrl-spon-gear > span:last-child { text-align: left; }
/* The Kit bag notification sits behind the receipt. Neither its rows nor
   their outer frame need an empty spacer above Done. */
.nrl-spon-gear-receipt .nrl-toast-reserve::after { content: none; }
@media (max-height: 400px) {
  .nrl-modal.nrl-spon-gear-receipt { padding-block: 8px; }
  .nrl-spon-gear-receipt .nrl-drills-status { margin-top: 0; }
  .nrl-drills-modal [data-sitdown-dialog], .nrl-spon-gear-receipt .nrl-drills-dialog { gap: 3px; }
  [data-sitdown-dialog] .nrl-drills-dline, .nrl-spon-gear-receipt .nrl-drills-dline { min-height: 28px; padding-block: 2px; }
}
.nrl-spon-action {
  flex: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--nrl-line);
}
.nrl-spon-action:has(> .nrl-btn-primary:not([hidden]) ~ [data-sponsor-drop]:not([hidden])) { grid-template-columns: minmax(0, 1fr) auto auto; }
.nrl-spon-info > .nrl-btn { flex: none; min-height: 44px; height: auto; white-space: normal; padding: 4px; }
.nrl-spon-action-copy { display: grid; min-width: 0; gap: 2px; overflow-wrap: anywhere; }
.nrl-spon-action .nrl-drills-status { margin: 0; }
.nrl-spon-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; }
.nrl-spon-action > .nrl-btn, .nrl-spon-invited > .nrl-btn {
  min-height: 44px;
  height: auto;
  white-space: normal;
}
.nrl-spon-action > .nrl-btn[hidden] { display: none; }
@media (max-width: 480px) {
  .nrl-spon-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, min(24%, 120px)) minmax(0, 1fr); gap: 4px; }
  .nrl-spon-action > .nrl-btn { max-width: 9.5rem; }
}
.nrl-spon-drop-lines { display: flex; flex-direction: column; gap: 4px; }
.nrl-spon-drop-lines > p { margin: 0; }
`;
