import { CONTACT_BEATS, CONTACT_FOOT, CONTACT_X, type ContactBody, type ContactPose } from '../../../art/prototype/contact';
import { blend, standTall, type Point } from '../../../art/prototype/tackle';
import type { ContactPlayer, PlayerSnap } from '../../../match/core/snapshot';
import { clamp } from '../../../match/core/vec';
import type { ContactAnimation } from '../../../match/view/contactAnimation';
import { BUMP_TICKS, type ContactLayout } from '../../../match/view/contactLayout';
import { screenPlayerFacing } from '../../../match/view/screenFacing';
import { hand, type Uniform } from './frame';
import { substep, type PitchPicture } from './pose';

interface Member { player: PlayerSnap; person: Uniform; picture: PitchPicture }

type ContactFinish =
  | { kind: 'dominant'; impact: number }
  | { kind: 'steal'; pull: number }
  | { kind: 'break'; drive: number; recoil: number }
  | { kind: 'offload'; follow: number };

export interface TrialContactPose extends ContactPose {
  brace?: number;
  joinedBrace?: readonly number[];
  finish?: ContactFinish;
}

function contactFinish(state: ContactAnimation): ContactFinish | undefined {
  if (state.resolvedTick === null || state.tick < state.resolvedTick) return;
  const age = state.tick - state.resolvedTick;
  if (state.kind === 'dominant' && state.phase !== 'ptb') {
    // Peak just after the hit. Settle into the recorded landing before the palm plants.
    const last = (state.contact.releaseTick ?? state.resolvedTick + 21) - state.resolvedTick - 1;
    const end = Math.min(7, last * CONTACT_BEATS.supportAt);
    if (age < end) return { kind: 'dominant', impact: (age ? 1 : .55) * Math.min(1, (end - age) / Math.max(1, end - 2)) };
  }
  if (state.kind === 'steal') return { kind: 'steal', pull: clamp(age / 3, 0, 1) };
  if (state.kind === 'break') {
    const last = state.variant === 'bump' ? BUMP_TICKS - 1 : 3;
    const drive = Math.min(.65 + age * .35, 1) * clamp((last - age) / 4, 0, 1);
    const recoil = clamp(age / 2, 0, 1) * clamp((last - age) / 3, 0, 1);
    if (drive || recoil) return { kind: 'break', drive, recoil };
  }
  if (state.kind === 'offload') {
    // The shared throwing arm finishes retracting six ticks after release.
    const last = Math.min(6, (state.contact.releaseTick ?? state.resolvedTick + 7) - state.resolvedTick - 1);
    const follow = Math.min(.55 + age * .45, 1) * clamp((last - age) / 4, 0, 1);
    if (follow) return { kind: 'offload', follow };
  }
  return undefined;
}

/** Sample the load as the defender closes his grip and hands it into the authored fall. */
function braceWeight(state: ContactAnimation): number {
  const lowFall = state.kind === 'low' && state.resolvedTick !== null && state.tick >= state.resolvedTick;
  if ((state.kind !== 'wrap' && !lowFall) || state.variant !== 'square' ||
    !state.joined.length || state.contact.outcome === 'held-up') return 0;
  const joined = state.tick - state.joined[0]!.tick;
  const plant = CONTACT_BEATS.joinTicks;
  const second = state.joined[1];
  const closing = second ? clamp((state.tick - second.tick) / plant, 0, 1) : 0;
  const clear = 1 - closing * closing * (3 - 2 * closing);
  const single = joined <= plant ? clamp(joined / plant, 0, 1) : Math.max(.25, 1 - (joined - plant) / 4);
  const load = single * clear;
  if (state.resolvedTick === null) return load;
  const fall = Math.min(4, Math.max(1, (state.contact.releaseTick ?? state.resolvedTick + 5) - state.resolvedTick - 1));
  return load * clamp(1 - (state.tick - state.resolvedTick) / fall, 0, 1);
}

