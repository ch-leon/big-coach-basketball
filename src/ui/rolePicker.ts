// src/ui/rolePicker.ts — "What are you promising him?" (docs/specs/basketball-club-features.md §3): the
// three roles with their price, asked as a man signs or renews. Recruit and Contracts open it as a
// dialog; the player page, a dialog itself, puts it in its own sheet.
import { getState, stateInstallation, type GameState } from '../core/state';
import { careerActionClock } from '../core/season';
import { PROMISES, promiseState, ROLE_NAMES, ROLES, roleTerms, type Role } from '../data/promises';
import { ROTATION_NAMES } from '../match/club/plans';
import { capRoomFor, contractActionView, renewalAsk, salaryDemand } from '../systems/cap';
import { renewalRefusal } from '../systems/contracts';
import { promisedNow, roleFits } from '../systems/promises';
import { hasStaff } from '../systems/staff';
import { fmtMoney } from '../utils/money';
import { button, closeModal, el, openModal } from './dom';

export interface RoleOffer { role: Role; salary: number; /** Room for it under the cap. */ affordable: boolean }

/** The three roles as he prices them now. Pure. */
export function roleOffers(s: GameState, playerId: string): RoleOffer[] {
  const agent = s.freeAgents.find((p) => p.id === playerId);
  if (agent) return ROLES.map((role) => {
    const salary = salaryDemand(agent, role);
    return { role, salary, affordable: capRoomFor(s.squad, s.capAccount, careerActionClock(s).season, salary) };
  });
  const man = s.squad.find((p) => p.id === playerId);
  if (!man) return [];
  const p = contractActionView(s, man), welfare = hasStaff(s, 'welfare');
  return ROLES.map((role) => ({ role, salary: renewalAsk(p, welfare, role).salary, affordable: !renewalRefusal(s, p, role) }));
}

/** What the club has promised already, and whether its minutes have room for one more in `role`. Pure. */
export function promiseBook(s: GameState, role: Role, playerId: string): { now: string; fits: boolean; fit: string } {
  const { starter, rotation } = promisedNow(s.squad, playerId);
  const plan = s.lineup.minutes ? 'your minutes' : `your ${ROTATION_NAMES[s.lineup.rotation]} rotation`;
  const fits = roleFits(s, role, playerId);
  return {
    now: `Promised now: ${starter} ${starter === 1 ? 'Starter' : 'Starters'}, ${rotation} Rotation.`,
    fits,
    fit: !PROMISES.share[role] ? 'He makes no claim on your minutes.' : fits ? `Fits ${plan}.` : `More than ${plan} can keep.`,
  };
}

interface PickerIn { playerId: string; onPick: (role: Role) => void; onCancel: () => void }

