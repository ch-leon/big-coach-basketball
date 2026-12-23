// src/ui/screens/drills.ts — the Drills screen (#965, docs/specs/club-loop-stage-1.md).
// TRAINING ▸ Drills (#1377): the weekly focus on top, then the drills. The coach picks one drill and one to three players; each
// player shows his stat (or injury weeks) before and after to one decimal, and the
// bottom bar shows the session price and the balance left. RUN DRILL checks
// the picks against the live career, saves the session and shows the gains. A locked
// drill names its building, an unaffordable one what it is short, and a player
// who can't be picked says why. Only in League careers with Card Week off.

import { bus } from '../../core/events';
import { getState, type GameState, type Player } from '../../core/state';
import { DRILL_MAX_PLAYERS, DRILLS, drillDef, type DrillDef, type DrillId } from '../../data/drills';
import { DRILL_PRICE_MULTIPLIER } from '../../data/economySinks';
import { CURRENCY_LABEL, FACILITY_CATALOG } from '../../data/facility';
import { clubLoopOn } from '../../systems/clubLoop';
import { captureDrillPreview, confirmDrill, drillHeldProblem } from '../../systems/drillCommit';
import {
  canAfford, drillBlockText, drillCandidates, drillClub, drillCost, drillPlayerPreview, drillPriceView, drillUnlocked,
  type DrillBlock, type DrillPlayerPreview, type DrillPreview,
} from '../../systems/drills';
import { focusLabel } from '../../systems/training';
import { cardFace, ensureCardPartStyles, priceBadge, type CardCurrencyAmount } from '../cards';
import { balanceRow, SHOWN_CURRENCIES } from '../clubLoop';
import { backButton, button, closeModal, el, openModal, openScreen, screenHead } from '../dom';
import { trainingTabs } from '../dockTabs';
import { trainingFocusStrip } from '../trainingFocus';
import { confirmDialog } from '../parts';
import { missionSpendWarning } from '../../systems/miniMissions/headroom';
import { DRILL_ANIMATION_CSS, drillStill, playDrillAnimation } from './drillAnimation';
import { ensurePlayerTableStyles, posShort } from '../playerTable';

/** One decimal, as the screen shows a stat. */
const one = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);
/** A gain to the hundredth the rules work in, without trailing zeros past one decimal. */
const gainText = (n: number): string => `+${Number.isInteger(n * 10) ? n.toFixed(1) : n.toFixed(2)}`;

function drillSpendWarning(s: GameState, changes: readonly DrillPlayerPreview[]) {
  for (const change of changes) {
    const player = s.squad.find(p => p.id === change.playerId);
    const warning = player && change.stat && missionSpendWarning(s,player,change.stat,change.after);
    if (warning) return warning;
  }
  return undefined;
}

/** What the drill does to each player: "Speed +0.5" or "1 week off an injury". */
export function drillEffectText(drill: DrillDef): string {
  return drill.effect.kind === 'stat' ? `${focusLabel(drill.effect.stat)} ${gainText(drill.effect.gain)}` : `${drill.effect.weeks} week off an injury`;
}

/** Why a drill can't run now, or null: its building is missing, or the bank is short. */
export function drillLockText(state: Parameters<typeof drillClub>[0], drill: DrillDef): string | null {
  const club = drillClub(state);
  if (!drillUnlocked(club.facilities, drill)) return `Needs a ${FACILITY_CATALOG[drill.building].name}`;
  if (canAfford(club, drill)) return null;
  const cost = drillCost(drill, club);
  return `Need ${SHOWN_CURRENCIES.filter(c => club.balance[c] < cost[c]).map(c => `${cost[c] - club.balance[c]} more ${CURRENCY_LABEL[c]}`).join(' and ')}`;
}

/** "Speed 62.3 → 62.8" or "Out 3 wk → 2 wk". */
function changeText(p: DrillPlayerPreview): string {
  return p.stat ? `${one(p.before)} → ${one(p.after)}` : `Out ${p.before} wk → ${p.after ? `${p.after} wk` : 'fit'}`;
}

