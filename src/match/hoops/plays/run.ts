// src/match/hoops/plays/run.ts — running a set play (spec §7). One is called as the ball comes up,
// the side lines up in it, and each step ends with something the match already has: a pass, a screen,
// a drive, a post-up, a lob or a shot. The defence answers each with a roll. A play makes its
// chance (`on`) or breaks down, and then the possession goes on as any other does.
// A side with no plays on its sheet never gets past the first line of callPlay, and rolls nothing.
import { dist, type Vec } from '../../core/vec';
import { called } from '../calls';
import { mustShoot } from '../clock';
import { hoopOf, zonePoints, type Side } from '../court';
import { scoreChance } from '../contests';
import { holds, hurries, runsItOut } from '../endgame';
import { defenceNow } from '../fatigue';
import { HOOPS } from '../knobs';
import { send, setShape, toward } from '../positions';
import { driveRating, finishRating, overall, passingRating, postRating, type HoopsTeamSheet } from '../sheets';
import { cover } from '../tactics';
import { catchFlat, emit, holder, inSlot, markOf, offenceOf, playedStats, sideOf, ticks, type HoopsPlayer, type HoopsState, type PlayRun } from '../state';
import type { PlayBeat } from '../snapshot';
import { launchPass, lobIsOn } from '../phases/pass';
import { edgeOf, startPost } from '../phases/post';
import { reached, startDrive } from '../phases/halfCourt';
import { callScreen, stepScreen } from '../phases/screen';
import { shotSituationFor, shotStyle, startShot } from '../phases/shot';
import { MOST_PLAYS, PLAYS, ROLES, type Play, type PlayId, type Role } from './book';
import { playOn, playVec, spotFor } from './where';

const PG = 0;

// ── Calling one ──────────────────────────────────────────────────────────────

/** A coach's call: `side` runs `id` on its next trip that comes to a set (§8's timeout, and the live calls). */
export function askForPlay(st: HoopsState, id: PlayId, side = st.offence): void {
  st.asked[side] = id;
}

type Starter = Pick<HoopsPlayer, 'sheet' | 'slot'>;

/** What `p` is picked for the play on. */
function worthOf(p: Starter, by: Play['star']['by']): number {
  const s = p.sheet.stats;
  // A tall man is easier to throw it up to, and to roll to the rim.
  const tall = (p.sheet.heightCm - HOOPS.height.reference) * (HOOPS.height.pointsPer5cm / 5);
  switch (by) {
    case 'drive':
      return driveRating(s);
    case 'shooting':
      return s.shooting;
    case 'post':
      return postRating(s) + tall;
    case 'finish':
    case 'roll':
      return finishRating(s) + tall;
  }
}

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * How well a play suits a five: what its man has of what it asks for, over how good the five are, in
 * points as played. About nought for an ordinary side; a side built for something else is under it.
 */
export function suitOf(five: readonly Starter[], play: Play): number {
  const p = HOOPS.play;
  const { from, by } = play.suits ?? play.star;
  const best = Math.max(...five.filter((m) => from.includes(m.slot)).map((m) => worthOf(m, by)));
  return Math.max(-p.suitMax, Math.min(p.suitMax, best - mean(five.map((m) => overall(m.sheet))) - p.suitFrom));
}

/** The play in `side`'s book that suits the five it has out there best. */
export function bestPlay(st: HoopsState, side: Side): PlayId | undefined {
  const book = st.teams[side].plays ?? [];
  const suit = new Map(book.map((id) => [id, suitOf(sideOf(st, side), PLAYS[id])]));
  return book.length ? book.reduce((a, b) => (suit.get(b)! > suit.get(a)! ? b : a)) : undefined;
}

/** How a play suits the five a sheet starts, for a coach picking his plays. */
export const suitsStarters = (sheet: HoopsTeamSheet, id: PlayId): number =>
  suitOf(sheet.players.map((p, slot) => ({ slot, sheet: { ...p, stats: playedStats(p.stats) } })), PLAYS[id]);

/** The five into their parts: the best man for it, the ball, the biggest left to screen, the better passer on the wing. */
export function castFor(five: readonly HoopsPlayer[], play: Play): Record<Role, number> {
  const best = (of: readonly HoopsPlayer[], f: (p: HoopsPlayer) => number): HoopsPlayer => of.reduce((a, b) => (f(b) > f(a) ? b : a));
  const left = [...five];
  const take = (p: HoopsPlayer): number => left.splice(left.indexOf(p), 1)[0]!.id;
  const star = take(best(left.filter((p) => play.star.from.includes(p.slot)), (p) => worthOf(p, play.star.by)));
  const ball = take(left.find((p) => p.slot === PG) ?? best(left, (p) => passingRating(p.sheet.stats)));
  const big = take(best(left, (p) => p.slot));
  const wing = take(best(left, (p) => passingRating(p.sheet.stats)));
  return { star, ball, big, wing, spare: left[0]!.id };
}

