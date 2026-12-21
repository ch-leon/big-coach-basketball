import { bus } from '../../core/events';
import { saveIfChanged } from '../../core/save';
import { getState, setState, type GameState } from '../../core/state';
import type { CardFamily } from '../../data/cards';
import { MICK_CARD } from '../../data/mickDerby';
import { OPENING_LIBRARY_PICKS } from '../../data/roguelite';
import { commitment, publishedCap } from '../../systems/cap';
import { captureCardSession, openingCardView, type CardFaceView } from '../../systems/cardWeek';
import { foundingPartnerships } from '../../systems/foundingPartnerships';
import { partnershipHint } from '../foundingPartnerships';
import { fmtMoney } from '../../utils/money';
import { ensureCardStyles } from '../cardWeek';
import { cardAction, cardFacts, cardProblem, cardWeekPlayer } from '../cardWeekPresentation';
import { revealCards } from '../cardMotion';
import { CARD_FAMILY_COLOURS, cardBack, miniCard, priceBadge, type CardView } from '../cards';
import { button, closeModal, el, openModal } from '../dom';
import './rogueliteOpening.css';

type OpeningStep = 'reveal' | 'pack' | 'library';

function openingMiniView(face: CardFaceView, refusal?: string | null): CardView {
  const player = face.kind === 'player' ? face.player : undefined;
  return {
    family: face.family,
    type: face.type,
    tier: face.tier,
    title: player?.name ?? face.title,
    ...(player ? { player: cardWeekPlayer(player, player.overall, face.title) } : {}),
    price: { kind: 'cash', amount: face.price },
    ...(refusal ? { availability: { kind: 'refused', reason: refusal } } : {}),
  };
}

function capMeter(state: GameState): HTMLElement {
  const cap = publishedCap(state.capAccount);
  const wages = commitment(state.squad, state.season);
  const room = cap - wages;
  const total = `${fmtMoney(wages)} of ${fmtMoney(cap)}`;
  return el('div', { class: 'nrl-opening-cap', attrs: { 'data-opening-cap': '' } },
    el('p', { text: `Salary cap · ${total} · ${fmtMoney(Math.abs(room))} ${room < 0 ? 'over' : 'room'}` }),
    el('meter', {
      attrs: { min: '0', max: String(cap), value: String(wages), 'aria-label': 'Salary cap', 'aria-valuetext': total },
    }));
}

function libraryRefusal(state: GameState, cardId: string): string | null {
  const career = state.roguelite!;
  if (cardId === MICK_CARD && state.squad.some(player => player.id === career.mick?.participantId)) {
    return 'Finn Marlow is already in your squad.';
  }
  if (!career.opening.picks.includes(cardId) && career.opening.picks.length >= OPENING_LIBRARY_PICKS) {
    return 'Remove a pick to bring a different card.';
  }
  return null;
}