const DRILL_ART: Record<DrillId, string> = {
  chaseTheUte: 'M4 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0M2 16v-5l3-4h7v4h8l2 3v2',
  hotPotato: 'M5 12a7 5 0 1 0 14 0a7 5 0 1 0-14 0M12 7v10M8 3c1 1 1 2 0 3M16 3c-1 1-1 2 0 3',
  milkCrateMaxOut: 'M5 8h14v12H5zM5 12h14M5 16h14M9 8v12M15 8v12',
  stairwellOfRegret: 'M3 20h6v-5h5v-5h5V5h3',
  pauseItThereGaz: 'M3 5h18v12H3zM8 21h8M12 17v4M10 8v6M14 8v6',
  puntItPastTheBins: 'M4 20c4-12 10-16 16-16M16 4h4v4',
  iceBaths: 'M3 15c2 0 2-2 4.5-2s2.5 2 5 2 2.5-2 4.5-2 2.5 2 4 2M3 19c2 0 2-2 4.5-2s2.5 2 5 2 2.5-2 4.5-2 2.5 2 4 2M12 3c2 3 3 4 3 5.5a3 3 0 0 1-6 0C9 7 10 6 12 3z',
};

/** Use the current quote, including the usual price when a sponsor changes it. */
function cardPrice(cost: DrillPreview['cost'], was?: DrillPreview['usualCost'] | null): CardCurrencyAmount[] {
  return SHOWN_CURRENCIES.filter(c => cost[c] > 0).map(currency => ({
    kind: 'currency', currency, amount: cost[currency],
    ...(was && was[currency] !== cost[currency] ? { was: was[currency] } : {}),
  }));
}

let selectedDrill: DrillId | null = null;

/**
 * Open TRAINING ▸ Drills. Returns null (opening nothing) outside the club loop, where the
 * TRAINING tab opens the focus alone (training.ts). From the tab it is keyed 'training';
 * from a shortcut with a way back (a Build facility's Open Drills, a mini mission), 'drills',
 * which TRAINING holds.
 */
