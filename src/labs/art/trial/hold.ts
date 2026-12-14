import { CONTACT_FOOT, CONTACT_X, type ContactBody } from '../../../art/prototype/contact';
import { blend, standTall, type Point } from '../../../art/prototype/tackle';
import type { ContactPlayer, PlayerSnap } from '../../../match/core/snapshot';
import { clamp } from '../../../match/core/vec';
import type { ContactAnimation } from '../../../match/view/contactAnimation';
import { BUMP_TICKS, type ContactLayout } from '../../../match/view/contactLayout';
import { screenPlayerFacing } from '../../../match/view/screenFacing';
import { hand, type Uniform } from './frame';
import { substep, type PitchPicture } from './pose';

interface Member { player: PlayerSnap; person: Uniform; picture: PitchPicture }

/**
 * The ordinary shared drawing places the oval on the far hip. Bring it in on
 * the arm used by the trial runner. Work in the shared picture's own axes,
 * so the same point also drives foreground clearance and a mirrored layout.
 */
export function hold(layout: ContactLayout, state: ContactAnimation, member: (p: ContactPlayer) => Member,
  dir: number): ContactLayout {
  const { pose, left } = layout;
  if (pose.offloadRelease) return layout; // The flight already owns this ball.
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
  const brace: Point = [(hip[0] + shoulder[0]) / 2 + elbow, shoulder[1] + 1.8];
  let centre = blend(from, brace, pressure);
  if (state.kind === 'steal') {
    // The first defender owns the strip from the award. His forearm follows
    // the transfer out of the runner's grip and into his own travelling hand.
    centre = blend(centre, endpoint(owner, member(owner.player), 'carry'), clamp(since / 3, 0, 1));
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
  return { ...layout, pose: { ...pose, ball: [centre[0] - 4, centre[1] - 3] } };
}
