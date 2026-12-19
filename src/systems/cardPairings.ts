import type { GameState, Player, Position } from '../core/state';
import { PLAYS_BY_ID, type PlayId } from '../data/plays';
import { hasWingFinish, traitLevel } from '../data/traits';
import { CALLS, unlockLevel } from '../match/league/calls';
import { playFit, playWhenLine, roleSlot, type Edge } from '../match/league/plays';
import { FULLBACK, KICKER, PROP } from '../match/league/roles';
import { spreadSheets } from '../match/league/spread';
import { nextSeasonFixture } from './leagueSeasonView';
import { isSelectable, LINEUP_SLOTS, placeAt, resolveLineup, type Resolved } from './lineup';
import { ownsPlay } from './playbook';
import { awayPlayerIds } from './playerAssignments';
import { applySheetBoosters, coachsOfficeLevel, playerMatchSheet } from './playerMatchSheet';
import { playerRivalContext, rivalSheet } from './rivalRound';

const CUT_OUT = 'cut-out-winger';
const edges: readonly Edge[] = ['left', 'right'];
const playmaker = (p: Player) => traitLevel(p.traits, 'playmaker') > 0;
const finisher = (p: Player) => hasWingFinish(p.traits);
const offloader = (p: Player) => traitLevel(p.traits, 'offloadKing') > 0;
const mobile = (p: Player) => traitLevel(p.traits, 'jets') > 0;

function selectionStatus(p: Player, selection: Resolved): string {
  const slot = selection.starters.findIndex(m => m?.id === p.id);
  if (slot !== -1) return `selected at ${LINEUP_SLOTS[slot]}`;
  return selection.bench.some(m => m.id === p.id) ? 'on the bench' : 'in reserves';
}

/** If the signer starts elsewhere, preview him at the intended position and say so. */
function projectedSelection(state: GameState, candidate: Player | undefined, away: ReadonlySet<string>) {
  let selected = resolveLineup(state.lineup, state.squad, away);
  let note = '';
  if (candidate && isSelectable(candidate, away)) {
    const slots = LINEUP_SLOTS.flatMap((pos, i) => pos === candidate.position ? [i] : []);
    if (slots.length && !slots.some(i => selected.starters[i]?.id === candidate.id)) {
      const slot = slots.find(i => !selected.starters[i]) ?? slots[0]!;
      note = `Projected with ${candidate.name} at ${candidate.position} (currently ${selectionStatus(candidate, selected)}).`;
      const lineup = placeAt(selected.lineup, { kind: 'starter', slot }, candidate.id, away);
      selected = resolveLineup(lineup, state.squad, away);
    }
  }
  return { selected, note };
}

/** Read the same level, role needs and effective stats used on match day. */
function cutOutRead(state: GameState, selected: Resolved, away: ReadonlySet<string>) {
  const fixture = nextSeasonFixture(state);
  const sheet = playerMatchSheet(state, selected, away, fixture);
  const rivalId = fixture?.homeId === state.clubId ? fixture.awayId : fixture?.homeId;
  const rival = state.league.clubs.find(c => c.id === rivalId);
  const opposition = rival && rivalSheet(rival, playerRivalContext(state, sheet.roster ?? []));
  applySheetBoosters(sheet, state, fixture, selected);
  const effective = opposition ? spreadSheets(sheet, opposition)[0] : sheet;
  const equipped = sheet.plays?.find(id => id.split(':')[0] === CUT_OUT);
  const ownedLevel = Math.max(1, ...state.cardWeek!.active.flatMap(c => c.kind === 'setPlay' && c.playId === CUT_OUT ? [c.level] : []));
  const id: PlayId = equipped ?? (ownedLevel === 3 ? 'cut-out-winger:III' : ownedLevel === 2 ? 'cut-out-winger:II' : CUT_OUT);
  const byId = new Map(effective.roster?.map(p => [p.id, p]));
  const nine = selected.starters.map(p => ({ name: p?.name ?? 'Empty slot', footyIQ: byId.get(p?.id)?.stats?.footyIQ ?? 0 }));
  return { nine, play: PLAYS_BY_ID[id], equipped, opponent: rival?.name };
}