export function openRogueliteOpening(onContinue: () => HTMLElement): HTMLElement {
  ensureCardStyles();
  const currentSession = captureCardSession();
  const content = el('section', {
    class: 'nrl-opening',
    attrs: { 'data-roguelite-opening': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nrl-opening-title' },
  });
  const heading = el('h2', { attrs: { id: 'nrl-opening-title', tabindex: '-1' } });
  const label = el('p', { class: 'nrl-opening-label' });
  const titles = el('div', {}, label, heading);
  const header = el('header', { class: 'nrl-opening-head' }, titles);
  const scroll = el('div', { class: 'nrl-opening-scroll' });
  const footer = el('footer', { class: 'nrl-opening-footer' });
  content.append(header, scroll, footer);
  let step: OpeningStep = 'reveal';
  let revealed = 0;
  let filter: CardFamily | 'All' = 'All';
  let selected: string | undefined;
  let error = '';
  let deal: ReturnType<typeof revealCards> | undefined;
  let turn: ReturnType<typeof revealCards> | undefined;
  const skipMotion = (): void => { deal?.skip(); turn?.skip(); };
  scroll.addEventListener('scroll', skipMotion, { passive: true });

  function show(next: OpeningStep): void {
    step = next;
    render();
    scroll.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }

  function update(cardId?: string): void {
    if (!currentSession()) return;
    const state = getState();
    const career = state.roguelite;
    const opening = career?.opening;
    if (!career || !opening || opening.confirmed) return;
    if (cardId && libraryRefusal(state, cardId)) return;
    const picks = !cardId ? opening.picks : opening.picks.includes(cardId)
      ? opening.picks.filter(id => id !== cardId) : [...opening.picks, cardId];
    if (picks.length > OPENING_LIBRARY_PICKS || !picks.every(id => opening.library.some(card => card.cardId === id))) return;
    const roguelite = { ...career, opening: { ...opening, picks, confirmed: !cardId,
      remaining: cardId ? [] : [...opening.pack.map(card => card.cardId), ...picks] } };
    if (!saveIfChanged({ ...state, roguelite }, true)) {
      error = 'The opening setup could not be saved. Check your storage and try again.';
      render(cardId ? '[data-opening-library-card]' : '[data-opening-confirm]');
      return;
    }
    error = '';
    setState({ roguelite });
    if (cardId) content.querySelector<HTMLElement>('[data-opening-library-card]')?.focus({ preventScroll: true });
    else {
      closeModal();
      onContinue();
    }
  }

  function renderReveal(state: GameState): void {
    const { pack } = state.roguelite!.opening;
    label.textContent = 'New club · Pack';
    heading.textContent = 'Founding pack';
    const all = revealed >= pack.length;
    const skip = button('Skip', () => { revealed = pack.length; show('pack'); });
    const revealAll = cardAction('Reveal all', () => {
      revealed = pack.length;
      render('[data-opening-reveal-next]');
    }, all ? 'All cards are revealed.' : null);
    if (all) revealAll.setAttribute('aria-describedby', 'nrl-opening-reveal-hint');
    header.append(el('div', { class: 'nrl-opening-actions' }, revealAll, skip));
    const progress = el('div', { class: 'nrl-opening-progress' },
      el('p', { class: 'nrl-opening-count', text: `${revealed} of ${pack.length}`, attrs: { role: 'status' } }),
      el('p', {
        text: all ? 'All cards revealed.' : 'Turn your opening cards one at a time.',
        attrs: { id: 'nrl-opening-reveal-hint' },
      }));
    const flip = (): void => {
      // A press during a turn lets that turn finish, then turns just the next card. Reveal all and Skip show the rest.
      turn?.skip();
      revealed = Math.min(revealed + 1, pack.length);
      render('[data-opening-reveal-next]');
      const face = stageFace();
      const card = pack[revealed - 1];
      if (face && card) {
        const gold = openingCardView(state, card, revealed - 1).tier === 'gold';
        turn = revealCards([{ face, gold }], scroll, 'turn');
      }
    };
    const stage = el('div', { class: 'nrl-opening-stage' });
    // A tap on the card mid-turn only finishes the turn; it never turns another card.
    stage.addEventListener('click', () => { if (turn?.active()) turn.skip(); }, { capture: true });
    if (revealed) {
      stage.append(cardFacts(openingCardView(state, pack[revealed - 1]!, revealed - 1)));
    } else {
      stage.append(el('button', {
        class: 'nrl-opening-back-card',
        attrs: { type: 'button', 'aria-label': 'Turn the first card' },
        onClick: flip,
      }, cardBack()));
    }
    const slots = el('div', { class: 'nrl-opening-minis', attrs: { role: 'group', 'aria-label': 'Pack cards' } });
    pack.forEach((card, index) => {
      slots.append(index < revealed
        ? miniCard(openingMiniView(openingCardView(state, card, index)))
        : cardBack('mini'));
    });
    const pairs = foundingPartnerships(state, revealed);
    const relevant = pairs.filter(route => route.steps.some(s => s.cardId === pack[revealed - 1]?.cardId));
    scroll.append(el('div', { class: 'nrl-opening-reveal' }, progress, stage,
      ...partnershipHint(all ? [...relevant, ...pairs.filter(pair => !relevant.includes(pair))] : relevant)), slots);
    const next = cardAction(all ? 'View opening pack' : 'Reveal next card', () => {
      if (all) show('pack');
      else flip();
    }, null, true);
    next.setAttribute('data-opening-reveal-next', '');
    footer.append(el('div', { class: 'nrl-opening-actions' }, next));
  }

  function renderPack(state: GameState): void {
    const { pack } = state.roguelite!.opening;
    label.textContent = `New club · Pack · ${pack.length} of ${pack.length} revealed`;
    heading.textContent = 'Your opening pack';
    header.append(el('p', {
      class: 'nrl-opening-pack-note',
      text: 'All cards in this pack are yours to play or move into your hand from Cards.',
    }));
    const list = el('ul', { class: 'nrl-opening-pack' });
    const pairs = foundingPartnerships(state, pack.length);
    pack.forEach((card, index) => {
      const face = openingCardView(state, card, index);
      const view = openingMiniView(face);
      const mini = miniCard(view);
      const tier = face.specialist ? face.tier : mini.getAttribute('data-tier');
      const tierLabel = tier ? tier[0]!.toUpperCase() + tier.slice(1) : undefined;
      list.append(el('li', { attrs: { 'data-opening-pack-card': card.cardId } }, mini,
        el('div', { class: 'nrl-opening-pack-facts' },
          el('h3', { text: view.title }),
          el('p', { text: [view.player ? face.title : view.type, tierLabel].filter(Boolean).join(' · '),
            class: 'nrl-opening-pack-kind' }),
          priceBadge({ kind: 'cash', amount: face.price }, 'long'),
          el('p', { text: face.effect }),
          ...(face.specialist && face.player ? [
            el('p', { text: `${face.player.position} · ${face.player.age} · ${fmtMoney(face.player.salary)} a year` }),
            el('p', { text: `${face.specialist.strengths} · Weak spot · ${face.specialist.weakness}` }),
            el('p', { text: face.specialist.role }),
            ...(face.floor ? [el('p', { text: face.floor.line })] : []),
          ] : []),
          ...(face.refusal ? [cardProblem(face.refusal)] : [])),
        ...partnershipHint(pairs, card.cardId)));
    });
    scroll.append(list);
    const library = cardAction('Bring cards from your library', () => show('library'), null, true);
    library.setAttribute('data-opening-library', '');
    footer.append(capMeter(state), el('p', { text: `Cash ${fmtMoney(state.money)}` }),
      el('div', { class: 'nrl-opening-actions' },
        button('Back', () => show('reveal')), library));
  }

  function renderLibrary(state: GameState): void {
    const { library, picks } = state.roguelite!.opening;
    label.textContent = 'New club · Pack · Library picks';
    heading.textContent = 'Bring cards from your library';
    const count = `${picks.length} of ${OPENING_LIBRARY_PICKS} picked`;
    const actions = el('div', { class: 'nrl-opening-actions' });
    const confirm = cardAction('Confirm opening cards', () => update(), null, true);
    confirm.setAttribute('data-opening-confirm', '');
    if (!library.length) {
      scroll.append(el('p', { text: 'No additional cards are available. Finish a season to collect your opening discoveries.' }));
    } else {
      const faces = library.map((card, index) => openingCardView(state, card, index));
      const families = (Object.keys(CARD_FAMILY_COLOURS) as CardFamily[]).filter(family => faces.some(face => face.family === family));
      const filters = el('div', { class: 'nrl-opening-actions nrl-opening-filters',
        attrs: { role: 'group', 'aria-label': 'Filter by family' } });
      for (const family of ['All', ...families] as const) {
        const option = button(family, () => {
          filter = family;
          render(`[data-opening-filter="${family}"]`);
        });
        option.setAttribute('aria-pressed', String(family === filter));
        option.setAttribute('data-opening-filter', family);
        filters.append(option);
      }
      header.append(filters);
      const visible = faces.filter(face => filter === 'All' || face.family === filter);
      const face = visible.find(card => card.cardId === selected) ?? visible[0]!;
      selected = face.cardId;

      const pickedList = el('ul', {}, ...picks.map(id => {
        const picked = faces.find(card => card.cardId === id)!;
        return el('li', { text: picked.kind === 'player' ? picked.player?.name ?? picked.title : picked.title });
      }));
      const grid = el('div', { class: 'nrl-opening-minis', attrs: { role: 'group', 'aria-label': 'Library cards' } });
      for (const card of visible) {
        const picked = picks.includes(card.cardId);
        const choice = miniCard(openingMiniView(card, libraryRefusal(state, card.cardId)), {
          selected: selected === card.cardId,
          onSelect: () => {
            selected = card.cardId;
            render(`[data-opening-library-select="${card.cardId}"]`);
          },
        });
        choice.setAttribute('data-opening-library-select', card.cardId);
        const item = el('div', { class: 'nrl-opening-library-card' }, choice);
        if (picked) {
          choice.setAttribute('aria-description', [choice.getAttribute('aria-description'), 'Picked'].filter(Boolean).join('. '));
          item.append(el('span', { class: 'nrl-opening-picked', text: '✓', attrs: { 'aria-hidden': 'true' } }));
        }
        grid.append(item);
      }
      scroll.append(el('div', { class: 'nrl-opening-library' },
        el('section', { class: 'nrl-opening-picks' },
          el('h3', { text: count, attrs: { role: 'status' } }), pickedList),
        grid,
        el('div', { class: 'nrl-opening-preview' }, cardFacts(face),
          ...partnershipHint(foundingPartnerships(state, revealed, selected), selected))));
      const picked = picks.includes(face.cardId);
      const refusal = libraryRefusal(state, face.cardId);
      const pick = cardAction(picked ? 'Remove pick' : 'Bring card', () => update(face.cardId), refusal);
      pick.setAttribute('data-opening-library-card', face.cardId);
      pick.setAttribute('aria-pressed', String(picked));
      const detail = el('div', { class: 'nrl-opening-selected' },
        el('strong', { text: openingMiniView(face).title }),
        priceBadge({ kind: 'cash', amount: face.price }, 'long'), pick);
      if (refusal) {
        const reason = cardProblem(refusal);
        reason.id = 'nrl-opening-bring-refusal';
        pick.setAttribute('aria-describedby', reason.id);
        detail.append(reason);
      }
      footer.append(detail);
    }
    footer.append(capMeter(state), actions);
    actions.append(button('Back', () => show('pack')), confirm);
  }

  function stageFace(): HTMLElement | null {
    return scroll.querySelector<HTMLElement>('.nrl-opening-stage .nrl-cardpart');
  }

  function render(focus?: string): void {
    if (!currentSession()) return;
    skipMotion();
    const state = getState();
    content.setAttribute('data-opening-step', step);
    header.replaceChildren(titles);
    scroll.replaceChildren();
    footer.replaceChildren();
    if (step === 'reveal') renderReveal(state);
    if (step === 'pack') renderPack(state);
    if (step === 'library') renderLibrary(state);
    if (error) {
      const warning = cardProblem(error);
      warning.setAttribute('role', 'alert');
      footer.prepend(warning);
    }
    if (focus) {
      const target = content.querySelector<HTMLButtonElement>(focus);
      (target?.disabled ? heading : target)?.focus({ preventScroll: true });
    }
  }

  render();
  const unsubscribe = bus.on('state:changed', state => {
    if (!currentSession() || !state.roguelite) {
      if (content.isConnected) closeModal();
      return;
    }
    if (!state.roguelite.opening.confirmed) render();
  });
  const screen = openModal(content, { fullScreen: true, onRemove: () => { unsubscribe(); skipMotion(); } });
  const backs = Array.from(scroll.querySelectorAll<HTMLElement>('.nrl-opening-minis .nrl-cardpart-back'));
  deal = revealCards(backs.map(face => ({ face })), scroll, 'backs');
  heading.focus({ preventScroll: true });
  return screen;
}
