import { bus } from '../../core/events';
import { getState } from '../../core/state';
import { GEAR, gearDef, type GearId } from '../../data/gear';
import { clubLoopOn } from '../../systems/clubLoop';
import { previewGear, wornGear, type GearPreview } from '../../systems/gear';
import { captureGearPreview, confirmGear } from '../../systems/gearCommit';
import { cardFace, ensureCardPartStyles } from '../cards';
import { gearIcon } from '../clubLoop';
import { backButton, button, closeModal, el, openModal, openScreen, screenHead } from '../dom';
import { trainingTabs } from '../dockTabs';
import { gearReviewCopy, gearSourceText, gearTier } from '../gearCopy';
import { ensurePlayerTableStyles, posShort } from '../playerTable';

interface KitBagOptions {
  /** A way back to where it was opened from (a player's Gear row, a receipt); none from TRAINING's segment. */
  back?: () => void;
  backLabel?: string;
  gearId?: GearId;
  playerId?: string;
}

/** TRAINING ▸ Kit bag (#1377), keyed 'kitbag'. Opens nothing outside the club loop. */
export function openKitBagScreen({ back, backLabel = 'Back', gearId, playerId }: KitBagOptions = {}): HTMLElement | null {
  const initial = getState();
  if (!clubLoopOn(initial)) return null;
  ensurePlayerTableStyles();
  ensureKitBagStyles();
  ensureCardPartStyles();

  let selected: GearId | null = gearId ?? (playerId ? wornGear(initial, playerId)?.item.id ?? null : null);
  const count = el('span', { class: 'nrl-num nrl-kit-count' });
  const catalogue = el('div', { class: 'nrl-kit-catalogue', attrs: { role: 'group', 'aria-label': 'Gear catalogue' } });
  const players = el('div', { class: 'nrl-kit-players', attrs: { role: 'group', 'aria-label': 'Players' } });
  const selection = el('strong', { class: 'nrl-kit-selection' });
  const why = el('p', { class: 'nrl-kit-meta', attrs: { id: 'nrl-kit-why' } });
  const status = el('p', { class: 'nrl-kit-status', attrs: { role: 'status' } });
  let firstRecipient: HTMLButtonElement | undefined;
  const give = button('Give to a player', () => {
    players.firstElementChild?.scrollIntoView({ block: 'start' });
    firstRecipient?.focus();
  }, { class: 'nrl-btn-primary' });
  give.setAttribute('aria-describedby', 'nrl-kit-why');
  const takeOff = button('Take off', () => { if (selected) review(selected, null, takeOff); }, { class: 'nrl-btn-outline' });
  takeOff.setAttribute('aria-describedby', 'nrl-kit-why');
  const screen = el('div', { class: 'nrl-screen nrl-kit', attrs: { 'data-kit-bag': '', 'data-screen-action-bar': '' } },
    screenHead('', { lead: [...(back ? [backButton(backLabel, back)] : []), trainingTabs('kitbag')], controls: [count] }),
    el('div', { class: 'nrl-kit-bag-body' }, catalogue, players),
    el('div', { class: 'nrl-kit-bar' },
      el('div', { class: 'nrl-kit-bar-info' }, selection, why, status),
      el('div', { class: 'nrl-kit-bar-actions' }, takeOff, give)));

  function render(): void {
    const state = getState();
    const bag = state.clubLoop.gear;
    const ownedIds = new Set(bag.owned.map(item => item.gearId));
    count.textContent = `${ownedIds.size} of ${GEAR.length}`;
    catalogue.replaceChildren(...GEAR.map(item => {
      const owned = ownedIds.has(item.id);
      const wearer = state.squad.find(p => p.id === bag.worn[item.id]?.playerId);
      const worn = wearer ? wornGear(state, wearer.id) : null;
      const source = gearSourceText(item);
      const wearerText = wearer
        ? `Worn by ${wearer.name}${worn?.wornIn ? '' : ' · Still wearing in'}`
        : 'In the kit bag';
      const card = cardFace({
        family: 'Squad', type: 'Gear', title: item.name, effect: item.line ? `${item.effect} ${item.line}` : item.effect, gearId: item.id,
        // Its tier's frame and word (specials.md, Tiers): Common, or the lent trait's Rare or Gold.
        tier: gearTier(item),
        description: owned ? `${item.effect} ${wearerText}. ${source}.` : item.effect,
        ...(owned ? {
          hint: source,
          ...(wearer ? { facts: [[wearerText]] } : { promise: wearerText }),
        } : { bandWord: 'Locked', availability: { kind: 'locked', reason: source } }),
      }, {
        selected: selected === item.id,
        onSelect: () => {
          selected = item.id;
          status.textContent = '';
          render();
          catalogue.querySelector<HTMLElement>(`[data-kit-item="${item.id}"]`)?.focus({ preventScroll: true });
        },
      });
      card.setAttribute('data-kit-item', item.id);
      card.querySelector('.nrl-cardpart-effect')?.setAttribute('data-kit-effect', '');
      card.querySelector(owned ? '.nrl-cardpart-hint' : '.nrl-cardpart-reason')?.setAttribute('data-kit-source', '');
      card.querySelector(wearer ? '.nrl-cardpart-facts' : '.nrl-cardpart-promise')?.setAttribute('data-kit-wearer', '');
      return card;
    }));

    firstRecipient = undefined;
    give.disabled = true;
    takeOff.hidden = true;
    selection.textContent = selected ? gearDef(selected).name : '';
    if (!selected || !ownedIds.has(selected)) {
      why.textContent = selected ? gearSourceText(gearDef(selected)) : ownedIds.size ? 'Pick a piece of gear.' : 'Nothing on the pegs yet.';
      players.replaceChildren();
      return;
    }

    const item = gearDef(selected);
    const wearerId = bag.worn[item.id]?.playerId;
    const removal = previewGear(state, item.id, null);
    takeOff.hidden = !wearerId;
    takeOff.disabled = !removal.ok;
    const heading = el('h3', { text: 'Players' });
    if (!removal.ok) {
      why.textContent = removal.message;
      players.replaceChildren(heading);
      return;
    }

    const squad = state.squad.filter(p => !p.junior && !p.departed)
      .sort((a, b) => Number(b.id === playerId) - Number(a.id === playerId));
    players.replaceChildren(heading,
      ...squad.map(p => {
        const current = wornGear(state, p.id);
        const result = previewGear(state, item.id, p.id);
        const detail = !result.ok ? result.message : current?.item.name ?? 'No gear';
        const row = el('button', {
          class: 'nrl-kit-player', attrs: { type: 'button', 'data-kit-player': p.id },
        }, el('strong', { text: `${p.name} · ${posShort(p.position)}` }), el('span', { class: 'nrl-kit-meta' },
          ...(result.ok && current ? [gearIcon(current.item.id)] : []), detail));
        row.disabled = !result.ok || p.id === wearerId;
        if (!row.disabled) firstRecipient ??= row;
        row.addEventListener('click', () => review(item.id, p.id, row));
        return row;
      }));
    give.disabled = !firstRecipient;
    why.textContent = firstRecipient ? '' : 'No players can take this gear right now.';
  }

  function review(id: GearId, target: string | null, trigger: HTMLElement): void {
    const result = captureGearPreview(id, target);
    if (!result.ok) { status.textContent = result.message; return; }
    showConfirm(result.preview, trigger);
  }

  function showConfirm(preview: GearPreview, trigger: HTMLElement, message = ''): void {
    const copy = gearReviewCopy(preview);
    const note = el('p', { class: 'nrl-kit-status', text: message, attrs: { role: 'status' } });
    const cancel = button('Cancel', () => closeModal(), { class: 'nrl-btn-outline' });
    const confirm = button('Confirm', () => {
      const result = confirmGear(preview);
      if (result.ok) {
        status.textContent = result.preview.moves.some(move => move.worksAfter) ? 'Gear changed. Works from next week.' : 'Back in the kit bag.';
        closeModal();
      } else if (result.reason === 'changed' && result.preview.ok && result.preview.preview.moves.length) {
        showConfirm(result.preview.preview, trigger, result.message);
      } else {
        note.textContent = result.message;
        if (result.reason === 'changed' || result.reason === 'no-change') confirm.disabled = true;
      }
    }, { class: 'nrl-btn-primary' });
    const title = preview.player ? `Give ${preview.player.name} ${preview.item.name}?` : `Take off ${preview.item.name}?`;
    openModal(el('div', { class: 'nrl-kit-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } },
      el('h2', { text: title }),
      ...(copy.current ? [el('p', { text: copy.current })] : []),
      ...(copy.lend ? [el('p', { text: copy.lend, attrs: { 'data-kit-lend': '' } })] : []),
      el('ul', {}, ...copy.moves.map((text, i) => el('li', {}, gearIcon(preview.moves[i]!.item.id), text))),
      note,
      el('div', { class: 'nrl-kit-actions' }, cancel, confirm)),
    { region: true, onRemove: () => {
      const focus = trigger.isConnected && !trigger.hidden ? trigger : catalogue.querySelector<HTMLElement>('[aria-pressed="true"]');
      focus?.focus({ preventScroll: focus === trigger });
    } });
    cancel.focus();
  }

  const off = bus.on('state:changed', render);
  openScreen(screen, off, 'kitbag');
  render();
  if ((gearId || playerId) && firstRecipient) players.firstElementChild?.scrollIntoView({ block: 'start' });
  else catalogue.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  return screen;
}

export function ensureKitBagStyles(): void {
  if (document.getElementById('nrl-kit-styles')) return;
  document.head.append(el('style', { attrs: { id: 'nrl-kit-styles' }, text: `
.nrl-kit-count { align-self: center; color: var(--nrl-text-2); }
.nrl-kit-bag-body { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.nrl-kit-catalogue { display: grid; grid-template-columns: repeat(auto-fit, 148px); gap: 16px 10px; padding: 16px 6px 8px; }
/* Keep the 10px selection lift and the 6px focus ring inside the shelf. */
.nrl-kit-catalogue [data-kit-item] { scroll-margin-block: 16px 6px; }
.nrl-kit-catalogue .nrl-cardpart-title { display: block; line-height: 1.25; overflow: visible; }
.nrl-kit-catalogue .nrl-cardpart-reason { margin-block-start: auto; }
.nrl-kit-players { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 235px), 1fr)); gap: 4px; padding: 4px 6px 6px; }
.nrl-kit-players:empty { display: none; }
.nrl-kit-players h3 { grid-column: 1 / -1; margin: 4px 0; }
.nrl-kit-bar { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; border-top: 1px solid var(--nrl-line); padding-top: 6px; flex: 0 0 auto; }
.nrl-kit-bar-info { flex: 1 1 120px; min-width: 0; overflow-wrap: anywhere; }
.nrl-kit-bar-info p { margin: 0; }
.nrl-kit-bar-actions { display: flex; gap: 8px; margin-left: auto; }
.nrl-kit-bar .nrl-btn { min-height: 44px; }
.nrl-kit-bar .nrl-btn[hidden] { display: none; }
.nrl-kit-player {
  min-height: 44px; width: 100%; padding: 8px; border: 1px solid var(--nrl-line); border-radius: 8px;
  background: var(--nrl-panel); font: inherit; text-align: left; color: var(--nrl-text);
  overflow-wrap: anywhere; pointer-events: auto; cursor: pointer;
}
.nrl-kit-details, .nrl-kit-player { display: flex; flex-direction: column; gap: 2px; }
.nrl-kit-meta { color: var(--nrl-text-2); }
.nrl-kit-meta:empty { display: none; }
.nrl-kit-player:disabled { cursor: default; color: var(--nrl-text-2); }
.nrl-kit-status { margin: 0; color: var(--nrl-accent); font-size: 0.8125rem; }
.nrl-kit-status:empty { display: none; }
.nrl-kit-dialog { display: grid; gap: 8px; overflow-wrap: anywhere; }
.nrl-kit-dialog h2, .nrl-kit-dialog p, .nrl-kit-dialog ul { margin: 0; }
.nrl-kit-dialog h2 { font-family: var(--nrl-f-label); font-size: 1.25rem; }
.nrl-kit-dialog ul { padding-inline-start: 0; list-style: none; }
.nrl-kit-dialog li + li { margin-top: 4px; }
.nrl-kit-actions { display: flex; justify-content: flex-end; gap: 8px; }
@media (orientation: landscape) and (max-height: 450px) {
  .nrl-kit-catalogue { grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); }
  .nrl-kit-catalogue [data-kit-item] { --nrl-cardpart-size: 100%; --nrl-cardpart-height: 166px; }
}
.nrl-player-gear { display: flex; align-items: center; gap: 8px; padding: 8px; border: 1px solid var(--nrl-line); border-radius: 8px; }
.nrl-player-gear > .nrl-kit-details { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 0.8125rem; }
` }));
}