/** The card and Lineup use the same roles. The probed signing state already includes its release and signature trait. */
export function cardPairingLines(state: GameState, candidate?: Player): string[] {
  if (!state.cardWeek) return [];
  if (candidate && !['halfback', 'winger', 'prop', 'fullback'].includes(candidate.position)) return [];
  const away = awayPlayerIds(state);
  const { selected, note } = projectedSelection(state, candidate, away);
  const starter = (slot: number, accepts: (p: Player) => boolean) => {
    const p = selected.starters[slot];
    return p && accepts(p) ? p : undefined;
  };
  const available = (pos: Position, accepts: (p: Player) => boolean) =>
    state.squad.find(p => p.position === pos && accepts(p) && isSelectable(p, away));
  const involves = (a: Player, b: Player) => !candidate || a.id === candidate.id || b.id === candidate.id;
  const lines: string[] = [];
  const half = starter(KICKER, playmaker);
  const wings = edges.flatMap(edge => {
    const p = starter(roleSlot('wing', edge), finisher);
    return p ? [{ edge, p }] : [];
  });
  const pairedEdges = wings.filter(w => half && involves(half, w.p));
  if (half && pairedEdges.length) {
    const owns = ownsPlay(state, CUT_OUT);
    const read = owns ? cutOutRead(state, selected, away) : undefined;
    for (const { edge, p } of pairedEdges) {
      const traits = [traitLevel(p.traits, 'finisher') && 'Finisher', traitLevel(p.traits, 'jets') && 'Jets'].filter(Boolean).join(' and ');
      let line = `${edge === 'left' ? 'Left' : 'Right'} open edge · ${half.name} (Playmaker) to ${p.name} (${traits}).`;
      if (read) {
        const fit = playFit(read.play, read.nine, edge);
        const shortages = fit.roles.filter(r => r.short > 0).map(r => {
          const points = r.short < 0.1 ? '<0.1' : Number(r.short.toFixed(1));
          return `${r.name} ${points} Footy IQ short`;
        });
        line += shortages.length ? ` ${shortages.join(', ')}.` : ' All three meet the Footy IQ targets.';
      }
      lines.push(line);
    }
    if (read) {
      const level = read.play.id.split(':')[1] ?? 'I';
      const iq = read.opponent ? `Projected IQ vs ${read.opponent}.` : 'Projected IQ before opponent adjustment.';
      lines.push(`Cut-out ${level} · ${read.equipped ? 'equipped' : 'owned, equip in Lineup'}. ${iq}`);
      if (read.equipped) lines.push(playWhenLine(read.play, true));
      if (state.settings.coachCalls === false && read.equipped) lines.push('Coach calls are switched off.');
    } else lines.push('Learn Cut-out to the winger to use this pairing.');
  } else {
    const h = half ?? available('halfback', playmaker);
    const w = wings.find(w => candidate?.id === w.p.id)?.p ?? wings[0]?.p ?? available('winger', finisher);
    if (h && w && h.id !== w.id && involves(h, w)) {
      lines.push(`Potential Cut-out · ${h.name} (${selectionStatus(h, selected)}) to ${w.name} (${selectionStatus(w, selected)}). Select them at halfback and wing.`);
    }
  }

  const prop = starter(PROP, offloader);
  const fb = starter(FULLBACK, mobile);
  const p = prop ?? available('prop', offloader);
  const f = fb ?? available('fullback', mobile);
  if (p && f && p.id !== f.id && involves(p, f)) {
    lines.push(`Offload · ${p.name} (${selectionStatus(p, selected)}) to ${f.name} (${selectionStatus(f, selected)}).`);
    if (!prop || !fb) lines.push('Select the Offload King at prop and the Jets runner at fullback.');
    const level = unlockLevel('offload');
    if (coachsOfficeLevel(state) < level) lines.push(`Offload is locked. Coach’s Office level ${level} lets the Jets fullback support the Offload King on a call.`);
    else if (state.settings.coachCalls === false) lines.push('Coach calls are switched off.');
    else lines.push(`Call Offload on tackles 1–${CALLS.offload.beforeTackle}. The Jets fullback supports the Offload King during the next ${CALLS.offload.plays} carries.`);
  }
  return note && lines.length ? [note, ...lines] : lines;
}

/** Advice for a trait still to be assigned. A named combination is a selection
 * suggestion. It grants neither a coach call nor a set play. */
export function traitPairingLine(state: GameState, trait: 'jets' | 'offloadKing', ownerId?: string): string {
  const away = awayPlayerIds(state);
  const players = state.squad.filter(player => isSelectable(player, away));
  const at = (position: Position, test: (p: Player) => boolean) => players.find(p => p.position === position && test(p));
  const target = (p: Player) => (!ownerId || p.id === ownerId) && traitLevel(p.traits, trait) < 3;
  const prop = at('prop', trait === 'offloadKing' ? target : offloader);
  const back = at('fullback', trait === 'jets' ? target : mobile);
  if (prop && back) {
    const level = unlockLevel('offload');
    const call = coachsOfficeLevel(state) < level ? `Offload needs Coach’s Office level ${level}.`
      : state.settings.coachCalls === false ? 'Turn on coach calls for Offload.' : 'Call Offload for support.';
    return `Start ${prop.name} at prop and ${back.name} at fullback. ${call}`;
  }
  if (trait === 'offloadKing') return 'Pair a prop with a Jets fullback on the Offload call.';
  const half = at('halfback', playmaker);
  const wing = at('winger', target);
  if (wing && half) {
    return `Try ${half.name} at halfback and ${wing.name} on the wing for Cut-out. ${ownsPlay(state, CUT_OUT) ? 'Bring it in Lineup.' : 'Learn it in the Playbook.'}`;
  }
  return 'A Jets fullback can support an Offload King prop. A Jets winger can finish a Playmaker’s Cut-out.';
}
