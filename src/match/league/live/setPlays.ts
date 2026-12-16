// src/match/league/live/setPlays.ts — set plays in the live sim (#326, plan §3.2–3.3).
// The rules are pure (../plays.ts) and the catalogue is data (src/data/plays.ts);
// this layer is the sim's side: what a coach may call and when, the launch at a
// play-the-ball, a tap or a retained feed with its one roll, and the end of a set. The scripted
// pass and the kick are live/play.ts's (scriptedTurn), the decoy lines
// live/positioning.ts's, the bonus at contact live/contact.ts's.
//
// The coach's plays come from the sheet; a star's own play uses the same roll
// and script without having to be bought or selected by the coach.
import { SET_TACKLES } from '../../../config';
import { FIELD_WIDTH, MID_Y } from '../../core/field';
import type { Side } from '../../core/snapshot';
import { dist } from '../../core/vec';
import { PLAYS_BY_ID, type Play, type PlayFrom, type PlayId, type RoleRef } from '../../../data/plays';
import { traitLevel } from '../../../data/traits';
import { PLAYS, POSTS_CHARGE, POSTS_CHARGE_PLAY, livePlay, pickAutoPlay, playBonus, playFit, playOdds, playOutcome, playTitle, playWhen, roleSlot, type Edge, type LivePlayId, type PlayFacts, type PlayFit } from '../plays';
import { FIVE_EIGHTH, FULLBACK, HOOKER, KICKER, PROP, ROLES } from '../roles';
import { inPack, scrumWing } from '../scrum';
import { other, type Phase, type Player, type ScriptedPlay } from './types';
import { LivePairingRecords } from './pairingRecords';
import { SPECIALS, SPECIAL_SLOTS, lateInHalf, pickAutoSpecial, sheetSpecials, specialRefusal, type SheetSpecial, type SpecialChance } from '../specials';
import { SPECIALS_BY_ID, type SpecialId } from '../../../data/specials';
import type { CallHow, SpecialsHold } from '../calls';
import { TICK_S } from '../../core/engine';

/** A special as the tray shows it (specials.md, On screen): whose, his shirt, and why it can't go now (null when it can). */
export interface SpecialTile {
  id: SpecialId;
  slot: number;
  key: string;
  name: string;
  level: number;
  why: string | null;
  /** His coach called it and it is waiting for the play-the-ball. */
  pending: boolean;
}

type Scrum = Extract<Phase, { kind: 'scrum' }>;

export abstract class LiveSetPlays extends LivePairingRecords {
  /** `specials.on` 0: the half each side's prop last ran Posts charge (today's rule, untouched). */
  private readonly signatureHalf: Record<Side, number> = { home: 0, away: 0 };
  /** Specials (specials.md, rule 2): each man's uses this half, by `key|id`. A substitute brings his own. */
  private readonly specialUse: Record<Side, Map<string, { half: number; n: number }>> = { home: new Map(), away: new Map() };
  /** The special a side's coach called, waiting for the play-the-ball (like a set play). */
  private readonly pendingSpecial: Record<Side, { id: SpecialId; slot: number; key: string } | null> = { home: null, away: null };
  /** Sides whose specials wait for their coach (a `specials-held` marker) until a `specials-auto` (rule 7). */
  private readonly specialsHeld: Record<Side, boolean> = { home: false, away: false };
  /** Who on each sheet holds a special (rules 1 and 3), from the kick-off sheets: the nine, then the bench. */
  private readonly sheetSpecial: Record<Side, readonly SheetSpecial[]> = { home: this.sheetSpecialsOf('home'), away: this.sheetSpecialsOf('away') };

  private sheetSpecialsOf(side: Side): SheetSpecial[] {
    const nine = this.players.filter((p) => p.side === side).sort((a, b) => a.slot - b.slot);
    return sheetSpecials([...nine, ...this.bench[side]].map((p) => ({ key: p.key, traits: p.traits })));
  }

