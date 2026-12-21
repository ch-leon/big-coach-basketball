import { getActiveSlot } from '../../core/save';
import { BOARD } from '../../config';
import { bus } from '../../core/events';
import { getState, type CardHistoryEntry, type GameState } from '../../core/state';
import { cardFor, deckCards, deckVersion } from '../../data/rogueliteDeck';
import { CARD_WEEK, type CardDef } from '../../data/cards';
import { PLAYS_BY_ID } from '../../data/plays';
import { recruitSignature } from '../../data/rogueliteSpecialists';
import { decreeDetail } from '../../systems/rogueliteDecrees';
import { lineupBoosterLabels, preparationPreview } from '../../systems/matchBoosters';
import { STAFF_CARD_SOURCE_LABEL } from '../../systems/cardWeekStaff';
import { overallRating } from '../../data/player';
import { ROMAN, TRAITS, traitLevel, type TraitLevel } from '../../data/traits';
import { captureCardSession, activeCard, cancelPreparation, pickBlocked, strikeText, openingCardAction, openingCardView, useOpeningCard } from '../../systems/cardWeek';
import { foundingPartnerships } from '../../systems/foundingPartnerships';
import { partnershipHint } from '../foundingPartnerships';
import { expenseSummary } from '../../systems/clubExpenses';
import { nextWageQuote, pendingOldBoysDay } from '../../systems/oldBoysDay';
import { fmtMoney } from '../../utils/money';
import { POSITION_SHORT } from '../../systems/lineup';
import { staffTitle } from '../../systems/staff';
import { sponsorProgressLine, sponsorResultLine } from '../../systems/sponsorDeals';
import { ensureCardStyles } from '../cardWeek';
import { cardAction, cardFacts, cardProblem, cardWeekFaceView, cardWeekPlayer } from '../cardWeekPresentation';
import { cardSnapshot, duplicateCardMotion, takeCardMotion } from '../cardMotion';
import { iceBathsMotion } from '../weeklyFatigue';
import { openCardPlayReview } from '../cardPlayReview';
import { CARD_FAMILY_COLOURS, cardFace, miniCard, type CardView } from '../cards';
import { button, closeScreen, el, hintScroll, openScreen } from '../dom';
import { restoreFocusWhenUncovered } from '../orientation';

interface ActiveFace {
  def: CardDef | undefined;
  level: TraitLevel;
  text: string;
  recruit?: Pick<CardView, 'player' | 'title'>;
}

function activeFaces(state: GameState): ActiveFace[] {
  const cw = state.cardWeek!;
  const players = new Map(state.squad.map(p => [p.id, p]));
  const newestFirst = [...cw.active].reverse();
  return [
    ...cw.cardPlayers.flatMap(id => {
      const player = players.get(id);
      if (!player) return [];
      const recruit = newestFirst.find(c => (c.kind === 'player' || c.kind === 'dilemma') && c.playerId === id);
      const signature = recruitSignature(recruit?.cardId ?? '', player.position);
      const trait = recruit?.kind === 'player' && traitLevel(player.traits, signature) ? ` · ${TRAITS[signature].name}` : '';
      const spells = player.clubHistory?.spells ?? [];
      const origin = spells[spells.length - 2];
      const fromClubId = recruit && 'playerId' in recruit && 'fromClubId' in recruit ? recruit.fromClubId : undefined;
      const sourceId = fromClubId ?? (recruit?.cardId.startsWith('steal-player:') ? origin?.clubId : undefined);
      const source = sourceId && (state.league.clubs.find(c => c.id === sourceId)?.name ?? sourceId);
      const def = recruit && cardFor(state, recruit.cardId);
      const originLine = source ? `From ${source}` : 'Joined from a card';
      const rating = overallRating(player);
      return [{
        def, level: recruit?.level ?? 1,
        ...(def?.kind === 'player' ? {
          recruit: { player: cardWeekPlayer(player, rating, def.title), title: player.name },
          text: originLine + trait,
        } : {
          text: `${player.name} · ${originLine} · ${POSITION_SHORT[player.position]} · ${Math.round(rating)}${trait}`,
        }),
      }];
    }),
    ...cw.cardTraits.flatMap(({ playerId, trait }) => {
      const player = players.get(playerId);
      const level = player && traitLevel(player.traits, trait);
      const def = deckCards(deckVersion(state), 'match').find(card => card.kind === 'trait' && card.trait === trait);
      return player && level ? [{ def, level, text: `${TRAITS[trait].name} ${ROMAN[level]} on ${player.name}` }] : [];
    }),
    ...cw.active.flatMap(card => {
      if (activeCard(state, card.cardId) !== card) return [];
      const def = cardFor(state, card.cardId);
      const level = card.level;
      if (card.kind === 'staff') {
        const discount = (1 - CARD_WEEK.STAFF_WAGE_FACTOR[card.level]) * 100;
        return [{ def, level, text: `${card.member.name} · ${staffTitle(card.member)}${discount ? ` · Wage −${discount}%` : ''}` }];
      }
      if (def?.kind === 'decree') {
        const detail = decreeDetail(state, def.id, cw.decree?.playerId);
        return [{ def, level, text: detail ? `${def.effect} ${detail}` : def.effect }];
      }
      if (card.kind === 'setPlay') return [{ def, level, text: PLAYS_BY_ID[card.playId].name }];
      return [];
    }),
  ];
}

