// src/match/hoops/sim.ts — the basketball match as a MatchSim for the shared engine:
// one tick steps the current phase (phases/), moves every body, and the snapshot is a
// plain-data copy. Deterministic: every roll comes from the one Rng made from the seed.
import type { MatchSim } from '../core/engine';
import { makeRng } from '../../utils/rng';
import { attackDir, type Side } from './court';
import { HOOPS } from './knobs';
import { ballPlace } from './ball';
import { moveBodies } from './positions';
import { makePlayers, type HoopsState } from './state';
import type { HoopsTeamSheet } from './sheets';
import type { HoopsSnapshot, PhaseKind } from './snapshot';
import { openingInbound, stepInbound } from './phases/inbound';
import { stepBringUp } from './phases/bringUp';
import { stepHalfCourt } from './phases/halfCourt';
import { stepShot } from './phases/shot';
import { stepRebound } from './phases/rebound';
import { possessionWords } from './phases/possession';
import { emit } from './state';

export interface HoopsSimOptions {
  /** Possessions before the lab match stops; the `match.possessions` knob when absent. */
  possessions?: number;
}

const PHASE_KIND: Readonly<Record<HoopsState['phase']['kind'], PhaseKind>> = {
  inbound: 'inbound',
  'bring-up': 'bring-up',
  'half-court': 'half-court',
  shot: 'shot',
  rebound: 'rebound',
  over: 'over',
};

export class HoopsSim implements MatchSim<HoopsSnapshot> {
  readonly state: HoopsState;

  constructor(home: HoopsTeamSheet, away: HoopsTeamSheet, seed: number, opts: HoopsSimOptions = {}) {
    const teams: Record<Side, HoopsTeamSheet> = { home, away };
    this.state = {
      tick: 0,
      rng: makeRng(seed),
      teams,
      players: makePlayers(teams),
      ball: { kind: 'held', by: 0, dribbling: false },
      offence: 'home',
      score: { home: 0, away: 0 },
      possession: 1,
      possessions: Math.max(1, Math.round(opts.possessions ?? HOOPS.match.possessions)),
      phase: { kind: 'over', start: 0 },
      events: [],
      finished: false,
      passes: 0,
      caughtAt: 0,
      drove: false,
    };
    openingInbound(this.state, 'home');
  }

  get tick(): number {
    return this.state.tick;
  }
  get finished(): boolean {
    return this.state.finished;
  }

  private ballAt(): { x: number; y: number } {
    const st = this.state;
    return ballPlace(st.ball, st.tick, (id) => st.players[id]!.body).at;
  }

  step(): void {
    const st = this.state;
    if (st.finished) return;
    st.events = [];
    st.tick++;
    if (st.tick === 1) emit(st, 'possession', st.offence, possessionWords(st, st.offence));
    const at = this.ballAt();
    switch (st.phase.kind) {
      case 'inbound':
        stepInbound(st, at);
        break;
      case 'bring-up':
        stepBringUp(st, at);
        break;
      case 'half-court':
        stepHalfCourt(st, at);
        break;
      case 'shot':
        stepShot(st, at);
        break;
      case 'rebound':
        stepRebound(st);
        break;
      case 'over':
        break;
    }
    moveBodies(st);
  }

  snapshot(): HoopsSnapshot {
    const st = this.state;
    const place = ballPlace(st.ball, st.tick, (id) => st.players[id]!.body);
    return {
      tick: st.tick,
      events: st.events.map((e) => ({ ...e })),
      players: st.players.map((p) => ({
        id: p.id,
        side: p.side,
        slot: p.slot,
        pos: p.sheet.pos,
        num: p.sheet.num,
        name: p.sheet.name,
        at: { ...p.body.pos },
        heading: { ...p.body.heading },
        job: p.job,
      })),
      ball: structuredClone(st.ball),
      ballAt: place.at,
      ballLift: place.lift,
      score: { ...st.score },
      offence: st.offence,
      dir: attackDir(st.offence),
      possession: st.possession,
      possessions: st.possessions,
      phase: PHASE_KIND[st.phase.kind],
      finished: st.finished,
      teams: { home: st.teams.home.name, away: st.teams.away.name },
    };
  }
}

/** The factory the Runner rebuilds from (seek, reseed, a Flag code). */
export function hoopsFactory(home: HoopsTeamSheet, away: HoopsTeamSheet, opts: HoopsSimOptions = {}): (seed: number) => HoopsSim {
  return (seed) => new HoopsSim(home, away, seed, opts);
}
