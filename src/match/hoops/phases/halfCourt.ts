// src/match/hoops/phases/halfCourt.ts — the half-court possession (spec §4's action
// loop): the ball handler looks, then passes, drives or shoots, while a man off the ball
// may cut to the rim. A drive is the drive contest (§5.2); a blow-by may pull a help
// defender off his man, and the driver then finishes or kicks it out to the man left
// open. With the clock nearly gone he shoots.
import { add, dist, scale, type Vec } from '../../core/vec';
import { mustShoot, timeLeft } from '../clock';
import { calledMan } from '../calls';
import { attackDir, distToHoop, hoopOf, otherSide, zonePoints, type Zone } from '../court';
import { driveContest, handleContest, passChance, reachContest, scoreChance, type ShotSituation } from '../contests';
import { defenceNow, tiredness } from '../fatigue';
import { pow } from '../exact';
import { holds, hurries, lateTaste, runsItOut } from '../endgame';
import { HOOPS } from '../knobs';
import { guardSpot, send, setShape, toward } from '../positions';
import { driveRating, passingRating } from '../sheets';
import { attack, cover, doubled } from '../tactics';
import { catchFlat, defenceOf, emit, holder, markOf, nearest, offenceOf, onLast, tag, ticks, type DriveState, type HoopsPlayer, type HoopsState } from '../state';
import { startPost, stepPost, wantsPost } from './post';
import { callScreen, stepScreen, wantsScreen } from './screen';
import { launchPass, passSituation, stepPass, throwsLob } from './pass';
import { atRim, shotSituationFor, shotStyle, startShot } from './shot';
import { floorFoul, stopsClock } from './foul';
import { startPlay, stepPlay } from '../plays/run';
import { playOn } from '../plays/where';
import { charge, stolen, violation } from './turnover';

const PG = 0;

/** Start (or restart) the half-court set: the first look comes after `firstLook` seconds. `fresh`: the ball has just come up, so a set play called for this trip starts. */
export function enterHalfCourt(st: HoopsState, firstLook: number, fresh = false): void {
  st.phase = { kind: 'half-court', start: st.tick, nextLook: st.tick + ticks(firstLook), drive: null, cut: null, screen: null, post: null };
  if (fresh && startPlay(st)) return;
  maybeCut(st);
}

export function stepHalfCourt(st: HoopsState, ballAt: Vec): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court') return;
  if (st.ball.kind === 'pass') {
    setShape(st, ballAt, new Set([st.ball.receiver]));
    stepCut(st);
    const lob = st.ball.lob === true;
    const caught = stepPass(st);
    if (caught) {
      st.passes++;
      if (lob && atRim(st, caught)) return startShot(st, caught, 'catch', true);
      const cut = ph.cut?.id === caught.id ? null : ph.cut;
      st.phase = { ...ph, cut, nextLook: st.tick + ticks(HOOPS.decide.firstLook) };
      if (!playOn(st)) maybeCut(st);
    }
    return;
  }
  const h = holder(st);
  if (!h) return;
  if (stopsClock(st, h)) return;
  if (ph.drive) {
    stepDrive(st, h, ph.drive, ballAt);
    return;
  }
  if (ph.post) return stepPost(st, h);
  if (playOn(st) && stepPlay(st, h, ballAt)) return;
  setShape(st, ballAt, new Set([h.id]));
  stepCut(st);
  doubles(st, h);
  send(h, h.body.pos, HOOPS.move.jog, 'handle');
  if (st.ball.kind === 'held') st.ball.dribbling = false;
  // Over the screen, his man is a step behind: he goes.
  if (stepScreen(st, h) === 'over') return startDrive(st, h, HOOPS.screen.overDrive);
  if (st.phase.kind === 'half-court' && st.tick >= st.phase.nextLook) decide(st, h);
}

/** Told to double him, the nearest other defender goes at him while he has the ball, and leaves his own man open. */
function doubles(st: HoopsState, h: HoopsPlayer): void {
  if (doubled(st, otherSide(st.offence))?.man !== h) return;
  const own = markOf(st, h);
  const second = nearest(defenceOf(st).filter((d) => d !== own), h.body.pos)!.p;
  send(second, toward(h.body.pos, second.body.pos, HOOPS.defence.onBall), HOOPS.move.guard, 'help');
}