const HISTORY_ACTION: Record<NonNullable<CardHistoryEntry['action']>, string> = {
  take: 'Took', play: 'Played', discard: 'Discarded', pass: 'Passed a pick', expire: 'Pick expired', reroll: 'Rerolled a pick',
};

function historyLine(state: GameState, entry: CardHistoryEntry): string {
  const match = state.competitions?.instances.find(instance => instance.season === entry.season && instance.definition.format.kind === 'league'
    && instance.fixtures.some(f => f.slot === entry.week && (f.homeId === state.clubId || f.awayId === state.clubId)));
  const fixture = match?.fixtures.find(f => f.slot === entry.week && (f.homeId === state.clubId || f.awayId === state.clubId));
  const stage = fixture && match?.definition.stages.find(s => s.id === fixture.stageId);
  const date = fixture && stage
    ? stage.kind === 'knockout' ? `${stage.name} · Round ${fixture.round}` : `Round ${fixture.round}`
    : `Week ${entry.week}`;
  const action = entry.action ?? (entry.cardId === 'pass' ? 'pass' : 'take');
  const card = ['take', 'play', 'discard'].includes(action) ? ` ${cardFor(state, entry.cardId)?.title ?? entry.cardId}` : '';
  const r = entry.expense;
  const receipt = r && cardFor(state, entry.cardId)?.kind === 'clubExpense'
    ? ` · ${expenseSummary(r)} · Normal ${fmtMoney(r.normal)} · Other discounts ${fmtMoney(r.otherDiscount)} · Max ${fmtMoney(r.limit)}` : '';
  return `Season ${entry.season} · ${date} · ${entry.cardId === 'decree-pick' ? 'Decree pick expired' : HISTORY_ACTION[action]}${card}${receipt}`;
}

function inPlayBoosters(state: GameState): { title: string; detail: string }[] {
  const labels = lineupBoosterLabels(state);
  return (state.cardWeek?.matchBoosters ?? []).flatMap(({ cardId, playerId, level }) => {
    const card = cardFor(state, cardId);
    const player = state.squad.find(member => member.id === playerId);
    if (!card || !player) return [];
    return [{ title: `${card.title} ${ROMAN[level]}`, detail: `${player.name} · ${labels.get(playerId) ?? 'Next match'}` }];
  });
}

const STAFF_SUPPLY = {
  welfare: 'Recovery cards',
  attackCoach: 'Set plays',
  assistantCoach: 'Training cards',
  analyst: 'Boosters',
} as const;

function staffCards(state: GameState): HTMLElement {
  const suppliers = state.staff.flatMap(member => {
    const role = member.role;
    if (role !== 'welfare' && role !== 'attackCoach' && role !== 'assistantCoach' && role !== 'analyst') return [];
    const remaining = CARD_WEEK.STAFF_SUPPLY_MATCHES - (member.cardSupplyMatches ?? 0);
    const supply = remaining > 0 ? `${remaining} League ${remaining === 1 ? 'match' : 'matches'} until due` : 'Due in an eligible pick';
    const waiting = state.cardWeek!.offers.some(offer => offer.cards.some(card =>
      card.staffSource === role && !offer.keptCardIds.includes(card.cardId)));
    return [el('p', {},
      el('strong', { text: staffTitle(member) }), ` · ${STAFF_SUPPLY[role]} · ${supply}`,
      ...(waiting ? [` · Card waiting from ${STAFF_CARD_SOURCE_LABEL[role]}`] : []))];
  });
  return el('section', { class: 'nrl-in-play-panel' },
    el('h3', { text: 'Staff cards' }),
    suppliers.length ? el('div', {}, ...suppliers) : el('p', { text: 'No staff supplying cards yet.' }));
}

