// Direct coach actions own one verified write. The quote itself never changes the career.
import { getActiveSlot, saveIfChanged } from '../core/save';
import { getState, loadState, stateInstallation, type GameState } from '../core/state';
import { careerNamespace } from '../core/storage/local';
import { publishDecision } from './events';
import { missionHeldProblem } from './missionCommit';
import {
  quoteMiniMission, quoteMiniMissionAbandon,
  type MiniMissionPreview, type MiniMissionAbandonPreview, type MiniMissionRefusal,
} from './miniMissions/preview';
import { validMiniMissions } from './miniMissions/validation';
import { commitUndo, currentOffer } from './undo';

type Preview = MiniMissionPreview | MiniMissionAbandonPreview;
type Captured<T extends Preview> = { ok: true; preview: T } | MiniMissionRefusal;
type Confirmation =
  | { ok: true; state: GameState; preview: Preview }
  | { ok: false; reason: 'changed'; message: string; preview: Preview }
  | MiniMissionRefusal;
interface Owner { slot: number; namespace: string | null; installation: number; source: GameState; quote: string }
const owners = new WeakMap<Preview, Owner>();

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
