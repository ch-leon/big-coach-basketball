// src/match/hoops/phases/halfCourt.ts — the half-court possession (spec §4's action
// loop, M1's part of it): the ball handler looks, then passes, drives or shoots. A
// drive is the drive contest (§5.2); a blow-by may pull a help defender off his man,
// and the driver then finishes or kicks it out to the man left open.
import { dist } from '../../core/vec';
import { attackDir, distToHoop, hoopOf, zonePoints } from '../court';
import { driveContest, m1Drive, passChance, shotChance } from '../contests';
import { HOOPS } from '../knobs';
import { guardSpot, send, setShape, toward } from '../positions';
import { driveRating, passingRating, perimeterDefence } from '../sheets';
import { defenceOf, emit, holder, inSlot, markOf, offenceOf, tag, ticks, type DriveState, type HoopsPlayer, type HoopsState } from '../state';
import { launchPass, passSituation, stepPass } from './pass';
import { shotSituationFor, shotStyle, startShot } from './shot';

/** Start (or restart) the half-court set: the first look comes after `firstLook` seconds. */
export function enterHalfCourt(st: HoopsState, firstLook: number): void {
  st.phase = { kind: 'half-court', start: st.tick, nextLook: st.tick + ticks(firstLook), drive: null };
}

export function stepHalfCourt(st: HoopsState, ballAt: { x: number; y: number }): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court') return;
  if (st.ball.kind === 'pass') {
    setShape(st, ballAt, new Set([st.ball.receiver]));
    const caught = stepPass(st);
    if (caught) {
      st.passes++;
      st.phase = { ...ph, nextLook: st.tick + ticks(HOOPS.decide.firstLook) };
    }
    return;
  }
  const h = holder(st);
  if (!h) return;
  if (ph.drive) {
    stepDrive(st, h, ph.drive, ballAt);
    return;
  }
  setShape(st, ballAt, new Set([h.id]));
  send(h, h.body.pos, HOOPS.move.jog, 'handle');
  if (st.ball.kind === 'held') st.ball.dribbling = false;
  if (st.tick >= ph.nextLook) decide(st, h);
}

/** The handler's choice: weights from what each option is worth now, then one roll. */
function decide(st: HoopsState, h: HoopsPlayer): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court') return;
  const d = HOOPS.decide;
  const forced = st.tick - ph.start >= ticks(d.forceShot);
  const style = shotStyle(st);
  if (forced) return startShot(st, h, style, true);
  const own = shotSituationFor(st, h, h.body.pos, style, false);
  const ev = shotChance(own) * zonePoints(own.zone);
  const wShoot = d.shoot * ev ** d.evPower * (st.passes < d.passesWanted ? d.early : 1);
  const mates = offenceOf(st)
    .filter((p) => p.id !== h.id)
    .map((p) => {
      const sit = shotSituationFor(st, p, p.body.pos, 'catch', false);
      return { p, w: (shotChance(sit) * zonePoints(sit.zone)) ** d.evPower * passChance(passSituation(st, h, p)) };
    });
  const wPass = d.pass * Math.max(...mates.map((m) => m.w));
  const dir = attackDir(st.offence);
  const wDrive = distToHoop(h.body.pos, dir) > d.driveFrom ? d.drive * (driveRating(h.sheet.stats) / HOOPS.stat.baseline) : 0;
  const total = wShoot + wPass + wDrive;
  if (total <= 0) {
    // Nothing is worth doing: hold it and look again (the forced shot ends this).
    st.phase = { ...ph, nextLook: st.tick + ticks(d.firstLook) };
    return;
  }
  const roll = st.rng.next() * total;
  if (roll < wShoot) return startShot(st, h, style, false);
  if (roll < wShoot + wPass) {
    const total = mates.reduce((a, m) => a + m.w, 0);
    let pick = st.rng.next() * total;
    const to = mates.find((m) => (pick -= m.w) < 0)?.p ?? mates[mates.length - 1]!.p;
    launchPass(st, h, to, true);
    return;
  }
  startDrive(st, h);
}

function startDrive(st: HoopsState, h: HoopsPlayer): void {
  const ph = st.phase;
  if (ph.kind !== 'half-court') return;
  const dr = HOOPS.drive;
  const hoop = hoopOf(st.offence);
  const outcome = m1Drive(driveContest(st.rng.next(), { drive: driveRating(h.sheet.stats), defence: perimeterDefence(markOf(st, h).sheet.stats) }));
  const target = outcome === 'blow-by' ? toward(hoop, h.body.pos, dr.layupAt) : toward(h.body.pos, hoop, Math.min(dr.containedStep, dist(h.body.pos, hoop) - dr.layupAt));
  st.drove = true;
  st.phase = { ...ph, drive: { start: st.tick, outcome, revealAt: st.tick + ticks(dr.reveal), target, helper: null } };
}

const DRIVE_WORDS = { 'blow-by': 'blows by his man', contained: 'is cut off', 'pull-up': 'pulls up' } as const;

function stepDrive(st: HoopsState, h: HoopsPlayer, drive: DriveState, ballAt: { x: number; y: number }): void {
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
    if (drive.outcome === 'pull-up') {
      st.phase = { ...ph, drive: null };
      return startShot(st, h, 'dribble', false);
    }
    if (drive.outcome === 'blow-by') {
      // Does the nearest other defender leave his man to stop the ball? A Hoops IQ roll.
      const others = defenceOf(st).filter((p) => p.id !== onBall.id);
      const near = others.reduce((a, b) => (dist(a.body.pos, hoop) < dist(b.body.pos, hoop) ? a : b));
      const pHelp = (dr.helpBase + dr.helpPerIq * (near.sheet.stats.iq - HOOPS.stat.baseline)) / 100;
      if (st.rng.next() < pHelp) st.phase = { ...ph, drive: { ...drive, helper: near.id } };
    }
    return;
  }
  if (!revealed) return;
  if (drive.outcome === 'contained') {
    if (dist(h.body.pos, drive.target) < dr.arrive || st.tick - drive.revealAt >= ticks(dr.stall)) {
      st.phase = { ...ph, drive: null, nextLook: st.tick + ticks(dr.stall) };
    }
    return;
  }
  // A blow-by: at the rim (or out of time), finish, or kick it out to the man the helper left.
  if (dist(h.body.pos, hoop) > dr.finishAt && st.tick - drive.start < ticks(dr.finishBy)) return;
  st.phase = { ...ph, drive: null };
  if (helper) {
    const pKick = (dr.kickBase + dr.kickPerPassing * (passingRating(h.sheet.stats) - HOOPS.stat.baseline)) / 100;
    if (st.rng.next() < pKick) {
      launchPass(st, h, inSlot(st, st.offence, helper.slot), true);
      return;
    }
  }
  startShot(st, h, 'set', false);
}