export function openInPlaySheet(): HTMLElement | null {
  const currentSession = captureCardSession();
  if (!getState().cardWeek) return null;
  ensureCardStyles();
  if (!document.getElementById('nrl-in-play-styles')) {
    document.head.append(el('style', { text: IN_PLAY_CSS, attrs: { id: 'nrl-in-play-styles' } }));
  }
  const opener = document.activeElement as HTMLElement | null;
  const heading = el('h2', { text: 'In play', attrs: { tabindex: '-1' } });
  const close = button('✕', closeScreen, { class: 'nrl-screen-x' });
  close.setAttribute('aria-label', 'Close');
  const content = el('div', { class: 'nrl-in-play-content', attrs: { 'data-cards-screen': '' } });
  hintScroll(content);
  const screen = el('section', { class: 'nrl-screen nrl-in-play-screen' },
    el('header', { class: 'nrl-in-play-head' }, heading, close), content);
  let selected: string | undefined;
  let historyOpen = false;
  let problem = '';

  const render = (): void => {
    if (!currentSession()) return;
    const state = getState();
    const cw = state.cardWeek;
    if (!cw) return;
    const blocked = pickBlocked(state);
    content.replaceChildren();
    if (problem) content.append(el('p', { class: 'nrl-card-problem', text: problem, attrs: { role: 'alert' } }));

    const opening = state.roguelite?.opening;
    const left = el('div', { class: 'nrl-in-play-main' });
    if (opening?.confirmed && opening.remaining.length) {
      const cards = [...opening.pack, ...opening.library].filter(card => opening.remaining.includes(card.cardId));
      const faces = cards.map((card, index) => openingCardView(state, card, index));
      const face = faces.find(card => card.cardId === selected);
      const section = el('section', {}, el('h3', { text: `Opening cards · ${cards.length} left` }));
      const choices = el('div', { class: 'nrl-in-play-opening' });
      for (const card of faces) {
        const mini = miniCard(cardWeekFaceView(card, null), { selected: card === face, onSelect: () => {
          selected = card.cardId;
          problem = '';
          render();
          content.querySelector<HTMLElement>('[data-opening-card][aria-pressed="true"]')?.focus({ preventScroll: true });
        } });
        mini.setAttribute('data-opening-card', card.cardId);
        choices.append(mini);
      }
      section.append(choices);
      if (face) {
        const refusal = blocked ?? face.refusal;
        const large = cardFacts(face, refusal);
        const act = (action: 'play' | 'take' | 'discard', player?: string): boolean => {
          if (!currentSession()) return false;
          const before = getState();
          const source = cardSnapshot(large);
          const held = before.cardWeek?.hand.findIndex(card => card.cardId === face.cardId) ?? -1;
          const twin = source && face.upgrade && !player
            ? cardSnapshot(document.querySelector<HTMLElement>(`[data-tray-slot="${held}"] > .nrl-cardpart`))
              ?? { box: source.box, node: cardFacts(face, null) }
            : undefined;
          const result = useOpeningCard(face.cardId, action, player);
          problem = result.ok ? '' : result.reason;
          if (result.ok) selected = undefined;
          render();
          (content.querySelector<HTMLElement>('[data-opening-card]') ?? heading).focus({ preventScroll: true });
          const after = getState();
          if (source && result.ok && action === 'take' && after.cardWeek!.hand.length > before.cardWeek!.hand.length) {
            const index = after.cardWeek!.hand.length - 1;
            takeCardMotion(source, document.querySelector<HTMLElement>(`[data-tray-slot="${index}"]`),
              CARD_FAMILY_COLOURS[face.family]);
          } else if (result.ok && action !== 'discard' && twin && face.level !== 1 && face.kind !== 'player') {
            duplicateCardMotion(source, twin, face.level);
          }
          if (result.ok && action === 'play' && face.cardId === 'iceBaths') iceBathsMotion(before, after);
          return result.ok;
        };
        const take = blocked ?? openingCardAction(state, face.cardId, 'take');
        const cannotTake = typeof take === 'string' ? take : null;
        const play = cardAction('Play', () => {
          if (face.targets || face.kind === 'player') {
            openCardPlayReview(state, face, id => openingCardAction(state, face.cardId, 'play', id), id => act('play', id), undefined, large);
          } else act('play');
        }, refusal, true);
        play.setAttribute('data-opening-play', '');
        section.append(el('div', { class: 'nrl-in-play-selection' },
          large,
          el('div', {},
            el('div', { class: 'nrl-card-buttons' }, play,
              cardAction('Move to hand', () => act('take'), cannotTake),
              cardAction('Discard', () => act('discard'), blocked)),
            ...partnershipHint(foundingPartnerships(state, opening.pack.length), face.cardId),
            ...(cannotTake && cannotTake !== refusal ? [cardProblem(cannotTake)] : []))));
      }
      left.append(section);
    }

    const active = activeFaces(state).map(({ def, level, text, recruit }) => def
      ? cardFace({
        family: def.family, type: def.type, tier: def.tier,
        title: def.title, ...recruit, effect: text,
        ...(recruit?.player?.position ? { facts: [[recruit.player.position]] } : {}),
        ...(def.kind === 'decree' ? { promise: 'Rest of season' } : { level: { current: level } }),
      })
      : el('p', { text }));
    const pending = cw.preparation;
    const prep = pending && cardFor(state, pending.cardId);
    if (prep?.kind === 'preparation' && pending?.season === state.season) {
      const slot = getActiveSlot();
      const plan = preparationPreview(state, prep.id, true);
      const reason = blocked ?? (cw.hand.length >= CARD_WEEK.HAND_CAP ? 'Free a hand slot to cancel.' : null);
      const back = cardAction('Cancel preparation', () => {
        if (!currentSession()) return;
        const result = cancelPreparation(state, slot);
        if (!result.ok) { problem = result.reason; render(); }
      }, reason);
      back.setAttribute('data-cancel-preparation', '');
      const names = pending.playerIds.map(id => state.squad.find(p => p.id === id)?.name ?? 'Left the club');
      left.append(el('section', { class: 'nrl-in-play-panel', attrs: { 'data-active-preparation': '' } },
        el('h3', { text: `${prep.title} · One game` }), el('p', { text: prep.effect }),
        ...(typeof plan === 'string' ? [el('p', { text: names.join(' · ') }), cardProblem(plan)] : [
          el('strong', { text: plan.match }), ...plan.rows.map(row => el('p', { text: `${row.name} · ${row.label}` })),
        ]),
        el('p', { text: 'Waits for an eligible match this season.' }), back, ...(reason ? [cardProblem(reason)] : [])));
    }
    const sponsor = cw.sponsorDeal;
    const sponsorDef = sponsor && cardFor(state, sponsor.cardId);
    if (sponsor && sponsorDef?.kind === 'sponsor') {
      active.unshift(el('div', { attrs: { 'data-active-sponsor': '' } }, cardFace({
        family: sponsorDef.family, type: sponsorDef.type, tier: sponsorDef.tier, title: sponsorDef.title,
        effect: sponsorProgressLine(state, false)!, price: { kind: 'pays', amount: sponsor.payout },
      })));
    }
    if (pendingOldBoysDay(state)) {
      const next = nextWageQuote(state);
      active.push(el('p', { class: 'nrl-in-play-boost', attrs: { 'data-active-old-boys': '' } },
        el('strong', { text: 'Old Boys’ Day' }), next
          ? ` · ${expenseSummary(next)} Estimated grant ${fmtMoney(next.saving)}.`
          : ' · Waiting for your next played League fixture. Expires this season.'));
    }
    active.push(...inPlayBoosters(state).map(({ title, detail }) => el('p', { class: 'nrl-in-play-boost', attrs: { 'data-active-booster': '' } },
      el('strong', { text: title }), ` · ${detail}`)));
    left.append(el('section', { attrs: { 'data-cards-active': '' } }, el('h3', { text: 'Active' }),
      active.length ? el('div', { class: 'nrl-in-play-active' }, ...active) : el('p', { text: 'No active cards.' }),
      ...(cw.sponsorResult?.season === state.season && cardFor(state, cw.sponsorResult.cardId)
        ? [el('p', { text: sponsorResultLine(cw.sponsorResult) })] : [])));

    const { count: strikes, log } = cw.strikes;
    const lastStrike = log[log.length - 1];
    const dots = '●'.repeat(Math.min(strikes, 3)) + '○'.repeat(Math.max(0, 3 - strikes));
    const history = el('details', { class: 'nrl-in-play-panel' }, el('summary', { text: 'History' }),
      cw.history.length ? el('ul', {}, ...[...cw.history].reverse().map(entry => el('li', { text: historyLine(state, entry) })))
        : el('p', { text: 'No card activity yet.' }));
    history.open = historyOpen;
    history.addEventListener('toggle', () => { historyOpen = history.open; });
    content.append(left, el('aside', { class: 'nrl-in-play-side' },
      el('section', { class: 'nrl-in-play-panel', attrs: { 'data-card-strikes': '' } }, el('h3', { text: 'Strikes this season' }),
        el('p', {}, el('span', { class: 'nrl-in-play-strike-dots', text: dots, attrs: { 'aria-hidden': 'true' } }),
          ` ${strikes} ${strikes === 1 ? 'strike' : 'strikes'}`),
        ...(lastStrike ? [el('p', { text: strikeText(lastStrike, false) + (lastStrike.absorbed ? ' · Strike absorbed' : '') })] : []),
        el('p', { text: `Board patience ${state.boardPatience}/${BOARD.MAX_PATIENCE}` })),
      staffCards(state), history));
  };

  const unsubscribe = bus.on('state:changed', render);
  openScreen(screen, () => {
    unsubscribe();
    queueMicrotask(() => {
      if (opener?.isConnected && document.activeElement === document.body) restoreFocusWhenUncovered(opener);
    });
  }, 'in-play');
  render();
  heading.focus({ preventScroll: true });
  return screen;
}