/** Each late defender settles on his own join tick, then gives way to the shared fall. */
function joinedBrace(state: ContactAnimation): readonly number[] | undefined {
  if (state.kind !== 'wrap' || state.joined.length < 2 || state.contact.outcome === 'held-up' || state.phase === 'ptb') return;
  const plant = CONTACT_BEATS.joinTicks;
  const heldAt = state.resolvedTick ?? state.tick;
  const fall = Math.min(4, Math.max(1, (state.contact.releaseTick ?? heldAt + 5) - heldAt - 1));
  const clear = clamp(1 - (state.tick - heldAt) / fall, 0, 1);
  const loads = state.joined.map(({ tick }, i) => {
    if (i === 0) return 0;
    const age = heldAt - tick;
    const closing = clamp(age / plant, 0, 1);
    const settle = Math.max(.6, 1 - Math.max(0, age - plant) / 6);
    return closing * closing * (3 - 2 * closing) * settle * clear;
  });
  return loads.some(Boolean) ? loads : undefined;
}

/**
 * The ordinary shared drawing places the oval on the far hip. Bring it in on
 * the arm used by the trial runner. Work in the shared picture's own axes,
 * so the same point also drives foreground clearance and a mirrored layout.
 */
export function hold(layout: ContactLayout, state: ContactAnimation, member: (p: ContactPlayer) => Member,
  dir: number): ContactLayout & { pose: TrialContactPose } {
  const { pose, left } = layout;
  const finish = contactFinish(state);
  if (pose.offloadRelease) {
    // The flight already owns the oval. Pass through its release anchor and throwing arm.
    return finish ? { ...layout, pose: { ...pose, finish } } : layout;
  }
  const { carrier, defenders } = pose;
  const entry = member(carrier.player);
  const age = state.tick - state.contact.startedTick;
  const since = state.resolvedTick === null ? 0 : state.tick - state.resolvedTick;
  const owner = state.kind === 'steal' ? defenders[0]! : carrier;
  const stature = owner.running ? 0 : member(owner.player).person.look.stature;
  const dy = standTall(owner.pose, stature).shoulder[1] - owner.pose.shoulder[1];

  function endpoint(body: ContactBody, m: Member, action: 'carry' | 'ptb'): Point {
    const { player, picture, person } = m;
    const p: PitchPicture = action === 'carry' && picture.action === 'carry' ? picture : {
      who: picture.who, action, possession: true, frame: 0, left: picture.left, facing: picture.facing,
      ...(action === 'carry' ? screenPlayerFacing(player, player, dir) : {}),
    };
    const at = hand(person, p, substep(player, p));
    const x = body === carrier ? CONTACT_X : body.pose.hip[0];
    const y = body === carrier ? CONTACT_FOOT : Math.max(body.pose.foot[1], body.pose.farFoot[1]);
    return [x + (left ? -at.x : at.x), y + at.y - dy];
  }

  const incoming = endpoint(carrier, entry, 'carry');
  // A short kick can turn into a tackle before the tuck has finished.
  const caught = entry.player.aerialCatchTick;
  const from: Point = caught !== undefined && caught <= state.contact.startedTick && state.contact.startedTick - caught < 6
    ? [CONTACT_X, incoming[1]] : incoming;
  const { hip, shoulder } = carrier.pose;
  const pressure = clamp(age / 3, 0, 1);
  const elbow = (from[0] - CONTACT_X) * .54;
  const tuck: Point = [(hip[0] + shoulder[0]) / 2 + elbow, shoulder[1] + 1.8];
  let centre = blend(from, tuck, pressure);
  if (state.kind === 'steal') {
    // The first defender owns the strip from the award. His forearm follows
    // the transfer out of the runner's grip and into his own travelling hand.
    centre = blend(centre, endpoint(owner, member(owner.player), 'carry'), finish?.kind === 'steal' ? finish.pull : 0);
  } else if (state.kind === 'break') {
    const end = state.variant === 'bump' ? BUMP_TICKS - 1 : 3;
    centre = blend(centre, incoming, clamp(since / end, 0, 1));
  } else if (state.contact.releaseTick !== undefined && state.resolvedTick !== null &&
      state.contact.outcome !== 'held-up') {
    const last = Math.max(1, state.contact.releaseTick - state.resolvedTick - 1);
    const rise = clamp((since / last - .38) / .62, 0, 1);
    centre = blend(centre, endpoint(carrier, entry, 'ptb'), rise);
  }
  // ContactPose stores a top-left corner before standContact applies stature.
  const brace = braceWeight(state);
  const joins = joinedBrace(state);
  return { ...layout, pose: { ...pose, ball: [centre[0] - 4, centre[1] - 3], ...(brace > 0 && { brace }),
    ...(joins && { joinedBrace: joins }), ...(finish && { finish }) } };
}
