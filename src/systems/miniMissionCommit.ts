// Direct coach actions own one verified write. The quote itself never changes the career.
import { getActiveSlot, saveIfChanged } from '../core/save';
import { getState, loadState, setState, stateInstallation, type GameState } from '../core/state';
import { careerNamespace } from '../core/storage/local';
import { publishDecision } from './events';
import { missionHeldProblem } from './missionCommit';
import {
  quoteMiniMission, quoteMiniMissionAbandon,
  type MiniMissionPreview, type MiniMissionAbandonPreview, type MiniMissionRefusal,
} from './miniMissions/preview';
import { validMiniMissions } from './miniMissions/validation';
import { miniMissionSelectionView } from './miniMissions/selection';
import { resolveCurfewChoice } from './miniMissions/curfew';
import { commitUndo, currentOffer } from './undo';

type Preview = MiniMissionPreview | MiniMissionAbandonPreview;
type Captured<T extends Preview> = { ok: true; preview: T } | MiniMissionRefusal;
type Confirmation =
  | { ok: true; state: GameState; preview: Preview }
  | { ok: false; reason: 'changed'; message: string; preview: Preview }
  | MiniMissionRefusal;
interface Owner { slot: number; namespace: string | null; installation: number; source: GameState; quote: string }
const owners = new WeakMap<Preview, Owner>();

/** Like reviewing a result, keep the current screen installation. Save the
 * entire candidate first so a refused write cannot strand a partial edit. */
function commitCurfew(change: (s: GameState) => GameState | string): string | null {
  const held = missionHeldProblem();
  if (held) return held.message;
  commitUndo();
  const s = getState();
  if (s.sacked || s.competitions?.leagueCareer?.phase !== 'active' || !validMiniMissions(s)) return 'Check the player and mission again.';
  const next = change(s);
  if (typeof next === 'string') return next;
  if (!validMiniMissions(next) || !saveIfChanged(next,true) || getState() !== s) return 'Couldn’t save the choice. Try again.';
  setState({squad:next.squad,miniMissions:next.miniMissions});
  return null;
}

export function setCurfewOmission(runKey: string, omit: boolean) {
  return commitCurfew(s => {
    const run = s.miniMissions.active;
    if (run?.terms.runKey !== runKey || run.terms.kind !== 'missedCurfew' || run.won || !run.curfew)
      return 'This omission is no longer available.';
    const {omitAt,...curfew} = run.curfew;
    if (omit === !!omitAt) return 'This selection has changed.';
    const side = miniMissionSelectionView(s,run);
    if (omit && (side.blocked || side.absent || !side.starters.some(id => id && id !== run.terms.people[0]!.id)))
      return 'Choose a League game with available cover.';
    const next = omit ? {...curfew,omitAt:s.competitions!.calendar!.elapsedIntervals + 1} : curfew;
    return {...s,miniMissions:{...s.miniMissions,active:{...run,curfew:next}}};
  });
}

export function chooseCurfewTrait(runKey: string, choice: 'keep' | 'swap') {
  return commitCurfew(s => resolveCurfewChoice(s,runKey,choice));
}

/** Viewing a result only dismisses the reminder. Keep the same installation so
 * the week receipt, Card Week hand and the coach's other screens keep ownership. */
export function reviewMiniMission(runKey: string): boolean {
  const state = getState();
  const m = state.miniMissions;
  const found = m.results.find(r => r.terms.runKey === runKey);
  if (!found || found.reviewed) return !!found;
  if (missionHeldProblem(state)) return false;
  const miniMissions = { ...m, results: m.results.map(r => r === found ? { ...r, reviewed:true } : r) };
  if (!saveIfChanged({ ...state, miniMissions }, true) || getState() !== state) return false;
  setState({ miniMissions });
  return true;
}

function fingerprint(s: GameState, preview: Preview): string {
  return JSON.stringify([preview, s.capAccount, s.clubLoop, s.money, s.lineup, s.squad, s.cardWeek?.weeklyFatigue]);
}