// ── The cut ──────────────────────────────────────────────────────────────────

/** Where a cutter is heading: just short of the rim, on his own side of it. */
const cutSpot = (st: HoopsState, p: HoopsPlayer): Vec => toward(hoopOf(st.offence), p.body.pos, HOOPS.cut.toM);

/** At the start of a set and at each catch: does somebody off the ball cut, and is his man watching the ball? */
function maybeCut(st: HoopsState): void {
  const ph = st.phase;
  const h = holder(st);
  if (ph.kind !== 'half-court' || ph.cut || !h) return;
  const c = HOOPS.cut;
  if (st.rng.next() * 100 >= c.chance * attack(st).cut) return;
  const man = st.rng.pick(offenceOf(st).filter((p) => p.id !== h.id));
  const d = markOf(st, man);
  const edge = (man.sheet.stats.speed + man.sheet.stats.iq) / 2 - defenceNow(d);
  if (st.rng.next() * 100 < c.caught + attack(st).caught + cover(st).caught + c.perPoint * edge) catchFlat(st, d, c.lag);
  st.phase = { ...ph, cut: { id: man.id, there: null } };
}

/** Run the cut: in to the rim, a moment there, and back out to his spot. */
function stepCut(st: HoopsState): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court' || !ph.cut) return;
  const c = HOOPS.cut;
  const man = st.players[ph.cut.id]!;
  const spot = cutSpot(st, man);
  send(man, spot, c.pace, 'cut');
  const there = ph.cut.there ?? (distToHoop(man.body.pos, attackDir(st.offence)) < HOOPS.zones.rim ? st.tick : null);
  if (there !== null && st.tick - there >= ticks(c.hold)) st.phase = { ...ph, cut: null };
  else if (there !== ph.cut.there) st.phase = { ...ph, cut: { ...ph.cut, there } };
}

/** Where a pass to `to` meets him: on the run if he is cutting, else where he stands. */
function meetAt(st: HoopsState, from: HoopsPlayer, to: HoopsPlayer): Vec {
  const ph = st.phase;
  if (ph.kind !== 'half-court' || ph.cut?.id !== to.id) return to.body.pos;
  const spot = cutSpot(st, to);
  const left = dist(to.body.pos, spot);
  if (left < 1e-6) return to.body.pos;
  const far = Math.min(left, to.body.maxSpeed * HOOPS.cut.pace * (dist(from.body.pos, to.body.pos) / HOOPS.pass.speed));
  return add(to.body.pos, scale({ x: (spot.x - to.body.pos.x) / left, y: (spot.y - to.body.pos.y) / left }, far));
}

// ── The handler's choice ─────────────────────────────────────────────────────

const taste = (st: HoopsState, z: Zone): number => {
  const d = HOOPS.decide;
  const a = attack(st);
  return z === 'rim' ? d.rim * a.rim : z === 'short' ? d.short * a.short : z === 'mid' ? d.mid * a.mid : d.three * a.three;
};
/** What a shot is worth to the offence: its points, sharpened, times the taste for its zone. */
const worth = (st: HoopsState, sit: ShotSituation): number => pow(scoreChance(sit) * zonePoints(sit.zone), HOOPS.decide.evPower) * taste(st, sit.zone) * lateTaste(st, sit.zone);