  /** A side's plays as the sim runs them (its sheet's, none when `plays.on` is 0). */
  playsOf(side: Side): readonly PlayId[] {
    return this.sheetPlays[side];
  }

  /** The play `side`'s coach has called and the sim is waiting to run (at the next play-the-ball or tap), or null (the tray's "next play", #326). */
  pendingPlayOf(side: Side): PlayId | null {
    return this.pendingPlay[side];
  }

  /** The bound feed's choice. Its tick remains stable while the coach reads it. */
  get scrumOffer(): { side: Side; tick: number; plays: readonly PlayId[] } | null {
    const ph = this.phase;
    if (ph.kind !== 'scrum' || ph.stage !== 'bound' || this.pendingPlay[ph.side]) return null;
    const plays = this.scrumPlays[ph.side].filter(id => this.setPlayRefusal(ph.side, id) === null);
    return plays.length ? { side: ph.side, tick: ph.boundAt, plays } : null;
  }

  /** The shirt doing each job in this scrum, including the half, released forwards and far winger. */
  private scrumSlots(ph: Scrum, play: Play): Map<RoleRef, number> | null {
    const pack = ph.packs[ph.side];
    const edge = ph.spot.y < MID_Y ? 'right' : 'left';
    const available = (slot: number) => {
      const p = this.at(ph.side, slot);
      return this.onField(p) && p.subFor === null && (!this.locked(p) || (ph.stage === 'bound' && inPack(pack, slot)));
    };
    const wing = scrumWing(pack, edge === 'right' ? 2 : 1, available);
    const slots = new Map<RoleRef, number>();
    const used = new Set<number>();
    for (const { who } of play.roles) {
      let slot: number | undefined;
      switch (who) {
        case KICKER: slot = pack.half; break;
        case HOOKER: slot = pack.hooker; break;
        case PROP: slot = pack.prop; break;
        case 8: slot = pack.secondRow; break;
        case 'wing': slot = wing; break;
        default: {
          // A centre who covered in the pack cannot run the outside decoy too.
          const backs = [roleSlot(who, edge), FIVE_EIGHTH, FULLBACK, 3, 1, 2];
          slot = backs.find(s => s !== pack.half && s !== wing && !inPack(pack, s) && !used.has(s) && available(s));
        }
      }
      if (slot === undefined || used.has(slot) || !available(slot)) return null;
      slots.set(who, slot);
      used.add(slot);
    }
    return slots;
  }

  /**
   * `side`'s men against `play`'s IQ needs (the tray's caption, #326): the nine on
   * the field now, by slot, with their footy IQ after the spread. The edge the play
   * would leave further short. A read: no roll, nothing changed.
   */
  playFitOf(side: Side, play: PlayId): PlayFit {
    const ph = this.phase, move = PLAYS_BY_ID[play];
    if (ph.kind === 'scrum' && ph.side === side && move.from.includes('scrum')) {
      const slots = this.scrumSlots(ph, move);
      if (slots) return this.fitFor(side, move, ph.spot.y < MID_Y ? 'right' : 'left', slots);
    }
    return this.fitFor(side, move);
  }

  private fitFor(side: Side, play: Play<LivePlayId>, edge?: Edge, slots?: ReadonlyMap<RoleRef, number>): PlayFit {
    const nine = ROLES.map((_, slot) => {
      const p = this.at(side, slot);
      return { name: p.name, footyIQ: p.stats.footyIQ };
    });
    return playFit(play, nine, edge, slots);
  }

  /** Where the ball is, for a play from `from`: `ahead` 1 while the ball is still being carried (the play lands at the next play-the-ball). */
  protected playFacts(side: Side, from: PlayFrom, ahead: 0 | 1): PlayFacts {
    if (from === 'scrum' && this.phase.kind === 'scrum') {
      const mark = this.phase.spot;
      return { from, tackle: 1, toLine: this.toLineFor(side, mark), touchM: Math.min(mark.y, FIELD_WIDTH - mark.y), last: false, kickAway: false };
    }
    const b = this.ballPos();
    const done = Math.min(SET_TACKLES - 1, this.tackles + ahead);
    return { from, tackle: done + 1, toLine: this.toLineFor(side, b), touchM: Math.min(b.y, FIELD_WIDTH - b.y), last: from === 'ptb' && done === SET_TACKLES - 1, kickAway: this.pendingKick !== null };
  }