export function openDrillsScreen(back?: () => void, first?: DrillId, backLabel = 'Back'): HTMLElement | null {
  if (!clubLoopOn(getState())) return null;
  ensurePlayerTableStyles();
  ensureCardPartStyles();
  ensureDrillStyles();

  let picked: string[] = [];
  let message = '';
  let animationDialog: HTMLElement | null = null;
  // A shortcut picks the drill in this visit only; remember explicit choices as before.
  let activeDrill = first ?? selectedDrill;
  if (activeDrill && !drillDef(activeDrill)) activeDrill = null;

  const sub = el('div', { class: 'nrl-screen-sub nrl-drills-bank' });
  const drillsCol = el('div', { class: 'nrl-drills-list', attrs: { role: 'group', 'aria-label': 'Drills' } });
  const playersCol = el('div', { class: 'nrl-drills-players', attrs: { role: 'group', 'aria-label': 'Players' } });
  const status = el('p', { class: 'nrl-drills-status', attrs: { role: 'status', id: 'nrl-drills-status', 'data-drills-status': '' } });
  const summary = el('div', { class: 'nrl-drills-summary', attrs: { 'data-drills-summary': '' } });
  const run = button('Run drill', runDrill, { class: 'nrl-btn-primary nrl-drills-run' });
  run.setAttribute('data-drills-run', '');
  run.setAttribute('aria-describedby', 'nrl-drills-status');
  const clear = button('Clear', () => { picked = []; message = ''; render(); }, { class: 'nrl-btn-outline' });
  clear.setAttribute('data-drills-clear', '');
  const selection = el('strong', { class: 'nrl-drills-selection' });
  const bar = el('div', { class: 'nrl-drills-bar' },
    el('div', { class: 'nrl-drills-bar-info' }, selection, summary, status),
    el('div', { class: 'nrl-drills-actions' }, clear, run));

  function drillCard(drill: DrillDef): HTMLElement {
    const s = getState();
    const unlocked = drillUnlocked(s.facilities, drill);
    const why = drillLockText(s, drill);
    const building = FACILITY_CATALOG[drill.building].name;
    const effect = drillEffectText(drill);
    const { cost, was } = drillPriceView(drill, drillClub(s));
    const card = cardFace({
      family: 'Matchday', type: 'Drill', title: drill.name, artTag: building,
      iconPath: DRILL_ART[drill.id], effect, description: `${building}. ${effect}`,
      promise: `1–${DRILL_MAX_PLAYERS} players`, price: cardPrice(cost, was),
      // A missing building still shows what the drill will cost, like other refusals.
      ...(why ? { availability: { kind: 'refused', reason: why } } : {}),
    }, {
      selected: drill.id === activeDrill,
      onSelect: () => {
        // A locked drill only says what to build; the drill and the players already picked stay.
        if (unlocked && activeDrill !== drill.id) { activeDrill = drill.id; picked = []; }
        if (unlocked) selectedDrill = drill.id;
        message = unlocked ? '' : `${drill.name}: build a ${building} to unlock it.`;
        render();
        drillsCol.querySelector<HTMLElement>(`[data-drill="${drill.id}"]`)?.focus({ preventScroll: true });
      },
    });
    card.setAttribute('data-drill', drill.id);
    if (!unlocked) card.setAttribute('data-drill-locked', '');
    card.querySelector('.nrl-cardpart-reason')?.setAttribute('data-drill-why', '');
    return card;
  }

  function playerRow(player: Player, block: DrillBlock | null, drill: DrillDef): HTMLElement {
    const on = picked.includes(player.id);
    const change = block ? null : drillPlayerPreview(drill, player);
    const row = el('button', {
      class: `nrl-drills-player${on ? ' nrl-drills-on' : ''}${block ? ' nrl-drills-blocked' : ''}`,
      attrs: { type: 'button', role: 'checkbox', 'aria-checked': String(on), 'data-drill-player': player.id,
        ...(block ? { 'aria-disabled': 'true', 'data-drill-block': block } : {}) },
    },
    el('span', { class: 'nrl-drills-tick', text: on ? '✓' : '', attrs: { 'aria-hidden': 'true' } }),
    el('span', { class: 'nrl-drills-who' }, el('span', { class: 'nrl-drills-pname', text: player.name }),
      el('span', { class: 'nrl-drills-pos', text: `${posShort(player.position)} · ${player.age}` })),
    block
      ? el('span', { class: 'nrl-drills-why', text: drillBlockText(block, drill) })
      : el('span', { class: 'nrl-drills-change nrl-num', attrs: { 'data-drill-change': '' } }, changeText(change!),
        ...(drill.effect.kind === 'stat' ? [el('span', { class: 'nrl-pos', text: ` ${gainText(change!.gain)}` })] : []),
        // The last of his room: this session takes him to his ceiling.
        ...(change!.stat && change!.after >= (player.ceilings[change!.stat] ?? Infinity)
          ? [el('span', { class: 'nrl-drills-cap', text: ' · ceiling', attrs: { 'data-drill-reaches-ceiling': '' } })] : [])));
    row.addEventListener('click', () => {
      message = '';
      if (block) message = `${player.name}: ${drillBlockText(block, drill)}.`;
      // Read the picks as they are now, not as they were when this row was drawn.
      else if (picked.includes(player.id)) picked = picked.filter(id => id !== player.id);
      else if (picked.length >= DRILL_MAX_PLAYERS) message = `${DRILL_MAX_PLAYERS} is the most a session takes. Untick one first.`;
      else picked = [...picked, player.id];
      render();
      playersCol.querySelector<HTMLElement>(`[data-drill-player="${player.id}"]`)?.focus({ preventScroll: true });
    });
    return row;
  }

  function render(): void {
    const s = getState();
    if (!clubLoopOn(s)) return;
    sub.replaceChildren(el('span', { class: 'nrl-drills-bank-label', text: 'Bank ' }), balanceRow(s.clubLoop));
    drillsCol.replaceChildren(...DRILLS.map(drillCard));
    const drill = activeDrill ? drillDef(activeDrill) : undefined;
    const club = drillClub(s);
    if (!drill || !drillUnlocked(club.facilities, drill)) {
      picked = [];
      playersCol.replaceChildren();
    } else {
      const candidates = drillCandidates(club, drill.id);
      // Gone from the squad, or now blocked (an injury, a camp): off the selection.
      picked = picked.filter(id => candidates.some(c => c.player.id === id && c.block === null));
      const free = candidates.filter(c => c.block === null);
      const head = el('div', { class: 'nrl-drills-phead' },
        el('span', { text: `${drill.name} · ${drillEffectText(drill)}` }),
        el('span', { class: 'nrl-num', text: `${picked.length}/${DRILL_MAX_PLAYERS} picked` }));
      playersCol.replaceChildren(head,
        ...(free.length ? [] : [el('p', { class: 'nrl-drills-none', text: 'Nobody can do this one right now.' })]),
        ...[...free, ...candidates.filter(c => c.block !== null)].map(c => playerRow(c.player, c.block, drill)));
    }
    // The bar: price and what is left, or what stops the session.
    const price = drill ? drillPriceView(drill, club) : null;
    const held = drillHeldProblem(s);
    const lock = drill ? drillLockText(s, drill) : null;
    selection.textContent = drill ? `${drill.name} · ${picked.length} ${picked.length === 1 ? 'player' : 'players'}` : '';
    summary.replaceChildren(...(price ? [
      el('span', { class: 'nrl-drills-sumline' }, el('span', { class: 'nrl-drills-sumlabel', text: 'Price ' }), priceBadge(cardPrice(price.cost, price.was), 'long')),
      el('span', { class: 'nrl-drills-sumline', attrs: { 'data-drills-left': '' } }, el('span', { class: 'nrl-drills-sumlabel', text: 'Left after ' }),
        balanceRow({ electrolytes: s.clubLoop.electrolytes - price.cost.electrolytes, smarts: s.clubLoop.smarts - price.cost.smarts, snags: s.clubLoop.snags })),
    ] : []));
    const why = held?.message ?? lock ?? (!drill ? 'Pick a drill.' : !picked.length ? 'Pick one to three players.' : null);
    run.disabled = !drill || !!why;
    clear.disabled = picked.length === 0;
    const warning = drill && !why && drillSpendWarning(s,picked.map(id => drillPlayerPreview(drill,s.squad.find(p => p.id === id)!)));
    status.textContent = message || why || warning || '';
    status.classList.toggle('nrl-drills-warn', !!message || !!warning || (!!drill && !!why && why !== 'Pick one to three players.'));
  }

  function runDrill(): void {
    if (!activeDrill) return;
    const captured = captureDrillPreview(activeDrill, picked);
    const s = getState();
    if (captured.ok && s.miniMissions.active?.terms.kind === 'specialistCoach') {
      const warning = drillSpendWarning(s,captured.preview.players);
      if (warning) {
        confirmDialog({returnFocus:run,title:'Run the drill for a smaller bonus?',line:warning,cancel:'Cancel',confirm:'Run drill',
          onConfirm:() => { if (run.isConnected && getState() === s) applySession(captured); }});
        return;
      }
    }
    applySession(captured);
  }

  function applySession(captured: ReturnType<typeof captureDrillPreview>) {
    const result = captured.ok ? confirmDrill(captured.preview) : captured;
    if (!result.ok) {
      message = result.message;
      render();
      return;
    }

    picked = [];
    message = '';
    render();
    const showResults = () => {
      animationDialog = null;
      openApplied(result.preview);
    };
    const drill = drillDef(result.preview.drillId)!;
    animationDialog = playDrillAnimation(result.preview, drill.name, result.state, showResults);
    if (!animationDialog) openApplied(result.preview, drillStill(result.preview, result.state));
  }

  function openApplied(preview: DrillPreview, still?: HTMLCanvasElement): void {
    const drill = drillDef(preview.drillId)!;
    const done = button('Done', () => closeModal(), { class: 'nrl-btn-primary' });
    done.setAttribute('data-drills-done', '');
    openModal(el('div', { class: 'nrl-drills-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${drill.name} done`, 'data-drills-applied': '' } },
      el('h2', { class: still ? 'nrl-drill-still-heading' : '' }, `${drill.name} done`, ...(still ? [still] : [])),
      el('div', { class: 'nrl-drills-dlist' }, ...preview.players.map(p => el('div', { class: 'nrl-drills-dline', attrs: { 'data-drill-applied': p.playerId } },
        el('span', { class: 'nrl-drills-pname', text: p.name }),
        el('span', { class: 'nrl-num' }, `${p.stat ? `${focusLabel(p.stat)} ` : ''}${changeText(p)}`,
          el('span', { class: 'nrl-pos', text: p.stat ? ` ${gainText(p.gain)}` : ` −${p.gain} wk` }))))),
      el('div', { class: 'nrl-drills-foot' },
        el('span', { class: 'nrl-drills-sumline' }, el('span', { class: 'nrl-drills-sumlabel', text: 'Bank ' }), balanceRow(preview.balanceAfter)),
        el('div', { class: 'nrl-drills-actions' }, done))), { region: true, class: 'nrl-drills-modal' });
    done.focus();
  }

  const lead = [...(back ? [backButton(backLabel, back)] : []), trainingTabs('training')];
  const focus = trainingFocusStrip();
  const screen = el('div', { class: 'nrl-screen nrl-drills', attrs: { 'data-drills-screen': '', 'data-screen-action-bar': '' } },
    screenHead('', { lead, controls: [sub] }),
    el('div', { class: 'nrl-drills-body' },
      focus.el,
      el('div', { class: 'nrl-drills-status', text: `Drill prices rise in the Championship (x${DRILL_PRICE_MULTIPLIER.championship}) and Premier League (x${DRILL_PRICE_MULTIPLIER.premier}).` }),
      drillsCol, playersCol), bar);
  const off = bus.on('state:changed', () => { if (screen.isConnected) render(); });
  openScreen(screen, () => {
    off();
    focus.dispose();
    if (animationDialog?.isConnected) closeModal();
  }, back ? 'drills' : 'training');
  render();
  return screen;
}

const DRILLS_STYLE_ID = 'nrl-drills-styles';
/** The Drills screen's stylesheet; the scouts' confirm on Recruit borrows its dialog (#994). */
export function ensureDrillStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(DRILLS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = DRILLS_STYLE_ID;
  style.textContent = DRILLS_CSS + DRILL_ANIMATION_CSS;
  document.head.appendChild(style);
}

export const DRILLS_CSS = `
.nrl-drills-bank { display: flex; align-items: center; gap: 6px; -webkit-line-clamp: unset; min-width: 0; }
.nrl-drills-bank-label, .nrl-drills-sumlabel { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-drills-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 8px; }
.nrl-drills-list, .nrl-drills-players { min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 4px; }
.nrl-drills-drill, .nrl-drills-player {
  pointer-events: auto; cursor: pointer; font: inherit; color: var(--nrl-text); text-align: left;
  border: 0; border-radius: 10px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line);
  min-height: 44px; padding: 6px 10px; box-sizing: border-box; flex: 0 0 auto;
}
.nrl-drills-drill { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; align-items: baseline; }
.nrl-drills-drill .nrl-drills-why, .nrl-drills-drill .nrl-loop-balance { grid-column: 1 / -1; }
.nrl-drills-name { font-family: var(--nrl-f-label); font-weight: 700; font-size: 0.9375rem; letter-spacing: 0.03em; text-transform: uppercase; line-height: 1.15; }
.nrl-drills-effect { font-size: 0.75rem; color: var(--nrl-text-2); text-align: right; }
.nrl-drills-drill .nrl-loop-balance { font-size: 0.75rem; }
.nrl-drills-on { box-shadow: inset 0 0 0 2px var(--nrl-accent); }
.nrl-drills-locked .nrl-drills-name, .nrl-drills-locked .nrl-drills-effect, .nrl-drills-locked .nrl-loop-balance { opacity: 0.55; }
.nrl-drills-why { font-size: 0.75rem; color: var(--nrl-neg); }
.nrl-drills-phead { display: flex; justify-content: space-between; gap: 8px; font-family: var(--nrl-f-num); font-size: 0.6875rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); padding: 2px 4px; position: sticky; top: 0; background: var(--nrl-sheet); z-index: 1; }
.nrl-drills-player { display: grid; grid-template-columns: 1.4em minmax(0, 1fr) auto; gap: 8px; align-items: center; }
.nrl-drills-tick { width: 1.2em; height: 1.2em; border-radius: 4px; box-shadow: inset 0 0 0 1px var(--nrl-outline, var(--nrl-line)); display: inline-flex; align-items: center; justify-content: center; color: var(--nrl-accent); font-weight: 700; }
.nrl-drills-blocked .nrl-drills-tick, .nrl-drills-blocked .nrl-drills-who { opacity: 0.5; }
.nrl-drills-who { display: flex; flex-direction: column; min-width: 0; }
.nrl-drills-pname { font-weight: 600; overflow-wrap: anywhere; }
.nrl-drills-pos { font-size: 0.6875rem; color: var(--nrl-muted); }
.nrl-drills-change { font-size: 0.875rem; white-space: nowrap; }
.nrl-drills-player .nrl-drills-why { text-align: right; }
.nrl-drills-cap { font-size: 0.6875rem; color: var(--nrl-muted); }
.nrl-drills-none { color: var(--nrl-text-2); margin: 4px; }
.nrl-drills-status { margin: 4px 0 0; font-size: 0.75rem; color: var(--nrl-text-2); flex: 0 0 auto; }
/* Empty, it takes no room (it stays in place for a screen reader). */
.nrl-drills-status:empty { margin: 0; }
.nrl-drills-status.nrl-drills-warn { color: var(--nrl-neg); }
.nrl-drills-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 14px; margin-bottom: 6px; flex: 0 0 auto; }
.nrl-drills-bar .nrl-drills-status { margin: 0; }
.nrl-drills-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; padding-top: 6px; flex: 0 0 auto; }
.nrl-drills-summary { display: flex; flex-wrap: wrap; gap: 2px 14px; align-items: center; min-width: 0; }
.nrl-drills-sumline { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.nrl-drills-actions { display: flex; gap: 8px; margin-left: auto; }
/* Drill and club action dialogs: the list scrolls if it must; the head and the buttons hold still. */
.nrl-drills-modal .nrl-drills-dialog { display: flex; flex-direction: column; gap: 6px; max-height: 100%; min-height: 0; }
.nrl-modal.nrl-drills-modal { display: flex; flex-direction: column; overflow: hidden; }
.nrl-modal.nrl-drills-modal > .nrl-drills-dialog { flex: 1 1 auto; }
.nrl-drills-dialog h2 { margin: 0; font-family: var(--nrl-f-label); font-size: 1.125rem; letter-spacing: 0.03em; text-transform: uppercase; flex: 0 0 auto; }
.nrl-drills-dlist { display: flex; flex-direction: column; gap: 4px; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-drills-dline { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 4px 10px; min-height: 32px; box-sizing: border-box; border-radius: 10px; background: var(--nrl-panel); flex: 0 0 auto; }
.nrl-drills-dialog .nrl-drills-summary, .nrl-drills-dialog .nrl-drills-actions, .nrl-drills-dialog .nrl-drills-foot, .nrl-drills-dialog .nrl-drills-status { flex: 0 0 auto; }
@media (max-height: 340px) {
  .nrl-drills-drill, .nrl-drills-player { padding: 4px 8px; }
  .nrl-drills .nrl-screen-head { margin-bottom: 4px; }
}


/* The card catalogue and its bottom bar belong only to Drills. Sponsors and
   Supporters still use the list rules above, and several screens use the dialog. */
[data-drills-screen] .nrl-screen-tools { overflow: visible; }
[data-drills-screen] .nrl-drills-bank { display: grid; grid-template-columns: auto minmax(0, 1fr); flex: 0 1 auto; overflow: visible; }
[data-drills-screen] .nrl-drills-bank .nrl-loop-balance, [data-drills-screen] .nrl-drills-bar .nrl-loop-balance { flex-wrap: wrap; }
[data-drills-screen] .nrl-drills-body { display: block; overflow: auto; overscroll-behavior: contain; }
[data-drills-screen] .nrl-drills-list {
  --nrl-drill-card-width: 148px;
  display: grid; grid-template-columns: repeat(auto-fit, var(--nrl-drill-card-width)); gap: 14px 10px;
  padding: 14px 6px 8px; overflow: visible;
}
[data-drills-screen] [data-drill] { --nrl-cardpart-size: var(--nrl-drill-card-width); }
[data-drills-screen] .nrl-drills-list .nrl-cardpart-reason { margin-block-start: auto; }
[data-drills-screen] .nrl-drills-players { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); padding: 4px 6px 6px; overflow: visible; }
[data-drills-screen] .nrl-drills-players:empty { display: none; }
[data-drills-screen] .nrl-drills-phead { position: static; grid-column: 1 / -1; }
[data-drills-screen] .nrl-drills-on { box-shadow: inset 0 0 0 2px #b8e64a; }
[data-drills-screen] .nrl-drills-change { white-space: normal; text-align: right; }
[data-drills-screen] .nrl-drills-bar { gap: 4px 12px; border-top: 1px solid var(--nrl-line); padding-top: 6px; margin-bottom: 0; }
.nrl-drills-bar-info { flex: 1 1 210px; min-width: 0; }
.nrl-drills-selection { display: block; }
.nrl-drills-selection:empty { display: none; }
[data-drills-screen] .nrl-drills-bar .nrl-btn { min-height: 44px; }
@media (orientation: landscape) and (max-height: 450px) {
  [data-drills-screen] .nrl-drills-list { --nrl-drill-card-width: 190px; padding-top: 4px; }
  [data-drills-screen] [data-drill] { --nrl-cardpart-height: 136px; }
  [data-drills-screen] .nrl-cardpart-title { display: block; overflow: visible; font-size: .8125rem; }
  [data-drills-screen] .nrl-cardpart-art { min-block-size: 28px; }
  [data-drills-screen] .nrl-cardpart-icon { width: 24px; height: 24px; margin-left: 6px; margin-right: auto; }
}
`;