/** As the ball comes up: does this side run something this trip, and what? */
export function callPlay(st: HoopsState, dead: boolean): void {
  // Stolen, and the other side is off with it on the same tick.
  if (st.play?.started) breaksDown(st, st.play, 'lost');
  st.play = null;
  const side = st.offence;
  const book = st.teams[side].plays ?? [];
  const asked = st.asked[side];
  if (!asked && !book.length) return;
  // A side with one play in its book calls it a third as often as one with three calls something.
  const often = ((dead ? HOOPS.play.dead : HOOPS.play.call) * Math.min(book.length, MOST_PLAYS)) / MOST_PLAYS;
  if (hurries(st) || (!asked && st.rng.next() * 100 >= often)) return;
  const id = asked ?? st.rng.pick([...book]);
  const five = offenceOf(st);
  st.play = { id, possession: st.possession, cast: castFor(five, PLAYS[id]), suit: suitOf(five, PLAYS[id]), turn: st.rng.next() < 0.5 ? 1 : -1, started: false, step: 0, since: st.tick, tried: 0, free: false, on: false };
}

/** The set begins. True when a play does too; not with the clock too far gone, a lead or a last shot to sit on, or the coach calling for a shot of his own. */
export function startPlay(st: HoopsState): boolean {
  const run = playOn(st);
  if (!run) return false;
  const h = holder(st);
  if (h?.id !== inSlot(st, st.offence, PG).id || Math.min(st.clock.shot, st.clock.game) < ticks(HOOPS.play.needs) || hurries(st) || holds(st) || runsItOut(st) || (['inside', 'three', 'clear'] as const).some((c) => called(st, st.offence, c))) {
    st.play = null;
    return false;
  }
  run.started = true;
  run.since = st.tick;
  if (st.asked[st.offence] === run.id) st.asked[st.offence] = null;
  const shown = st.shownPlays[st.offence];
  shown[run.id] = (shown[run.id] ?? 0) + 1;
  tell(st, run, 'start');
  return true;
}

const BEATS: Readonly<Record<PlayBeat, string>> = { start: 'they set it up', on: 'it is on', covered: 'the defence has it covered', late: 'the clock beats it', lost: 'it comes to nothing' };

function tell(st: HoopsState, run: PlayRun, beat: PlayBeat): void {
  const side = st.players[run.cast.star]!.side;
  emit(st, 'play', side, `${PLAYS[run.id].name}: ${BEATS[beat]}`, { player: run.cast.star, play: run.id, detail: beat });
}

/** It has made its chance. */
function comesOff(st: HoopsState, run: PlayRun): void {
  if (run.on) return;
  run.on = true;
  tell(st, run, 'on');
}

function breaksDown(st: HoopsState, run: PlayRun, how: Exclude<PlayBeat, 'start' | 'on'>): void {
  if (!run.on) tell(st, run, how);
  st.play = null;
  if (st.phase.kind === 'half-court') st.phase = { ...st.phase, nextLook: st.tick + ticks(HOOPS.play.reset) };
}

/** How many times they have seen this one already, as far as it counts. */
const seen = (st: HoopsState, run: PlayRun): number => Math.min(HOOPS.play.knownMax, (st.shownPlays[st.offence][run.id] ?? 1) - 1);

// ── The answers ──────────────────────────────────────────────────────────────

/** Is the runner's man left behind on a screen off the ball? `edge`: Speed and Hoops IQ over his Perimeter defence. */
export function offScreenContest(roll: number, sit: { edge: number; plan: number; seen: number; suit: number; again?: boolean }): boolean {
  const p = HOOPS.play;
  return roll * 100 < p.screened + p.perPoint * sit.edge + p.cover * sit.plan + p.suit * sit.suit - p.known * sit.seen - (sit.again ? p.again : 0);
}

/** Does the post man get his defender on his back? `edge` as the post-up's own (§5.5). */
export function sealContest(roll: number, sit: { edge: number; seen: number; suit: number }): boolean {
  const p = HOOPS.play;
  return roll * 100 < p.sealed + p.perEdge * sit.edge + p.suit * sit.suit - p.known * sit.seen;
}

// ── Running it ───────────────────────────────────────────────────────────────

