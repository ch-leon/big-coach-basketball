/**
 * Call ensureCardPartStyles() when mounting a view. cardFace(view, options) and
 * miniCard(view, options) become single buttons with onSelect. The screen's
 * bottom bar owns the action and can use priceBadge(price, 'long').
 * cardBack('face' | 'mini') shows the same face-down card for any item.
 *
 * Start with { family, type, title }. Add only the display data you have:
 * Player — player: { overall, cardName, position, age, portraitSrc }, facts: [[wage]]
 * Trait — effect, badTrait or bandWord: 'Headline trait'
 * Gear — facts: [[wearer]], hint: source, promise: 'Worn'
 * Staff — facts: [[weeklyWage]], price: appointmentFee
 * Attack coach — type: 'Attack coach', facts: [[weeklyWage]], hint: unlock
 * Set play — facts: [[{ kind: 'pill', text: iq }]], hint: when
 * Facility — picture, level: { current }, artTag: footprint, facts: [[currencyOutput]], hint: drillsOpened
 * Sponsor — picture, facts: [[condition]], price: { kind: 'pays', amount }
 * Mission — artTag: timeAway, effect: reward, hint: requirement
 * Outreach day — picture, effect: supporterGain, promise: 'Book day', price: mixedCost
 * Drill — picture, bandWord: venue, effect: gain, price: currencyCost
 * Choice — bandWord: 'Default', facts: [[surePill, riskPill]], effect: outcome
 * Decree — tier, effect, promise: 'Rest of season'
 * Cash — tier, price: { kind: 'gain', amount }
 * Booster — tier, effect, promise: 'Next match'
 * Recovery — type: 'Fatigue relief' or 'Injury repair', tier, effect
 * Training — tier, effect, promise: 'On one player'
 * Blueprint — type: 'Facility', tier, effect, promise: 'Unlocks build'
 * Specialty — type: 'Specialty', tier, effect and price
 */
import { playerCardTier, starsForOverall } from '../../data/player';
import { currencyAmount, gearIcon } from '../clubLoop';
import { el } from '../dom';
import { starsEl, starsLabel } from '../parts';
import { pictureCanvas } from './picture';
import { formatCardPrice, priceBadge } from './price';
import type { CardFact, CardOptions, CardView } from './view';

export { cardPartStyles, CARD_FAMILY_COLOURS, CARD_TIER_FRAMES, ensureCardPartStyles } from './styles';
export { formatCardPrice, priceBadge, type CardCurrencyAmount, type CardPrice } from './price';
export type { CardPicture } from './picture';
export type { CardAvailability, CardFact, CardOptions, CardView } from './view';

const TIER_WORD = { common: 'Common', rare: 'Rare', gold: 'Gold' } as const;
const FAMILY_PATH = {
  Squad: 'M8 3l4 2 4-2 5 4-3 4-2-1v10H7V10l-2 1-3-4z',
  Club: 'M3 21h18M5 21V9l7-5 7 5v12M10 21v-6h4v6',
  Matchday: 'M4 13a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 9v4l3 2M9 2h6',
  Special: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z',
} as const;
const LEVEL_WORDS = ['0', 'I', 'II', 'III'] as const;

function icon(pathData: string, className: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', pathData);
  svg.append(path);
  return svg;
}

function fact(part: CardFact): HTMLElement {
  if (typeof part === 'string') return el('span', { text: part });
  if (part.kind === 'currency') return currencyAmount(part.currency, part.amount, { was: part.was ?? null, suffix: part.suffix ?? '' });
  return el('span', { class: 'nrl-cardpart-pill', text: part.text, attrs: { 'data-tone': part.tone ?? 'plain' } });
}

/** His height as the face prints it, or '' when the card gives none. */
const heightOf = (player: NonNullable<CardView['player']>): string =>
  player.heightText ?? (player.heightCm === undefined ? '' : `${player.heightCm} cm`);

function pips(level: NonNullable<CardView['level']>, next: string | undefined): HTMLElement {
  return el('span', {
    class: 'nrl-cardpart-pips',
    attrs: { role: 'img', 'aria-label': `Level ${LEVEL_WORDS[level.current]}${next ? `, upgrades to ${next}` : ''}` },
  }, ...[1, 2, 3].map(step => el('span', {
    attrs: { 'data-pip': step <= level.current ? 'on' : next && step === level.current + 1 ? 'next' : 'off' },
  })));
}