const IN_PLAY_CSS = `
.nrl-in-play-screen { display: flex; flex-direction: column; min-height: 0; }
.nrl-in-play-head { position: relative; display: flex; align-items: center; flex: none; min-height: 44px; }
.nrl-in-play-head h2 { margin: 0; font: 400 1.375rem/1.15 var(--nrl-f-display); text-transform: uppercase; }
.nrl-in-play-head .nrl-screen-x { top: 0; right: 0; }
.nrl-in-play-content {
  display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); align-content: start; gap: 10px;
  min-height: 0; overflow: auto; overscroll-behavior: contain; font-size: .8125rem; overflow-wrap: anywhere;
}
.nrl-in-play-content > p { grid-column: 1 / -1; }
.nrl-in-play-main, .nrl-in-play-side { display: grid; align-content: start; gap: 8px; min-width: 0; }
.nrl-in-play-content h3, .nrl-in-play-content summary {
  margin: 0; color: var(--nrl-text-2); font: 700 .875rem/1.2 var(--nrl-f-label);
  letter-spacing: .07em; text-transform: uppercase;
}
.nrl-in-play-content p { margin: 4px 0; }
.nrl-in-play-content ul { margin: 4px 0; padding-inline-start: 1rem; }
.nrl-in-play-panel { border: 1px solid var(--nrl-line); background: var(--nrl-panel); border-radius: 10px; padding: 8px 10px; }
.nrl-in-play-panel:has(summary) { padding-block: 0; }
.nrl-in-play-panel summary { cursor: pointer; min-height: 44px; align-content: center; }
.nrl-in-play-strike-dots { color: var(--nrl-accent); }
.nrl-in-play-opening { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 5px 6px; }
.nrl-in-play-selection { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: start; gap: 10px; }
.nrl-in-play-active { display: grid; gap: 4px; margin-block-start: 5px; }
.nrl-in-play-active .nrl-cardpart-face {
  width: 100%; min-height: 0; padding: 0 0 0 3px; border-radius: 6px;
  background: var(--nrl-cardpart-family); box-shadow: none;
}
.nrl-in-play-active .nrl-cardpart-inner {
  display: flex; flex-direction: row; align-items: center; flex-wrap: wrap; column-gap: 6px;
  padding: 3px 6px; border-radius: 0 6px 6px 0;
}
.nrl-in-play-active :is(.nrl-cardpart-band, .nrl-cardpart-icon, .nrl-cardpart-portrait, .nrl-cardpart-position) { display: none; }
.nrl-in-play-active .nrl-cardpart-art {
  display: flex; align-items: center; order: 1; min-height: 0; padding: 2px 0;
  gap: 4px; background: none;
}
.nrl-in-play-active .nrl-cardpart-art :is(.nrl-cardpart-tag, .nrl-cardpart-pips) { position: static; margin: 0; }
.nrl-in-play-active .nrl-cardpart-body {
  flex: 1 1 12rem; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; padding: 0;
}
.nrl-in-play-active .nrl-cardpart-title { font-size: .8125rem; }
.nrl-in-play-active .nrl-cardpart-foot { padding: 0; min-height: 0; border: 0; }
.nrl-in-play-boost { padding: 4px 6px; border-inline-start: 3px solid #b8e64a; background: var(--nrl-panel); }
@media (max-width: 560px) { .nrl-in-play-content { grid-template-columns: minmax(0, 1fr); } }
`;