/** Where `to`, on his way to `spot`, meets a pass thrown now. */
function leads(from: HoopsPlayer, to: HoopsPlayer, spot: Vec): Vec {
  const left = dist(to.body.pos, spot);
  if (left < 1e-6) return { ...spot };
  return toward(to.body.pos, spot, Math.min(left, to.body.maxSpeed * HOOPS.play.pace * (dist(from.body.pos, spot) / HOOPS.pass.speed)));
}

const next = (st: HoopsState, run: PlayRun): void => {
  run.step++;
  run.since = st.tick;
};

/** Points a shot by `p` from `at` is worth now. */
function look(st: HoopsState, p: HoopsPlayer, at: Vec): number {
  const sit = shotSituationFor(st, p, at, 'catch', false);
  return scoreChance(sit) * zonePoints(sit.zone);
}

/**
 * One tick of the play, with the ball in `h`'s hands and no drive or post-up on. False when the play is
 * over and the handler is on his own again.
 */
export function stepPlay(st: HoopsState, h: HoopsPlayer, ballAt: Vec): boolean {
  const run = playOn(st);
  const ph = st.phase;
  if (!run?.started || ph.kind !== 'half-court') return false;
  const p = HOOPS.play;
  const { steps } = PLAYS[run.id];
  const step = steps[run.step];
  // Its last pass has been caught, or its drive has come and gone.
  if (!step) {
    if (run.on) st.play = null;
    else breaksDown(st, run, 'covered');
    return false;
  }
  const late = mustShoot(st) || Math.min(st.clock.shot, st.clock.game) < ticks(p.quit);
  if (late) {
    breaksDown(st, run, 'late');
    return false;
  }
  const who = (r: Role): HoopsPlayer => st.players[run.cast[r]]!;
  const at = (r: Role): Vec => playVec(st, run, spotFor(run, r).spot);
  const mine = ROLES.find((r) => run.cast[r] === h.id)!;
  setShape(st, ballAt, new Set([h.id]));
  // The man with it dribbles to his own place.
  const there = dist(h.body.pos, at(mine)) < 0.4;
  send(h, there ? h.body.pos : at(mine), HOOPS.move.dribble, 'handle');
  if (st.ball.kind === 'held') st.ball.dribbling = !there;

  const { act } = step;
  const out = st.tick - run.since >= ticks(p.stepBy);
  // His man has a go at the ball while he waits, as he does when there is no play.
  if (run.tried < run.step) {
    run.tried = run.step;
    if (reached(st, h)) return true;
  }
  switch (act.kind) {
    case 'set': {
      const ready = ROLES.every((r) => dist(who(r).body.pos, at(r)) < p.arrive);
      if (ready || st.tick - run.since >= ticks(p.setBy)) next(st, run);
      return true;
    }
    case 'pass': {
      const to = who(act.to);
      next(st, run);
      if (to !== h) launchPass(st, h, to);
      return true;
    }
    case 'ball-screen':
      return screenForBall(st, run, h, who(act.by), act.then, out);
    case 'read':
      // His man goes round the back of it.
      stepScreen(st, h);
      if (ph.screen && ph.screen.until - st.tick > ticks(HOOPS.shot.gather)) return true;
      next(st, run);
      if (look(st, h, h.body.pos) < p.takes) startDrive(st, h);
      else {
        comesOff(st, run);
        startShot(st, h, shotStyle(st));
      }
      return true;
    case 'off-screen': {
      const runner = who(act.runner);
      const by = who(act.by);
      if (dist(runner.body.pos, by.body.pos) > p.offAt && dist(runner.body.pos, at(act.runner)) > p.arrive && !out) return true;
      const d = markOf(st, runner);
      const { speed, iq } = runner.sheet.stats;
      if (st.tick >= d.flatUntil && offScreenContest(st.rng.next(), { edge: (speed + iq) / 2 - defenceNow(d), plan: cover(st).caught, seen: seen(st, run), suit: run.suit, again: steps.slice(0, run.step).some((x) => x.act.kind === 'off-screen') })) {
        catchFlat(st, d, p.lag);
        run.free = true;
      }
      next(st, run);
      return true;
    }
    case 'seal': {
      const man = who(act.who);
      if (st.tick - run.since < ticks(HOOPS.screen.look)) return true;
      if (!sealContest(st.rng.next(), { edge: edgeOf(st, man), seen: seen(st, run), suit: run.suit })) {
        breaksDown(st, run, 'covered');
        return false;
      }
      run.free = true;
      next(st, run);
      return true;
    }
    case 'hit': {
      const to = who(act.to);
      const spot = at(act.to);
      // Not before he is nearly there: the pass gets to the spot as he does.
      const early = dist(to.body.pos, spot) > to.body.maxSpeed * p.pace * (dist(h.body.pos, spot) / HOOPS.pass.speed) + 0.3;
      if (early && !out) return true;
      const meet = leads(h, to, spot);
      if (!run.free) {
        breaksDown(st, run, 'covered');
        return false;
      }
      comesOff(st, run);
      next(st, run);
      launchPass(st, h, to, 'pass', meet);
      return true;
    }
    case 'lob': {
      const to = who(act.to);
      const up = toward(hoopOf(st.offence), to.body.pos, HOOPS.cut.toM);
      if (run.free && lobIsOn(st, h, to, up)) {
        comesOff(st, run);
        next(st, run);
        launchPass(st, h, to, 'pass', up, true);
        return true;
      }
      // Still coming, or somebody is waiting for him there.
      if (dist(to.body.pos, at(act.to)) > HOOPS.zones.rim && !out) return true;
      breaksDown(st, run, 'covered');
      return false;
    }
    case 'drive':
      next(st, run);
      startDrive(st, h, p.alone + p.suitDrive * run.suit - p.knownDrive * seen(st, run));
      return true;
    case 'post':
      next(st, run);
      startPost(st, h, p.sealEdge);
      return true;
    case 'shoot':
      next(st, run);
      startShot(st, h, shotStyle(st));
      return true;
  }
}