  /** A new half: the half's count of his own calls starts again. */
  private refreshAutoHalf(side: Side): void {
    const used = this.autoUsed[side];
    if (used.half === this.half) return;
    used.half = this.half;
    used.launched = 0;
  }

  /** Why `side` can't call `play` now (plan §3.2), or null when it can. */
  protected setPlayRefusal(side: Side, play: PlayId | undefined): string | null {
    const ph = this.phase;
    const scrum = ph.kind === 'scrum' && ph.stage === 'bound' ? ph : null;
    if (this.finished || (!scrum && ph.kind !== 'play' && ph.kind !== 'tackle' && ph.kind !== 'ruck' && ph.kind !== 'set-piece')) return 'at the breaks';
    if (this.attacking !== side) return 'not your ball';
    if (!play || !(scrum ? this.scrumPlays[side] : this.sheetPlays[side]).includes(play)) return 'not in your three';
    if (this.playUsed[side]) return 'one play a set';
    if (scrum) return playWhen(PLAYS_BY_ID[play], this.playFacts(side, 'scrum', 0))
      ?? (this.scrumSlots(scrum, PLAYS_BY_ID[play]) ? null : 'no available runner');
    const from = ph.kind === 'set-piece' && ph.how === 'tap' ? 'tap' : 'ptb';
    return playWhen(PLAYS_BY_ID[play], this.playFacts(side, from, ph.kind === 'play' || ph.kind === 'tackle' ? 1 : 0));
  }

  /** The coach calls a play: it waits for the next play-the-ball or tap, and it is the set's play (neither of the set's calls). */
  protected callSetPlay(side: Side, play: PlayId): void {
    this.pendingPlay[side] = play;
    this.playUsed[side] = true;
    const h = this.phase.kind === 'scrum' ? this.at(side, this.phase.packs[side].half) : this.holder();
    this.emit('coach-call', `${this.names[side]} coach calls ${playTitle(PLAYS_BY_ID[play])}`, h && h.side === side ? h : this.kicker(side));
    this.events[this.events.length - 1]!.detail = `set-play:${play}`;
  }

  /**
   * The AI coach's play (Hard, plan §3.2): at a play-the-ball, the first of his
   * three the half's own rule would pick (zone, tackle, side, cooldown, the
   * cap a half). Rules only. True when he called one.
   */
  protected aiCallPlay(side: Side): boolean {
    const list = this.sheetPlays[side];
    if (list.length === 0 || this.attacking !== side || this.playUsed[side] || this.phase.kind !== 'ruck') return false;
    this.refreshAutoHalf(side);
    const id = pickAutoPlay(list, this.playFacts(side, 'ptb', 0), this.autoUsed[side], this.sets[side]);
    if (!id || this.setPlayRefusal(side, id) !== null) return false;
    this.call(side, 'set-play', id);
    return true;
  }

  /** A new set: a coach's play that never found its moment lapses (made, not paid), and each side has its play again. */
  protected expirePlays(newSet: boolean): void {
    if (!newSet) return;
    for (const side of ['home', 'away'] as const) {
      const p = this.pendingPlay[side];
      if (p) {
        this.pendingPlay[side] = null;
        this.announcePaid(this.judge.playLapsed(side, p));
      }
      // A special the coach called that never found its play-the-ball lapses unspent: he has it back.
      const sp = this.pendingSpecial[side];
      if (sp) {
        this.pendingSpecial[side] = null;
        this.announcePaid(this.judge.special(side, sp.id, false, 'lapsed'));
      }
      this.playUsed[side] = false;
    }
  }

