// src/match/hoops/phases/shot.ts — the shot (spec §5.1): the shooter gathers, the
// make is rolled at the release and the ball flies its planned arc to the rim, where
// it is shown going in or not. As the ball goes up the bigs crash, the guards get
// back, and every defender boxes out his man. A make gives the other side the ball
// (an inbound); a miss comes off the rim to the rebound.
import { speedOf } from '../../core/body';
import { dist, type Vec } from '../../core/vec';
import { attackDir, distToHoop, hoopOf, otherSide, zoneOf, zonePoints } from '../court';
import { contestOf, shotContest, type ShotSituation, type ShotStyle } from '../contests';
import { HOOPS } from '../knobs';
import { boxOutSpot, send, setShape, spotOf, toward } from '../positions';
import { finishRating } from '../sheets';
import { defenceOf, emit, nearest, offenceOf, scoreLine, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { ballPlace } from '../ball';
import { startRebound } from './rebound';
import { changePossession } from './possession';

const ZONE_WORDS = { rim: 'at the rim', short: 'from short range', mid: 'from mid-range', three: 'a three', corner: 'a corner three', heave: 'a heave' } as const;
const CONTEST_WORDS = { open: 'open', contested: 'contested', tight: 'smothered' } as const;
const PF = 3;
const C = 4;

/** How the shot is taken: off the catch, off the dribble, or neither. */
export function shotStyle(st: HoopsState): ShotStyle {
  if (st.drove) return 'dribble';
  return st.tick - st.caughtAt <= ticks(HOOPS.shot.catchWindow) ? 'catch' : 'set';
}

/** The shot contest's situation for `p` shooting from `at`. */
export function shotSituationFor(st: HoopsState, p: HoopsPlayer, at: Vec, style: ShotStyle, late: boolean): ShotSituation {
  const zone = zoneOf(at, attackDir(p.side));
  const near = nearest(defenceOf(st), at);
  const s = p.sheet.stats;
  return {
    zone,
    skill: zone === 'rim' ? finishRating(s) : s.shooting,
    heightCm: p.sheet.heightCm,
    defender: near ? { dist: near.d, heightCm: near.p.sheet.heightCm, set: speedOf(near.p.body) < HOOPS.shot.setSpeed } : null,
    style,
    late,
  };
}

export function startShot(st: HoopsState, h: HoopsPlayer, style: ShotStyle, late: boolean): void {
  st.phase = { kind: 'shot', start: st.tick, shooter: h.id, releaseAt: st.tick + ticks(HOOPS.shot.gather), style, late };
}

/** Bigs crash, the shooter follows a short shot, the rest get back; defenders box out. */
function reboundJobs(st: HoopsState, shooter: HoopsPlayer, shotFrom: Vec): void {
  const hoop = hoopOf(st.offence);
  const m = HOOPS.move;
  const follows = distToHoop(shotFrom, attackDir(st.offence)) < HOOPS.zones.short;
  for (const p of offenceOf(st)) {
    if (p.slot === PF || p.slot === C || (p.id === shooter.id && follows)) send(p, toward(hoop, p.body.pos, HOOPS.rebound.crashAt), m.crash, 'crash');
    else if (p.id === shooter.id) send(p, p.body.pos, m.jog, 'get-back');
    else send(p, spotOf(p.side, p.slot, HOOPS.spots.getBack), m.jog, 'get-back');
  }
  for (const d of defenceOf(st)) send(d, boxOutSpot(st, d), m.guard, 'box-out');
}

export function stepShot(st: HoopsState, ballAt: Vec): void {
  const ph = st.phase;
  if (ph.kind !== 'shot') return;
  const shooter = st.players[ph.shooter]!;
  const hoop = hoopOf(st.offence);
  const b = st.ball;
  if (b.kind === 'held') {
    // The gather: he squares up; his man closes on him, the rest hold.
    setShape(st, ballAt, new Set([shooter.id]));
    send(shooter, shooter.body.pos, HOOPS.move.jog, 'handle');
    b.dribbling = false;
    if (st.tick < ph.releaseAt) return;
    const s = HOOPS.shot;
    const sit = shotSituationFor(st, shooter, shooter.body.pos, ph.style, ph.late);
    const res = shotContest(st.rng.next(), sit);
    const from = ballPlace(b, st.tick, (id) => st.players[id]!.body).at;
    const len = dist(from, hoop);
    const points = zonePoints(sit.zone);
    st.ball = { kind: 'shot', from, to: { ...hoop }, t0: st.tick, ticks: ticks(s.flightBase + s.flightPerM * len), shooter: shooter.id, made: res.made, zone: sit.zone, points };
    const contest = contestOf(sit.defender);
    emit(st, 'shot', shooter.side, `${tag(shooter)} shoots ${ZONE_WORDS[sit.zone]}, ${CONTEST_WORDS[contest]}`, {
      player: shooter.id,
      zone: sit.zone,
      points,
      contest,
      chance: res.chance,
    });
    reboundJobs(st, shooter, shooter.body.pos);
    return;
  }
  if (b.kind !== 'shot') return;
  reboundJobs(st, shooter, b.from);
  if (st.tick < b.t0 + b.ticks) return;
  if (b.made) {
    st.score[shooter.side] += b.points;
    emit(st, 'make', shooter.side, `${tag(shooter)} scores ${b.points}. ${scoreLine(st)}`, { player: shooter.id, zone: b.zone, points: b.points });
    changePossession(st, otherSide(st.offence), 'inbound');
    return;
  }
  emit(st, 'miss', shooter.side, `${tag(shooter)} misses`, { player: shooter.id, zone: b.zone, points: b.points });
  startRebound(st, b.from);
}