/** The screen up top, and what the handler makes of the defence's answer to it (§5.4). */
function screenForBall(st: HoopsState, run: PlayRun, h: HoopsPlayer, by: HoopsPlayer, then: 'roll' | 'pop', out: boolean): boolean {
  const p = HOOPS.play;
  if (st.phase.kind !== 'half-court') return true;
  if (!st.phase.screen) callScreen(st, h, by);
  const edge = HOOPS.screen.overDrive + p.drawn + p.suitDrive * run.suit - p.knownDrive * seen(st, run);
  const drives = (step: number): true => {
    run.step = PLAYS[run.id].steps.length;
    startDrive(st, h, step);
    return true;
  };
  const choice = stepScreen(st, h);
  if (choice === null) {
    if (!out) return true;
    breaksDown(st, run, 'covered');
    return false;
  }
  // Where he goes from here is the play's to say.
  st.phase = { ...st.phase, cut: null };
  if (then === 'pop') {
    // He steps out instead of rolling, and his own man has to choose.
    if (choice === 'over' && st.rng.next() < 0.5) return drives(edge);
    const big = markOf(st, by);
    if (choice === 'hedge' || st.rng.next() * 100 < p.popped + p.suit * run.suit - p.known * seen(st, run)) {
      catchFlat(st, big, p.lag);
      run.free = true;
    }
    next(st, run);
    return true;
  }
  switch (choice) {
    case 'over':
      return drives(edge);
    case 'under':
      next(st, run);
      return true;
    case 'switch':
      return drives(0);
    case 'hedge': {
      // Two on the ball: the roller is on his own.
      const up = toward(hoopOf(st.offence), by.body.pos, HOOPS.cut.toM);
      comesOff(st, run);
      run.step = PLAYS[run.id].steps.length;
      launchPass(st, h, by, 'pass', lobIsOn(st, h, by, up) ? up : leads(h, by, up), lobIsOn(st, h, by, up));
      return true;
    }
  }
}

/**
 * At the end of every tick: read off what has just happened whether the play has made its chance, and
 * close it when the possession has gone past it.
 */
export function judgePlay(st: HoopsState): void {
  const run = st.play;
  if (!run) return;
  if (!run.started) {
    if (st.phase.kind !== 'bring-up') st.play = null;
    return;
  }
  for (const e of st.events) {
    if (e.kind === 'drive') {
      if (e.detail === 'blow-by' || e.detail === 'pull-up' || e.detail === 'foul') comesOff(st, run);
      else return breaksDown(st, run, e.detail === 'contained' ? 'covered' : 'lost');
    } else if (e.kind === 'post') {
      if (e.detail === 'shoots' || e.detail === 'passes' || e.detail === 'fouled') comesOff(st, run);
      else return breaksDown(st, run, e.detail === 'resets' ? 'covered' : 'lost');
    }
  }
  if (st.possession !== run.possession || (st.phase.kind !== 'half-court' && st.phase.kind !== 'shot')) breaksDown(st, run, 'lost');
  else if (st.phase.kind === 'shot' && st.ball.kind === 'shot') st.play = null;
}