/** The question itself. The role he has now is picked, or Rotation, or the dearest the cap can hold. */
export function rolePicker({ playerId, onPick, onCancel }: PickerIn): HTMLElement {
  ensureStyles();
  const s = getState();
  const signing = s.freeAgents.some((p) => p.id === playerId);
  const found = (signing ? s.freeAgents : s.squad).find((p) => p.id === playerId)!;
  const man = signing ? found : contractActionView(s, found); // between seasons, the deal he is on now
  const offers = roleOffers(s, playerId);
  const canHave = (role: Role | undefined): boolean => offers.some((o) => o.role === role && o.affordable);
  let picked: Role = [man.deal?.promise, 'rotation' as const, 'starter' as const].find(canHave) ?? 'starter';

  const fit = el('p', { class: 'nrl-roles-fit', attrs: { role: 'status', 'data-role-fit': '' } });
  const go = button(signing ? 'Sign him' : 'Renew him', () => onPick(picked), { class: 'nrl-btn-primary' });
  go.setAttribute('data-role-confirm', '');
  const cancel = button('Cancel', onCancel, { class: 'nrl-btn-outline' });
  cancel.setAttribute('data-role-cancel', '');
  const choices = offers.map(({ role, salary, affordable }) => {
    const b = el('button', { class: 'nrl-btn nrl-role', attrs: { type: 'button', 'data-role': role }, onClick: () => { picked = role; draw(); } },
      el('span', { class: 'nrl-role-name', text: ROLE_NAMES[role] }),
      el('span', { class: 'nrl-role-terms', text: roleTerms(role) }),
      el('span', { class: 'nrl-role-price', text: fmtMoney(salary) }),
      el('span', { class: 'nrl-role-terms', text: affordable ? 'a season' : 'over the cap' }));
    b.disabled = !affordable;
    return { role, b };
  });
  function draw(): void {
    for (const { role, b } of choices) b.setAttribute('aria-pressed', String(role === picked));
    const book = promiseBook(getState(), picked, playerId);
    fit.textContent = `${book.now} ${book.fit}`;
    fit.toggleAttribute('data-warn', !book.fits);
    go.disabled = !canHave(picked);
  }
  draw();
  const broken = signing ? null : promiseState(man);
  return el('section', { class: 'nrl-roles', attrs: { 'data-role-picker': playerId, 'aria-label': `What are you promising ${man.name}?` } },
    el('h2', { class: 'nrl-roles-title', text: 'What are you promising him?' }),
    el('p', { class: 'nrl-roles-who', text: broken?.state === 'broken'
      ? `${man.name} asks more: promised ${broken.promised}% of the match, playing ${broken.playing}%.`
      : `${man.name} takes less for more of the match.` }),
    el('div', { class: 'nrl-roles-row' }, ...choices.map((c) => c.b)),
    fit,
    el('div', { class: 'nrl-roles-actions' }, cancel, go));
}

/** The same as a dialog over a screen. */
export function openRolePicker(playerId: string, onPick: (role: Role) => void): void {
  const installation = stateInstallation();
  const body = rolePicker({ playerId, onCancel: closeModal, onPick: (role) => {
    closeModal();
    if (installation === stateInstallation()) onPick(role); // another career loaded under it
  } });
  openModal(body, { class: 'nrl-roles-modal', closeOnEscape: true });
}

function ensureStyles(): void {
  if (document.getElementById('nrl-roles-styles')) return;
  const style = document.createElement('style');
  style.id = 'nrl-roles-styles';
  style.textContent = `
.nrl-modal.nrl-roles-modal { width: min(34rem, calc(100vw - 32px)); max-width: none; padding: 14px 16px; }
.nrl-roles { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.nrl-roles-title { margin: 0; font: 400 1.125rem/1.1 var(--nrl-f-display); letter-spacing: -.02em; text-transform: uppercase; }
.nrl-roles-who, .nrl-roles-fit { margin: 0; font-size: .8125rem; line-height: 1.3; color: var(--nrl-text-2); }
.nrl-roles-fit[data-warn] { color: var(--nrl-neg); }
.nrl-roles-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.nrl-btn.nrl-role { min-width: 0; min-height: 44px; padding: 10px 6px; display: flex; flex-direction: column; align-items: center; gap: 3px; border-radius: 12px;
  background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line-2); color: var(--nrl-text); text-transform: none; letter-spacing: 0; white-space: normal; }
.nrl-btn.nrl-role[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--nrl-accent); }
.nrl-role-name { font: 700 .9375rem/1.1 var(--nrl-f-label); letter-spacing: .04em; text-transform: uppercase; }
.nrl-role-terms { font: 500 .6875rem/1.2 var(--nrl-f-body); color: var(--nrl-text-2); }
.nrl-role-price { margin-top: 3px; font: 700 .9375rem/1 var(--nrl-f-num); }
.nrl-roles-actions { display: flex; justify-content: flex-end; gap: 8px; }
.nrl-roles-actions .nrl-btn { min-height: 44px; }
`;
  document.head.appendChild(style);
}
