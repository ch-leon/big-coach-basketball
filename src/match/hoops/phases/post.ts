// src/match/hoops/phases/post.ts — the post-up (spec §5.5): a man near the basket with his
// back to it leans on his defender for a moment, and one roll says how it ends.
import { dist } from '../../core/vec';
import { mustShoot } from '../clock';
import { postContest, postEdge, type PostOutcome } from '../contests';
import { attackDir, distToHoop } from '../court';
import { interiorNow } from '../fatigue';
import { HOOPS } from '../knobs';
import { guardSpot, send, setShape, toward } from '../positions';
import { postRating } from '../sheets';
import { attack, cover } from '../tactics';
import { attackHoop, catchFlat, defenceOf, emit, markOf, nearest, offenceOf, onLast, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { floorFoul } from './foul';
import { launchPass } from './pass';
import { startShot } from './shot';
import { stolen } from './turnover';

const PG = 0;
const WORDS: Readonly<Record<PostOutcome, string>> = {
  shoots: 'turns and shoots',
  passes: 'draws a second man',
  resets: 'gives it back out',
  fouled: 'is fouled',
  loses: 'has it knocked away',
};

export function edgeOf(st: HoopsState, h: HoopsPlayer): number {
  const d = markOf(st, h);
  return postEdge({ post: postRating(h.sheet.stats), heightCm: h.sheet.heightCm, interior: interiorNow(d) + cover(st).post, defHeightCm: d.sheet.heightCm });
}

/** How much `h` wants to post his man up from here: more the better he matches up. */
export function wantsPost(st: HoopsState, h: HoopsPlayer): number {
  const p = HOOPS.post;
  const out = distToHoop(h.body.pos, attackDir(st.offence));
  if (out > p.from || out < HOOPS.zones.rim || Math.min(st.clock.shot, st.clock.game) < ticks(p.time + p.leaves)) return 0;
  return Math.max(0, p.weight * attack(st).post * (1 + (p.perPoint * edgeOf(st, h)) / 100));
}

/** `sealed`: points to his edge, for a man fed with his defender already on his back. */
export function startPost(st: HoopsState, h: HoopsPlayer, sealed = 0): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court') return;
  const outcome = postContest(st.rng.next(), edgeOf(st, h) + sealed, onLast(markOf(st, h)));
  // His man is on the wrong side of him: he leans, and cannot get set.
  if (sealed > 0) catchFlat(st, markOf(st, h), HOOPS.post.time + HOOPS.shot.gather + 0.1);
  const others = defenceOf(st).filter((q) => q.id !== markOf(st, h).id);
  const helper = outcome === 'passes' ? nearest(others, h.body.pos)!.p.id : null;
  const spot = toward(h.body.pos, attackHoop(st), Math.min(HOOPS.post.step, dist(h.body.pos, attackHoop(st))));
  st.phase = { ...ph, cut: null, post: { outcome, helper, spot, revealAt: st.tick + ticks(HOOPS.post.time) } };
}

/** He backs his man down; then it ends as it ends. */
export function stepPost(st: HoopsState, h: HoopsPlayer): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court' || !ph.post) return;
  const { outcome, helper, spot, revealAt } = ph.post;
  const d = markOf(st, h);
  const help = helper === null ? null : st.players[helper]!;
  setShape(st, h.body.pos, new Set([h.id, d.id, ...(help ? [help.id] : [])]));
  if (st.ball.kind === 'held') st.ball.dribbling = true;
  send(h, spot, HOOPS.post.pace, 'post');
  send(d, guardSpot(st, d, h.body.pos), HOOPS.move.guard, 'guard');
  if (help) send(help, toward(h.body.pos, help.body.pos, HOOPS.defence.onBall), HOOPS.move.guard, 'help');
  if (st.tick < revealAt && !mustShoot(st)) return;

  emit(st, 'post', h.side, `${tag(h)} posts up, ${WORDS[outcome]}`, { player: h.id, detail: outcome });
  st.phase = { ...ph, post: null };
  switch (outcome) {
    case 'shoots':
      return startShot(st, h, 'post');
    case 'fouled':
      return floorFoul(st, d, h, 'post');
    case 'loses':
      return stolen(st, d, h, 'stripped');
    case 'passes':
      return launchPass(st, h, markOf(st, help!));
    case 'resets': {
      // To the point guard, or from him to whoever is furthest out.
      const mates = offenceOf(st).filter((p) => p.id !== h.id);
      return launchPass(st, h, mates.find((p) => p.slot === PG) ?? mates[0]!);
    }
  }
}
