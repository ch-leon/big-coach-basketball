// src/match/hoops/phases/shot.ts — the shot (spec §5.1): the shooter gathers, the
// make is rolled at the release and the ball flies its planned arc to the rim, where
// it is shown going in or not. As the ball goes up the bigs crash, the guards get
// back, and every defender boxes out his man. A make gives the other side the ball
// (an inbound); a miss comes off the rim to the rebound. A shot released before the
// buzzer counts: when it comes down after the quarter's time is up, the quarter ends.
import { speedOf } from '../../core/body';
import { dist, type Vec } from '../../core/vec';
import { attackDir, distToHoop, hoopOf, otherSide, zoneOf, zonePoints } from '../court';
import { capReached, quarterOver, timeLeft } from '../clock';
import { contestOf, scoreChance, shotContest, type ShotSituation, type ShotStyle } from '../contests';
import { interiorNow, tiredness } from '../fatigue';
import { HOOPS } from '../knobs';
import { playOn } from '../plays/where';
import { bite } from '../matchups';
import { boxOutSpot, send, setShape, spotOf, toward } from '../positions';
import { finishRating } from '../sheets';
import { attack, cover } from '../tactics';
import { defenceOf, emit, onLast, nearest, offenceOf, scoreLine, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { ballPlace } from '../ball';
import { callFoul } from './foul';
import { startFreeThrows } from './freeThrows';
import { startBlocked, startRebound } from './rebound';
import { afterBasket } from './possession';
import { endQuarter } from './quarter';

const ZONE_WORDS = { rim: 'at the rim', short: 'from short range', mid: 'from mid-range', three: 'a three', corner: 'a corner three', heave: 'a heave' } as const;
const CONTEST_WORDS = { open: 'open', contested: 'contested', tight: 'smothered' } as const;
const PF = 3;
const C = 4;

/** How the shot is taken: off the catch, off the dribble, or neither. */
export function shotStyle(st: HoopsState): ShotStyle {
  if (st.drove) return 'dribble';
  return st.caught && st.tick - st.caught.at <= ticks(HOOPS.shot.catchWindow) ? 'catch' : 'set';
}

/** `q` as the shot contest sees him, `d` m from the shooter. */
const contesting = (st: HoopsState, q: HoopsPlayer, d: number): NonNullable<ShotSituation['defender']> => ({
  dist: d,
  heightCm: q.sheet.heightCm,
  set: st.tick >= q.flatUntil && speedOf(q.body) < HOOPS.shot.setSpeed,
  tired: tiredness(q.man.legs),
  careful: onLast(q),
  interior: interiorNow(q),
});

/**
 * Who contests a shot from `at`: the nearest defender, but at the rim whoever of those near enough
 * leaves the shooter the least chance. That is the best rim protector, unless another man is all over him.
 */
export function contesterOf(st: HoopsState, p: HoopsPlayer, at: Vec): { p: HoopsPlayer; d: number } | null {
  const near = nearest(defenceOf(st), at);
  if (!near || near.d > HOOPS.shot.near || zoneOf(at, attackDir(p.side)) !== 'rim') return near;
  const skill = finishRating(p.sheet.stats);
  const left = (q: HoopsPlayer): number => scoreChance({ zone: 'rim', skill, heightCm: p.sheet.heightCm, defender: contesting(st, q, dist(q.body.pos, at)), style: 'set', late: false });
  const there = defenceOf(st).filter((q) => st.tick >= q.flatUntil && dist(q.body.pos, at) <= HOOPS.shot.near);
  const best = there.reduce((a, b) => (left(b) < left(a) ? b : a), near.p);
  return { p: best, d: dist(best.body.pos, at) };
}

/** Is `p` close enough in to finish a lob in the air? */
export const atRim = (st: HoopsState, p: HoopsPlayer): boolean => zoneOf(p.body.pos, attackDir(st.offence)) === 'rim';

/** The shot contest's situation for `p` shooting from `at`. */
export function shotSituationFor(st: HoopsState, p: HoopsPlayer, at: Vec, style: ShotStyle, late: boolean, oop = false): ShotSituation {
  const zone = zoneOf(at, attackDir(p.side));
  const near = contesterOf(st, p, at);
  const s = p.sheet.stats;
  const c = cover(st);
  const a = attack(st);
  const caught = style === 'catch';
  const over = (stat: number): number => stat - HOOPS.stat.baseline;
  // What the two plans leave him (§6.2). The zone packs the key, the more so with strong men in it; it has nobody back on a break.
  const packed = (zone === 'rim' || zone === 'short') && !st.fast;
  const early = !packed && st.passes < HOOPS.decide.passesWanted;
  let plan = caught ? c.zone * a.gaps : 0;
  if (packed) plan -= c.inside + (near && near.d <= HOOPS.shot.near ? c.size * over(near.p.sheet.stats.strength) : 0);
  if (packed && zone === 'rim' && caught) plan += c.cutter;
  if (!packed && caught) plan += c.shift * Math.max(0, st.passes - HOOPS.coverFrom.passes);
  if (early) plan += c.quick;
  if (early || st.fast) plan += a.run * over(s.speed);
  // A set play got him there: the floor was cleared for it.
  if (packed && !oop && playOn(st)?.on) plan += HOOPS.play.look;
  plan += HOOPS.home.shot * (st.teams[p.side].homeEdge ?? 0);
  return {
    zone,
    skill: zone === 'rim' ? finishRating(s) : s.shooting,
    heightCm: p.sheet.heightCm,
    defender: near ? contesting(st, near.p, near.d) : null,
    style,
    ...(oop ? { oop } : {}),
    plan,
    ...(near ? { bite: bite(st, p) } : {}),
    late,
    tired: tiredness(p.man.legs),
  };
}

/** `h` goes up (`oop`: he already is, with a lob in his hands). Whether it is a late one is read off the clocks at the release, unless the possession cap forced it. */
export function startShot(st: HoopsState, h: HoopsPlayer, style: ShotStyle, oop = false): void {
  st.phase = { kind: 'shot', start: st.tick, shooter: h.id, releaseAt: st.tick + ticks(HOOPS.shot.gather), style, forced: capReached(st), ...(oop ? { oop: true } : {}) };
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
    // (A man with a lob in his hands is on his way to the rim.)
    if (ph.oop) send(shooter, toward(hoop, shooter.body.pos, HOOPS.drive.layupAt), HOOPS.move.drive, 'drive');
    else send(shooter, shooter.body.pos, HOOPS.move.jog, 'handle');
    b.dribbling = false;
    if (st.tick < ph.releaseAt) return;
    const s = HOOPS.shot;
    // Knocked off his line in the air, it is a shot like any other.
    const oop = ph.oop === true && atRim(st, shooter);
    const late = ph.forced || timeLeft(st) < ticks(s.lateUnder);
    const sit = shotSituationFor(st, shooter, shooter.body.pos, ph.style, late, oop);
    const res = shotContest(st.rng.next(), sit);
    const by = contesterOf(st, shooter, shooter.body.pos)?.p;
    const from = ballPlace(b, st.tick, (id) => st.players[id]!.body).at;
    const len = dist(from, hoop);
    const points = zonePoints(sit.zone);
    // Assisted if it goes in: a pass, then a shot within two seconds with no drive (§5.3).
    const assist = st.caught && !st.drove && st.tick - st.caught.at <= ticks(HOOPS.pass.assistWithin) ? st.caught.from : null;
    st.clock.shotRunning = false;
    st.ball = { kind: 'shot', from, to: { ...hoop }, t0: st.tick, ticks: ticks(s.flightBase + s.flightPerM * len), shooter: shooter.id, made: res.made, zone: sit.zone, points, assist, fast: st.fast, at: { ...shooter.body.pos }, ...(oop ? { oop: true } : {}), ...(res.fouled ? { fouled: true } : {}) };
    const contest = contestOf(sit.defender);
    emit(st, 'shot', shooter.side, `${tag(shooter)} ${oop ? 'finishes the lob' : `shoots ${ZONE_WORDS[sit.zone]}`}, ${CONTEST_WORDS[contest]}${late ? ', late' : ''}`, {
      player: shooter.id,
      zone: sit.zone,
      at: { ...shooter.body.pos },
      points,
      contest,
      chance: res.chance,
      late,
      fast: st.fast,
      ...(oop ? { oop: true } : {}),
      ...(res.fouled ? { fouled: true } : {}),
    });
    if (res.fouled) {
      // The whistle goes with the ball on its way: the clocks stop, and the shot still counts if it drops.
      st.clock.running = false;
      callFoul(st, by!, shooter, 'shooting', res.made ? 1 : points);
    }
    reboundJobs(st, shooter, shooter.body.pos);
    if (res.blocked) startBlocked(st, by!, shooter, from);
    return;
  }
  if (b.kind !== 'shot') return;
  reboundJobs(st, shooter, b.from);
  if (st.tick < b.t0 + b.ticks) return;
  if (b.made) {
    st.score[shooter.side] += b.points;
    st.periods[shooter.side][st.clock.quarter - 1]! += b.points;
    const from = b.assist === null ? '' : `, ${tag(st.players[b.assist]!)} with the assist`;
    emit(st, 'make', shooter.side, `${tag(shooter)} scores ${b.points}${b.fouled ? ' and the foul' : ''}${from}. ${scoreLine(st)}`, {
      player: shooter.id,
      zone: b.zone,
      ...(b.at ? { at: { ...b.at } } : {}),
      points: b.points,
      fast: b.fast,
      ...(b.oop ? { oop: true } : {}),
      ...(b.assist === null ? {} : { assist: b.assist }),
      ...(b.fouled ? { fouled: true } : {}),
    });
    if (b.fouled) return startFreeThrows(st, shooter, 1);
    if (quarterOver(st)) endQuarter(st);
    else afterBasket(st, otherSide(st.offence));
    return;
  }
  emit(st, 'miss', shooter.side, `${tag(shooter)} misses`, { player: shooter.id, zone: b.zone, ...(b.at ? { at: { ...b.at } } : {}), points: b.points, fast: b.fast, ...(b.oop ? { oop: true } : {}), ...(b.fouled ? { fouled: true } : {}) });
  if (b.fouled) return startFreeThrows(st, shooter, b.points);
  if (quarterOver(st)) endQuarter(st);
  else startRebound(st, b.from);
}
