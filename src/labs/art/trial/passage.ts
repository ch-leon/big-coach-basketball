import type { ContactPlayer, PlayerSnap, Snapshot } from '../../../match/core/snapshot';
import type { Phase } from '../../../match/league/live/types';
import { contactPlayerKey, type ContactAnimation } from '../../../match/view/contactAnimation';
import type { ContactLayout } from '../../../match/view/contactLayout';
import type { PlayerPicture } from '../../../match/view/playerPicture';
import { supported } from './pose';

const phases = new Set<Phase['kind']>([
  'scrum', 'restart', 'set-piece', 'play', 'tackle', 'ruck', 'try',
  'half-time', 'full-time', 'conversion', 'penalty', 'goal',
]);

function same(p: ContactPlayer, q: ContactPlayer) {
  return contactPlayerKey(p) === contactPlayerKey(q);
}

function present(s: Snapshot, p: ContactPlayer) {
  return s.players.some(q => !q.absent && q.side === p.side && p.slot === q.slot && p.who === q.who);
}

function holds(s: Snapshot, p: ContactPlayer) {
  return s.ball.holder?.side === p.side && s.ball.holder.slot === p.slot;
}

/** Reject ambiguous ownership before touching any of the match textures. */
export function passage(s: Snapshot): boolean {
  if (!s.phase || !phases.has(s.phase.kind as Phase['kind']) || (s.ball.holder && s.ball.flight)) return false;
  const f = s.contact;
  if (!f) return true;
  const { carrier, defenders } = f;
  if (!present(s, carrier) || !defenders.length || defenders.length > 3 ||
    defenders.some(d => d.side === carrier.side || !present(s, d)) ||
    new Set(defenders.map(contactPlayerKey)).size !== defenders.length) return false;
  if (f.outcome === 'offload') return !!f.offload && ![carrier, ...defenders].some(p => holds(s, p));
  // An escape can outlive the shared drawing. The winner can already have
  // passed. If LiveView still supplies a layout, sharedContact checks its owner.
  if (s.phase.kind === 'play' && (f.outcome === 'strip' || f.outcome === 'break-tackle') &&
      f.resolvedTick !== undefined && s.tick > f.resolvedTick) return true;
  return holds(s, f.outcome === 'strip' ? defenders[0]! : carrier);
}

/** The renderer also works on a retained contact reconstructed by LiveView after a seek. */
export function sharedContact(s: Snapshot, a: ContactAnimation, layout: ContactLayout): boolean {
  const f = s.contact ?? a.contact;
  const { carrier, defenders, owner, offloadRelease } = layout.pose;
  if (a.tick !== s.tick || f.startedTick !== a.contact.startedTick || a.phase === 'ptb' ||
    !same(f.carrier, a.contact.carrier) || !same(carrier.player, f.carrier) ||
    !defenders.length || defenders.length > 3 || defenders.length !== a.joined.length ||
    defenders.length !== f.defenders.length || layout.feet.length !== defenders.length + 1) return false;
  const people = [carrier.player, ...defenders.map(d => d.player)];
  if (people.some(p => !present(s, p) || !layout.feet.some(l => same(l.player, p))) ||
    defenders.some(({ player }, i) => !same(player, a.joined[i]!.player) || !same(player, f.defenders[i]!))) return false;
  // The flight, or the player who caught it, already owns the offload.
  if (a.kind === 'offload') return !!offloadRelease && !people.some(p => holds(s, p));
  return !offloadRelease && holds(s, owner) && same(owner, a.kind === 'steal' ? defenders[0]!.player : carrier.player);
}

export function canPaint(s: Snapshot, who: PlayerSnap, p: PlayerPicture, group?: ContactLayout): boolean {
  if (p.who !== who.who || !supported(p)) return false;
  const member = group?.feet.find(t => t.player.side === who.side && t.player.slot === who.slot);
  if (member) return member.player.who === p.who && p.possession === holds(s, member.player);
  if (p.action === 'ptb') return p.possession;
  if (p.action === 'dummyHalf') return p.possession || s.ball.flight?.via === 'roll';
  return true;
}