/** The handler's choice: weights from what each option is worth now, then one roll. */
function decide(st: HoopsState, h: HoopsPlayer): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court') return;
  const d = HOOPS.decide;
  const style = shotStyle(st);
  if (mustShoot(st) && !runsItOut(st)) return startShot(st, h, style);
  if (reached(st, h)) return;
  if (holds(st)) {
    st.phase = { ...ph, nextLook: st.tick + ticks(HOOPS.endgame.look) };
    return;
  }
  // The floor is cleared for one man: he gets it.
  const alone = calledMan(st, st.offence, 'clear');
  if (alone && alone !== h && st.passes < HOOPS.call.clear.passes) return launchPass(st, h, alone, 'pass', { ...meetAt(st, h, alone) });
  const own = shotSituationFor(st, h, h.body.pos, style, false);
  // Early in the set he passes up a jump shot for a better one, but never a layup.
  const a = attack(st);
  const lead = h.slot === PG && !hurries(st) ? d.lead : 1;
  const wShoot = (own.zone === 'rim' ? 1 : lead) * d.shoot * worth(st, own) * (st.passes < d.passesWanted + a.passes && !ph.screen?.choice && own.zone !== 'rim' && !hurries(st) ? Math.min(1, d.early * a.early) : 1);
  const mates = offenceOf(st)
    .filter((p) => p.id !== h.id)
    .map((p) => {
      const at = { ...meetAt(st, h, p) };
      return { p, at, w: worth(st, shotSituationFor(st, p, at, 'catch', false)) * passChance(passSituation(st, h, p, at)) };
    });
  const wPass = (alone === h ? HOOPS.call.clear.pass : 1) * d.pass * Math.max(...mates.map((m) => m.w));
  const wDrive = timeLeft(st) >= ticks(HOOPS.drive.leaves) && distToHoop(h.body.pos, attackDir(st.offence)) > d.driveFrom ? lead * a.drive * d.drive * (driveRating(h.sheet.stats) / HOOPS.stat.baseline) * lateTaste(st, 'rim') : 0;
  const wWait = ph.cut && ph.cut.there === null && ph.cut.id !== h.id ? HOOPS.cut.wait : 0;
  const wScreen = hurries(st) ? 0 : wantsScreen(st, h);
  const wPost = wantsPost(st, h) * lateTaste(st, 'short');
  const total = wShoot + wPass + wDrive + wScreen + wPost + wWait;
  // Nothing worth doing, or waiting on the cut: hold it and look again (the clocks end this).
  const again = (): void => {
    st.phase = { ...ph, nextLook: st.tick + ticks(d.again) };
  };
  if (total <= 0) return again();
  const roll = st.rng.next() * total;
  if (roll < wShoot) return startShot(st, h, style);
  if (roll < wShoot + wPass) {
    let pick = st.rng.next() * mates.reduce((a, m) => a + m.w, 0);
    const to = mates.find((m) => (pick -= m.w) < 0) ?? mates[mates.length - 1]!;
    if (ph.cut?.id === to.p.id) {
      const up = cutSpot(st, to.p);
      if (throwsLob(st, h, to.p, up)) return launchPass(st, h, to.p, 'pass', up, true);
    }
    return launchPass(st, h, to.p, 'pass', to.at);
  }
  if (roll < wShoot + wPass + wDrive) return startDrive(st, h);
  if (roll < wShoot + wPass + wDrive + wScreen) return callScreen(st, h);
  if (roll < wShoot + wPass + wDrive + wScreen + wPost) return startPost(st, h);
  again();
}

/** His man may reach on the ball (§5.7). True when he has it away, or fouls. */
export function reached(st: HoopsState, h: HoopsPlayer): boolean {
  const s = HOOPS.steal;
  const d = markOf(st, h);
  if (st.tick < d.flatUntil || dist(d.body.pos, h.body.pos) > s.reachM) return false;
  // The smarter defender picks his moments; the tired one reaches instead of moving his feet.
  const tired = tiredness(d.man.legs);
  if (st.rng.next() * 100 >= (s.reachRate - s.reachPerIq * (d.sheet.stats.iq - HOOPS.stat.baseline) + HOOPS.tired.reachRate * tired) * cover(st).reach) return false;
  const got = reachContest(st.rng.next(), { defence: defenceNow(d), handling: h.sheet.stats.handling, tired, careful: onLast(d) });
  if (got === 'miss') return false;
  if (got === 'foul') floorFoul(st, d, h, 'reach');
  else stolen(st, d, h, 'stripped');
  return true;
}

// ── The drive ────────────────────────────────────────────────────────────────

/** `step`: points to his drive for a man left behind on a screen. */
export function startDrive(st: HoopsState, h: HoopsPlayer, step = 0): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court') return;
  const dr = HOOPS.drive;
  const hoop = hoopOf(st.offence);
  const outcome = handleContest(st.rng.next(), h.sheet.stats.handling, attack(st).loose)
    ? ('handling' as const)
    : driveContest(st.rng.next(), { drive: driveRating(h.sheet.stats) + step, handling: h.sheet.stats.handling, defence: defenceNow(markOf(st, h)) + cover(st).drive, careful: onLast(markOf(st, h)) });
  const target = outcome === 'blow-by' ? toward(hoop, h.body.pos, dr.layupAt) : toward(h.body.pos, hoop, Math.min(dr.containedStep, dist(h.body.pos, hoop) - dr.layupAt));
  st.drove = true;
  // The lane is his: a cutter on his way clears out.
  st.phase = { ...ph, cut: null, drive: { start: st.tick, outcome, revealAt: st.tick + ticks(dr.reveal), target, helper: null } };
}