function buildCard(view: CardView, size: 'face' | 'mini', options: CardOptions): HTMLElement {
  const { player, level, availability } = view;
  const mini = size === 'mini';
  const state = availability?.kind;
  const unknown = state === 'uncollected';
  const reason = availability && 'reason' in availability ? availability.reason : undefined;
  const next = level?.upgrading ? LEVEL_WORDS[level.current + 1] : undefined;
  const { tier, fiveStar } = player ? playerCardTier(player.overall) : { tier: view.tier, fiveStar: false };
  const tierWord = tier && TIER_WORD[tier];
  const price = state === 'locked' ? undefined : view.price;
  const priceText = price && formatCardPrice(price);
  const label = unknown
    ? `${view.type}, Not collected yet`
    : [view.type, tierWord, player?.cardName ?? view.title, priceText].filter(Boolean).join(', ');
  const overall = player ? Math.round(player.overall) : undefined;
  const rating = player ? starsForOverall(player.overall) : undefined;
  const playerDescription = player && rating !== undefined
    ? [player.cardName && view.title, starsLabel(rating), `Overall rating ${overall}`,
        player.age === undefined ? undefined : `Age ${player.age}`,
        heightOf(player)].filter(Boolean).join(', ')
    : undefined;
  const description = unknown ? undefined : [reason, state === 'kept' && 'Kept', playerDescription, view.description]
    .filter(Boolean).join('. ');
  const chip: CardView['chip'] = next ? { text: `Upgrade → ${next}`, tone: 'upgrade' } : view.chip;

  const card = el(options.onSelect ? 'button' : 'span', {
    class: `nrl-cardpart nrl-cardpart-${size}`,
    attrs: {
      'aria-label': label,
      'data-family': view.family,
      ...(options.onSelect ? { type: 'button', 'aria-pressed': String(!!options.selected) } : { role: 'group' }),
      // Unavailable cards stay focusable and selectable so the reason is reachable and
      // the screen's bar can explain it (spec §5) or open the player page (spec §6).
      ...(options.onSelect && state ? { 'aria-disabled': 'true' } : {}),
      ...(state ? { 'data-state': state } : {}),
      ...(options.selected ? { 'data-selected': '' } : {}),
      ...(tier && !unknown ? { 'data-tier': tier } : {}),
      ...(fiveStar && !unknown ? { 'data-five-star': '' } : {}),
      ...(view.badTrait && !unknown ? { 'data-bad-trait': '' } : {}),
      ...(description ? { 'aria-description': description } : {}),
    },
    ...(options.onSelect ? { onClick: options.onSelect } : {}),
  });

  const picture = unknown ? undefined : view.picture;
  const art = el('span', { class: 'nrl-cardpart-art' });
  // Nothing sits over finished art. Its level, tag and chip go in a row underneath.
  const marks = picture ? el('span', { class: 'nrl-cardpart-caption' }) : art;
  if (unknown) {
    art.append(el('span', { class: 'nrl-cardpart-question', text: '?', attrs: { 'aria-hidden': 'true' } }));
  } else {
    if (picture) {
      art.setAttribute('data-has-picture', '');
      art.append(pictureCanvas(picture));
    } else if (player?.portraitSrc && state !== 'locked') {
      art.append(el('img', { class: 'nrl-cardpart-portrait', attrs: { alt: '', src: player.portraitSrc } }));
    } else if (view.gearId) {
      art.append(gearIcon(view.gearId, { size: 48, locked: state === 'locked' }));
    } else {
      art.append(icon(view.iconPath ?? FAMILY_PATH[view.family], 'nrl-cardpart-icon'));
    }
    const tag = tierWord ?? view.artTag;
    if (player?.position && !mini) art.append(el('span', { class: 'nrl-cardpart-position', text: player.position }));
    if (level) marks.append(pips(level, next));
    if (tag && !mini) marks.append(el('span', { class: 'nrl-cardpart-tag', text: tag }));
    if (chip) marks.append(el('span', {
      class: 'nrl-cardpart-chip',
      text: chip.text,
      attrs: { 'data-tone': chip.tone ?? 'plain' },
    }));
  }

  const inner = el('span', { class: 'nrl-cardpart-inner' },
    el('span', { class: 'nrl-cardpart-band' },
      el('span', { class: 'nrl-cardpart-type' }, icon(FAMILY_PATH[view.family], 'nrl-cardpart-glyph'), view.type),
      ...(!unknown && view.bandWord && !mini ? [el('span', { class: 'nrl-cardpart-band-word', text: view.bandWord })] : [])),
    ...(!unknown && view.ribbon && !mini ? [el('span', { class: 'nrl-cardpart-ribbon', text: view.ribbon })] : []),
    art,
    ...(picture && marks.children.length ? [marks] : []));
  card.append(inner);
  if (unknown) return card;

  const body = el('span', { class: 'nrl-cardpart-body' }, el('span', { class: 'nrl-cardpart-title', text: view.title }));
  inner.append(body);
  if (!mini) {
    if (player && rating !== undefined) body.append(el('span', { class: 'nrl-cardpart-facts' },
      starsEl(rating, { size: 10 }), el('span', { text: `Overall ${overall}` }),
      ...(player.age === undefined ? [] : [el('span', { text: `Age ${player.age}` })]),
      ...(heightOf(player) ? [el('span', { text: heightOf(player) })] : [])));
    for (const row of view.facts ?? []) body.append(el('span', { class: 'nrl-cardpart-facts' }, ...row.map(fact)));
    if (view.effect) body.append(el('span', { class: 'nrl-cardpart-effect', text: view.effect }));
    if (view.hint) body.append(el('span', { class: 'nrl-cardpart-hint', text: view.hint }));

    const promise = next && !level?.takesSlot ? 'No hand slot' : view.promise;
    if (promise || price) inner.append(el('span', { class: 'nrl-cardpart-foot' },
      ...(promise ? [el('span', { class: 'nrl-cardpart-promise', text: promise })] : []),
      ...(price ? [priceBadge(price)] : [])));
    if (tier === 'rare' || tier === 'gold') inner.append(el('span', { class: 'nrl-cardpart-foil', attrs: { 'aria-hidden': 'true' } }));
  }
  if (reason) inner.append(el('span', { class: 'nrl-cardpart-reason', text: reason }));
  if (state === 'kept') inner.append(el('span', { class: 'nrl-cardpart-stamp', text: 'Kept' }));
  return card;
}

export function cardFace(view: CardView, options: CardOptions = {}): HTMLElement {
  return buildCard(view, 'face', options);
}

export function miniCard(view: CardView, options: CardOptions = {}): HTMLElement {
  return buildCard(view, 'mini', options);
}

export function cardBack(size: 'face' | 'mini' = 'face'): HTMLElement {
  return el('span', { class: `nrl-cardpart nrl-cardpart-${size} nrl-cardpart-back`, attrs: { role: 'img', 'aria-label': 'Face-down card' } },
    el('span', { class: 'nrl-cardpart-inner' },
      el('span', { class: 'nrl-cardpart-mark' }, 'Big', el('span', { text: 'Coach' }))));
}