  /** Read the same play and available runners as launch does, without a roll or a change of state. */
  protected playAtLaunch(from: PlayFrom, launcher: Player, ahead: 0 | 1 = 0) {
    const side = this.attacking;
    const scrum = from === 'scrum' && this.phase.kind === 'scrum' ? this.phase : null;
    if (from === 'scrum' && (!scrum || scrum.stage !== 'fed' || scrum.winner !== side
      || scrum.side !== side || launcher !== this.at(side, scrum.packs[side].half))) return null;
    const list = scrum ? this.scrumPlays[side].filter(id => this.scrumSlots(scrum, PLAYS_BY_ID[id])) : this.sheetPlays[side];
    if (list.length === 0) return null;
    const facts = this.playFacts(side, from, ahead);
    const pending = this.pendingPlay[side];
    let id: PlayId | null = null;
    if (pending) id = list.includes(pending) && playWhen(PLAYS_BY_ID[pending], facts) === null ? pending : null;
    else if (!this.playUsed[side]) {
      const used = this.autoUsed[side];
      const usage = used.half === this.half ? used : { ...used, launched: 0 };
      const set = this.sets[side];
      // With a set platform, look for a shift before calling a solo scrum move.
      if (scrum) id = pickAutoPlay(list.filter(id => PLAYS_BY_ID[id].script.length > 1), facts, usage, set);
      id ??= pickAutoPlay(list, facts, usage, set);
    }
    if (!id) return null;
    const play = PLAYS_BY_ID[id];
    const b = scrum?.spot ?? this.ballPos();
    // Which edge: the short (near) side, the open side, or the overlap.
    const near: 1 | -1 = b.y < MID_Y ? -1 : 1;
    let ySign: 1 | -1 = play.when.side === 'short' || play.when.side === 'near' ? near : (-near as 1 | -1);
    if (play.when.side === 'overlap') {
      const o = this.overlapSide(launcher);
      if (o !== 0) ySign = o;
    }
    const edge: Edge = ySign < 0 ? 'left' : 'right';
    const slots = scrum ? this.scrumSlots(scrum, play)! : undefined;
    const runner = (who: RoleRef) => this.at(side, slots?.get(who) ?? roleSlot(who, edge));
    const men = play.script.map(s => runner(s.to));
    // A man of the play off the field (the bin) or still down: not this time.
    if (men.some((p) => !this.onField(p) || (p !== launcher && this.locked(p)))) return null;
    const decoys = play.decoys.map(d => ({ idx: this.indexOf(runner(d.to)), latM: d.latM }));
    return { id, play, pending, b, edge, ySign, men, slots, decoys };
  }

  /**
   * The launch (plan §3.3): at the dummy-half (`from` 'ptb', `launcher` the
   * dummy-half with the ball), a tap or a retained scrum (`launcher` the half). The
   * coach's waiting call if it can be run from here, else, if the side has not
   * had its play this set, the half's own pick. The play's men are found for
   * the edge it runs to, the odds set by their IQ, the side's style and the
   * defence, and the one roll made; what it decided is played out at the
   * caller's pass (scriptedTurn). The launcher's pass to the caller goes
   * unread. False, with no roll, when no play goes.
   */
  protected launchPlay(from: PlayFrom, launcher: Player): boolean {
    const side = this.attacking;
    if ((from === 'scrum' ? this.scrumPlays[side] : this.sheetPlays[side]).length === 0) return false;
    this.refreshAutoHalf(side);
    const next = this.playAtLaunch(from, launcher);
    if (!next) return false;
    const { id, play, pending, b, edge, ySign, men, slots, decoys } = next;
    const fit = this.fitFor(side, play, edge, slots);
    const odds = playOdds(play, fit.shortfall, this.tactics[side].attack, this.defencePreset(other(side)));
    const outcome = playOutcome(this.rng.next(), odds);
    const caller = men[0]!;
    const by = pending ? 'coach' : 'half';
    this.recordCutOutLaunch(id, caller, men[men.length - 1]!, edge);
    this.pendingPlay[side] = null;
    this.playUsed[side] = true;
    const used = this.autoUsed[side];
    used.launched++;
    used.lastSet[id] = this.sets[side];
    this.playsRun.launched[side]++;
    this.emit('set-play', by === 'half' ? `${caller.name} calls ${playTitle(play)}` : `${this.names[side]} run ${playTitle(play)}`, caller);
    this.events[this.events.length - 1]!.detail = id;
    if (by === 'coach') this.judge.make(side, 'set-play', side, this.dirOf(side), b.x, id);
    this.scripted = {
      side,
      id,
      by,
      edge,
      ySign,
      men: men.map((p) => this.indexOf(p)),
      step: 1,
      decoys,
      outcome,
      bonus: playBonus(play, this.tactics[side].attack, this.planFit[side].attack),
      bonusFor: -1,
      bonusUsed: false,
      fromScrum: from === 'scrum',
      until: this.tick + PLAYS.scriptTicks,
    };
    if (caller !== launcher) this.pass(launcher, caller, 0, 0);
    else {
      caller.catchTick = this.tick;
      caller.decided = false;
    }
    return true;
  }