function remember<T extends Preview>(s: GameState, preview: T): T {
  owners.set(preview, { source: s, slot: getActiveSlot(), namespace: careerNamespace(),
    installation: stateInstallation(), quote: fingerprint(s, preview) });
  return preview;
}

function capture<T extends Preview>(quote: (s: GameState) => Captured<T>): Captured<T> {
  const held = missionHeldProblem();
  if (held) return { ok: false, ...held };
  commitUndo();
  const source = getState();
  const result = quote(source);
  return result.ok ? { ok: true, preview: remember(source, result.preview) } : result;
}

export function captureMiniMissionPreview(eventId: string, option = 0): Captured<MiniMissionPreview> {
  return capture(s => quoteMiniMission(s, eventId, option));
}

export function captureMiniMissionAbandon(runKey: string): Captured<MiniMissionAbandonPreview> {
  return capture(s => quoteMiniMissionAbandon(s, runKey));
}

export function confirmMiniMission(preview: Preview): Confirmation {
  const held = missionHeldProblem();
  if (held) return { ok: false, ...held };
  if (currentOffer()) return { ok: false, reason: 'held', message: 'Finish the open Undo before confirming.' };
  const owner = owners.get(preview);
  if (!owner || owner.installation !== stateInstallation() || owner.slot !== getActiveSlot() || owner.namespace !== careerNamespace())
    return { ok: false, reason: 'stale', message: 'Reopen this decision in the current career.' };
  const s = getState();
  const fresh = preview.action === 'start' ? quoteMiniMission(s, preview.eventId, preview.terms)
    : quoteMiniMissionAbandon(s, preview.run.terms.runKey);
  if (!fresh.ok) return fresh;
  if (owner.source !== s || owner.quote !== fingerprint(s, fresh.preview) || owner.quote !== fingerprint(s, preview)) {
    owners.delete(preview);
    return { ok: false, reason: 'changed', message: 'The terms changed. Check the updated preview.', preview: remember(s, fresh.preview) };
  }
  const candidate = fresh.booked.state;
  if (!validMiniMissions(candidate)) return { ok: false, reason: 'stale', message: 'Reopen the decision to check the current terms.' };
  if (!saveIfChanged(candidate, true))
    return { ok: false, reason: 'storage', message: 'The mission could not be saved. Nothing changed.' };
  owners.delete(preview);
  loadState(candidate);
  if (getState() === candidate) publishDecision(fresh.booked);
  return { ok: true, state: candidate, preview: fresh.preview };
}

/** Changing the decision's subject is an explicit saved action, separate from
 * browsing pupils. Keep the original draw, deadline, fee and available pairs. */
export function selectMiniMissionMentor(eventId: string, id: string): string | null {
  const held = missionHeldProblem();
  if (held) return held.message;
  commitUndo();
  const s = getState();
  const {invitation} = s.miniMissions;
  const unavailable = 'This mentor is no longer available.';
  if (s.sacked || !invitation?.otherMentors || invitation.terms.kind !== 'veteranMentor'
    || invitation.terms.eventId !== eventId || !validMiniMissions(s)) return unavailable;
  const [terms,...alternatives] = invitation.otherMentors.filter(t => t.people[0].id === id);
  if (!terms) return unavailable;
  const others = [...invitation.otherMentors.filter(t => t.people[0].id !== id),invitation.terms];
  for (const t of invitation.alternatives ?? []) if (t.kind === 'veteranMentor') others.push(t);
  const pending = s.eventDeck.pending.map(e => e.id === eventId ? {...e,subjectId:id,subjectName:terms.people[0].name} : e);
  const next = { ...s,eventDeck:{...s.eventDeck,pending}, miniMissions:{...s.miniMissions,invitation:{
    terms,offeredAt:invitation.offeredAt,otherMentors:others,...(alternatives.length ? {alternatives} : {}),
  }} };
  if (![terms,...alternatives].some(t => quoteMiniMission(next,eventId,t).ok)) return unavailable;
  if (!saveIfChanged(next,true) || getState() !== s) return 'Couldn’t save the new mentor. Nothing changed.';
  setState({eventDeck:next.eventDeck,miniMissions:next.miniMissions});
  return null;
}