const DRIVE_WORDS = {
  'blow-by': 'blows by his man',
  contained: 'is cut off',
  'pull-up': 'pulls up',
  stripped: 'puts it on the floor',
  foul: 'is fouled',
  charge: 'runs into his man',
  handling: 'puts it on the floor',
} as const;

function stepDrive(st: HoopsState, h: HoopsPlayer, drive: DriveState, ballAt: Vec): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court') return;
  const dr = HOOPS.drive;
  const m = HOOPS.move;
  const hoop = hoopOf(st.offence);
  const onBall = markOf(st, h);
  const helper = drive.helper === null ? null : st.players[drive.helper]!;
  setShape(st, ballAt, new Set([h.id, onBall.id, ...(helper ? [helper.id] : [])]));
  if (st.ball.kind === 'held') st.ball.dribbling = true;
  const revealed = st.tick >= drive.revealAt;
  const beaten = revealed && drive.outcome === 'blow-by';
  send(h, drive.target, beaten ? m.drive : m.dribble, 'drive');
  // Beaten, his man trails behind him; otherwise he stays in front.
  send(onBall, beaten ? toward(h.body.pos, toward(h.body.pos, hoop, -1), HOOPS.defence.onBall) : guardSpot(st, onBall, ballAt), m.guard, 'guard');
  if (helper) send(helper, toward(hoop, h.body.pos, dr.helpAt), m.guard, 'help');

  if (st.tick === drive.revealAt) {
    emit(st, 'drive', h.side, `${tag(h)} drives, ${DRIVE_WORDS[drive.outcome]}`, { player: h.id, detail: drive.outcome });
    switch (drive.outcome) {
      case 'stripped':
        return stolen(st, onBall, h, 'stripped');
      case 'foul':
        return floorFoul(st, onBall, h, 'drive');
      case 'charge':
        return charge(st, h, onBall);
      case 'handling':
        return violation(st, h, 'handling', h.body.pos);
      case 'pull-up':
        return startShot(st, h, 'dribble');
      case 'blow-by': {
        // Does the nearest other defender leave his man to stop the ball? A Hoops IQ roll.
        const others = defenceOf(st).filter((p) => p.id !== onBall.id);
        const near = others.reduce((a, b) => (dist(a.body.pos, hoop) < dist(b.body.pos, hoop) ? a : b));
        const pHelp = (dr.helpBase + cover(st).help + dr.helpPerIq * (near.sheet.stats.iq - HOOPS.stat.baseline) - (playOn(st) ? HOOPS.play.spread : 0)) / 100;
        if (st.rng.next() < pHelp) st.phase = { ...ph, drive: { ...drive, helper: near.id } };
        return;
      }
      case 'contained':
        return;
    }
  }
  if (!revealed) return;
  if (drive.outcome !== 'blow-by') {
    if (mustShoot(st)) return startShot(st, h, 'dribble');
    if (dist(h.body.pos, drive.target) < dr.arrive || st.tick - drive.revealAt >= ticks(dr.stall)) {
      st.phase = { ...ph, drive: null, nextLook: st.tick + ticks(dr.stall) };
    }
    return;
  }
  // A blow-by: at the rim (or out of time), finish, or kick it out to the man the helper left.
  if (dist(h.body.pos, hoop) > dr.finishAt && st.tick - drive.start < ticks(dr.finishBy) && !mustShoot(st)) return;
  st.phase = { ...ph, drive: null };
  if (helper && !mustShoot(st)) {
    const pKick = (dr.kickBase + dr.kickPerPassing * (passingRating(h.sheet.stats) - HOOPS.stat.baseline)) / 100;
    if (st.rng.next() < pKick) return launchPass(st, h, markOf(st, helper));
  }
  startShot(st, h, 'set');
}