  /** A live prop has to be in support and behind his dummy-half for the short ball. */
  protected postsChargeRunner(launcher: Player): Player | null {
    const side = launcher.side;
    if (SPECIALS.on > 0) return this.specialAtRelease(launcher)?.prop ?? null;
    if (PLAYS.on <= 0 || POSTS_CHARGE.on <= 0 || this.signatureHalf[side] === this.half || this.playUsed[side]
      || this.pendingPlay[side] || this.pendingControl[side] || this.callState[side].attack) return null;
    return this.propInSupport(launcher);
  }

  /** The prop, when he can take the short ball from `launcher` here (today's `postsCharge` limits and his support line). */
  private propInSupport(launcher: Player): Player | null {
    const side = launcher.side;
    const prop = this.at(side, PROP);
    if (prop === launcher || traitLevel(prop.traits, 'wreckingBall') < POSTS_CHARGE.minTraitLevel
      || !this.onField(prop) || prop.subFor !== null || prop.hurt || this.locked(prop) || this.tick < prop.busyUntil) return null;
    if (Math.abs(this.mark.y - MID_Y) > POSTS_CHARGE.maxFromPostsM || Math.abs(prop.body.pos.y - MID_Y) > POSTS_CHARGE.maxFromPostsM
      || playWhen(POSTS_CHARGE_PLAY, this.playFacts(side, 'ptb', 0)) !== null
      || (prop.body.pos.x - launcher.body.pos.x) * this.dir > 0 || dist(prop.body.pos, launcher.body.pos) > PLAYS.reachM) return null;
    return prop;
  }

  // ── Specials (docs/specs/specials.md) ────────────────────────────────────
  /** A marker in the call list (rule 7): from now `side`'s specials wait for its coach, or the rule calls them. */
  protected holdSpecials(side: Side, hold: SpecialsHold): void {
    this.specialsHeld[side] = hold === 'specials-held';
  }

  private useKey(key: string, id: SpecialId): string {
    return `${key}|${id}`;
  }

  /** The half he used up his special in, when he has none left this half (rule 2); null when he has one. */
  private spentIn(side: Side, key: string, id: SpecialId): number | null {
    const u = this.specialUse[side].get(this.useKey(key, id));
    return u && u.half === this.half && u.n >= SPECIALS.perHalf ? u.half : null;
  }

  private spend(p: Player, id: SpecialId): void {
    const k = this.useKey(p.key, id);
    const u = this.specialUse[p.side].get(k);
    this.specialUse[p.side].set(k, u && u.half === this.half ? { half: u.half, n: u.n + 1 } : { half: this.half, n: 1 });
  }

  /** The men on the field holding `side`'s sheet specials now, in sheet order: in a shirt the special runs from, with the trait still at its level. */
  private specialMen(side: Side): { id: SpecialId; p: Player; level: number }[] {
    const out: { id: SpecialId; p: Player; level: number }[] = [];
    for (const s of this.sheetSpecial[side]) {
      for (const slot of SPECIAL_SLOTS[s.id]) {
        const p = this.at(side, slot);
        if (p.key === s.key && traitLevel(p.traits, SPECIALS_BY_ID[s.id].trait) >= SPECIALS_BY_ID[s.id].minLevel) out.push({ id: s.id, p, level: s.level });
      }
    }
    return out;
  }

  /** Why `side`'s coach can't call `p`'s special now (specials.md, the tray's reason), or null when he can. */
  private refusalFor(side: Side, id: SpecialId, p: Player): string | null {
    const ph = this.phase;
    const live = !this.finished && (ph.kind === 'play' || ph.kind === 'tackle' || ph.kind === 'ruck');
    const ahead = ph.kind === 'play' || ph.kind === 'tackle' ? 1 : 0;
    const at = ph.kind === 'ruck' ? this.mark : this.ballPos();
    return specialRefusal(id, {
      live,
      attacking: this.attacking === side,
      fielded: this.onField(p) && p.subFor === null,
      fit: !p.hurt,
      spentIn: this.spentIn(side, p.key, id),
      called: this.pendingSpecial[side] !== null,
      playTaken: this.playUsed[side] || this.pendingPlay[side] !== null,
      play: this.playFacts(side, 'ptb', ahead),
      fromPostsM: Math.abs(at.y - MID_Y),
    });
  }

  /** `side`'s specials as the tray shows them: each man holding one on the field now, and why it can't go (null: it can). */
  specialsOf(side: Side): SpecialTile[] {
    if (SPECIALS.on <= 0) return [];
    const pending = this.pendingSpecial[side];
    return this.specialMen(side).map(({ id, p, level }) => ({
      id, slot: p.slot, key: p.key, name: p.name, level,
      why: pending && pending.key === p.key && pending.id === id ? 'called' : this.refusalFor(side, id, p),
      pending: !!pending && pending.key === p.key && pending.id === id,
    }));
  }

  /** Why `side` can't call `id` for the man in `slot` now, or null. With no slot, the first man holding it. */
  specialRefusalFor(side: Side, id: SpecialId | undefined, slot?: number): string | null {
    if (SPECIALS.on <= 0) return 'not on';
    const men = this.specialMen(side).filter((m) => (id === undefined || m.id === id) && (slot === undefined || m.p.slot === slot));
    if (men.length === 0) return 'nobody has it';
    let why: string | null = 'nobody has it';
    for (const m of men) {
      why = this.refusalFor(side, m.id, m.p);
      if (why === null) return null;
    }
    return why;
  }

  /** The special `side`'s coach called and the sim is waiting to run, or null (the tray's lit tile). */
  pendingSpecialOf(side: Side): { id: SpecialId; slot: number } | null {
    const p = this.pendingSpecial[side];
    return p ? { id: p.id, slot: p.slot } : null;
  }

  /**
   * The coach calls a special (rule 4): it waits for the next play-the-ball and takes the
   * set's play, not the set's call. Returns why not, or null when it is made.
   */
  protected callSpecial(side: Side, id: SpecialId | undefined, slot: number | undefined): string | null {
    const why = this.specialRefusalFor(side, id, slot);
    if (why) return why;
    const m = this.specialMen(side).find((x) => (id === undefined || x.id === id) && (slot === undefined || x.p.slot === slot) && this.refusalFor(side, x.id, x.p) === null)!;
    this.cancelRuckDecision();
    this.pendingSpecial[side] = { id: m.id, slot: m.p.slot, key: m.p.key };
    this.playUsed[side] = true;
    this.emit('coach-call', `${this.names[side]} coach calls ${SPECIALS_BY_ID[m.id].name}`, m.p);
    this.events[this.events.length - 1]!.detail = `special:${m.id}`;
    return null;
  }

  /**
   * Who runs a special at this play-the-ball, and who called it: the coach's waiting call
   * if his man can take the ball here, else the rule (pickAutoSpecial: a side not held
   * whenever it may, a held side in the last quarter of the half). Posts charge is the
   * only special yet. A read: no roll, nothing changed.
   */
  private specialAtRelease(launcher: Player): { prop: Player; id: SpecialId; byCoach: boolean } | null {
    const side = launcher.side;
    if (PLAYS.on <= 0 || POSTS_CHARGE.on <= 0) return null;
    const pending = this.pendingSpecial[side];
    if (pending) {
      const prop = this.propInSupport(launcher);
      return prop && prop.key === pending.key ? { prop, id: pending.id, byCoach: true } : null;
    }
    // The rule keeps today's limits: no play, no coach's attack call, no control pending this set.
    if (this.playUsed[side] || this.pendingPlay[side] || this.pendingControl[side] || this.callState[side].attack) return null;
    const chances: SpecialChance[] = this.specialMen(side).map(({ id, p }) => ({
      id, slot: p.slot, key: p.key,
      refusal: this.spentIn(side, p.key, id) !== null ? 'used' : this.propInSupport(launcher) === p ? null : 'not here',
    }));
    const late = lateInHalf(this.half, this.length.halves, this.clockTicks * TICK_S, this.length.halfMinutes * 60);
    const pick = pickAutoSpecial(chances, { held: this.specialsHeld[side], late });
    return pick ? { prop: this.at(side, pick.slot), id: pick.id, byCoach: false } : null;
  }

  protected launchSignature(launcher: Player): boolean {
    if (SPECIALS.on > 0) {
      const at = this.specialAtRelease(launcher);
      if (!at) return false;
      this.pendingSpecial[at.prop.side] = null;
      this.spend(at.prop, at.id);
      this.beginScript(launcher, POSTS_CHARGE_PLAY, 'star', at.prop.body.pos.y < MID_Y ? 1 : -1, [at.prop], { id: at.id, byCoach: at.byCoach });
      return true;
    }
    const prop = this.postsChargeRunner(launcher);
    if (!prop) return false;
    this.signatureHalf[prop.side] = this.half;
    this.beginScript(launcher, POSTS_CHARGE_PLAY, 'star', prop.body.pos.y < MID_Y ? 1 : -1, [prop]);
    return true;
  }

  /** A coach's special has played out (specials.md, The verdict): the COACH tag says how. Once a run. */
  private settleSpecial(s: ScriptedPlay, paid: boolean, how: CallHow): void {
    if (!s.special?.byCoach || s.special.settled) return;
    s.special.settled = true;
    this.announcePaid(this.judge.special(s.side, s.special.id, paid, how));
  }

  private beginScript(launcher: Player, play: Play<LivePlayId>, by: ScriptedPlay['by'], ySign: 1 | -1, men: Player[], special?: { id: SpecialId; byCoach: boolean }): void {
    const side = this.attacking;
    const edge: Edge = ySign < 0 ? 'left' : 'right';
    const fit = this.fitFor(side, play, edge);
    const odds = playOdds(play, fit.shortfall, this.tactics[side].attack, this.defencePreset(other(side)));
    const outcome = playOutcome(this.rng.next(), odds);
    const caller = men[0]!;
    this.playUsed[side] = true;
    this.playsRun.launched[side]++;
    if (by === 'star') this.emit('signature-play', `${caller.name} calls for the ball: ${play.name}!`, caller);
    else this.emit('set-play', by === 'half' ? `${caller.name} calls ${playTitle(play)}` : `${this.names[side]} run ${playTitle(play)}`, caller);
    // A special says who called it (the card, specials.md): `posts-charge:coach`, or the player himself.
    this.events[this.events.length - 1]!.detail = special?.byCoach ? `${play.id}:coach` : play.id;
    if (by === 'coach' && play.id !== POSTS_CHARGE_PLAY.id) this.judge.make(side, 'set-play', side, this.dirOf(side), this.ballPos().x, play.id);
    this.scripted = {
      side,
      id: play.id,
      by,
      edge,
      ySign,
      men: men.map((p) => this.indexOf(p)),
      step: 1,
      decoys: play.decoys.map((d) => ({ idx: this.indexOf(this.at(side, roleSlot(d.to, edge))), latM: d.latM })),
      outcome,
      bonus: playBonus(play, this.tactics[side].attack, this.planFit[side].attack),
      bonusFor: -1,
      bonusUsed: false,
      until: this.tick + PLAYS.scriptTicks,
      ...(special ? { special: { id: special.id, byCoach: special.byCoach, settled: false } } : {}),
    };
    if (caller !== launcher) this.pass(launcher, caller, 0, by === 'star' ? undefined : 0);
    else {
      caller.catchTick = this.tick;
      caller.decided = false;
    }
  }

  /** Who the caller's pass is for: the next man in the script, else (a carry play) the first decoy. */
  protected playTarget(s: ScriptedPlay): Player | null {
    const idx = s.step < s.men.length ? s.men[s.step] : s.decoys[0]?.idx;
    return idx !== undefined ? this.players[idx]! : null;
  }

  /** The play breaks down on `h`, its caller (plan §3.3): said, counted, and he tucks it and takes the tackle — the wasted tackle. */
  protected breakDown(h: Player): void {
    const s = this.scripted!;
    const toward = this.playTarget(s);
    this.recordCutOutStop(h, 'breakdown');
    this.scripted = null;
    const title = playTitle(livePlay(s.id));
    this.settleSpecial(s, false, 'breakdown');
    if (s.by === 'star') this.emit('signature-breakdown', `${h.name} tucks it up as ${title} breaks down`, h);
    else this.emit('play-breaks-down', `${h.name} can't find ${toward ? toward.name : 'his man'} — ${title} breaks down`, h);
    this.events[this.events.length - 1]!.detail = s.id;
    this.playsRun.brokeDown[s.side]++;
    this.tucked = this.indexOf(h);
  }

  /** The step bonus the play's last man carries (a short-side raid, the Rambo), until his first contact; 0 otherwise. */
  protected playStepBonus(h: Player): number {
    const s = this.scripted;
    return s && !s.bonusUsed && s.bonusFor === this.indexOf(h) ? s.bonus.stepAgainst ?? 0 : 0;
  }

  protected chargingPosts(h: Player): boolean {
    return this.scripted?.id === POSTS_CHARGE_PLAY.id && this.scripted.outcome === 'ok'
      && this.scripted.men[0] === this.indexOf(h);
  }

  /** The commentary credits the signature only for a real bust, fend or try (and a coach's special is paid off by it). */
  protected rememberSignature(h: Player, how: 'bust' | 'fend' | 'try' = 'bust'): void {
    const s = this.scripted;
    if (!s || !this.chargingPosts(h) || s.signatureCredited) return;
    s.signatureCredited = true;
    this.settleSpecial(s, true, how);
    this.emit('signature-success', `${h.name}'s ${POSTS_CHARGE_PLAY.name} comes off!`, h);
    this.events[this.events.length - 1]!.detail = s.id;
  }

  /** A play is over at the next tackle, stoppage, turnover or kick, or when it has run its time; a tucked caller's tackle is made. */
  protected tidyPlays(): void {
    const s = this.scripted;
    if (s) {
      const wrestle = s.by === 'star' && s.outcome === 'ok' && this.phase.kind === 'tackle'
        && this.phase.wrestle !== null && this.phase.carrier === s.men[0];
      const signaturePassEnded = s.by === 'star' && (this.ball.kind === 'flight' && this.ball.receiver !== s.men[0]
        || this.ball.kind === 'held' && this.ball.by !== s.men[0]);
      if ((!wrestle && this.phase.kind !== 'play') || this.attacking !== s.side || this.ball.kind === 'loose'
        || (this.ball.kind === 'flight' && this.ball.via === 'kick') || signaturePassEnded || this.tick > s.until) {
        this.settleSpecial(s, false, this.attacking !== s.side || this.ball.kind === 'loose' ? 'lost' : 'held');
        this.scripted = null;
      }
    }
    if (this.tucked >= 0 && this.phase.kind !== 'play') this.tucked = -1;
  }
}
