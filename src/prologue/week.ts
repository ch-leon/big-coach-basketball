// Saturday is a projection of five signed-off answers. The only randomness
// before kick-off is local to the radio call and the physio's fitness test.
import { AU_PACK } from '../content/au';
import { pinnedRivalSquad } from '../content/career/openingAllocation';
import type { Player } from '../core/state';
import { cardById } from '../data/events';
import { PLAYS_BY_ID, PLAY_IDS, type BasePlayId } from '../data/plays';
import { unlockedCalls } from '../match/league/calls';
import { playFit, playWhenLine } from '../match/league/plays';
import { teamSheetFromSquad, withWeeklyFatigue, withMatchStatBoost } from '../match/league/sheets';
import { withSquadMorale } from '../data/morale';
import { type TeamTactics } from '../match/league/presets';
import { validPlays } from '../systems/playbook';
import { makeRng } from '../utils/rng';
import type { Decision, Prologue } from './session';

export const REAPERS = AU_PACK.clubs.find(c => c.id === 'rival-reapers')!;
export const RIVALS = AU_PACK.clubs.find(c => c.id === 'rival-stingrays')!;
export const RADIO = cardById('pressSpray')!;
export const OFFICE_LEVEL = 3;
export const PLANS: readonly [TeamTactics, TeamTactics] = [
  { attack: 'expansive', defence: 'slide' },
  { attack: 'grind', defence: 'slide' },
];

export function weekSeed(run: Prologue): number { return parseInt(run.id.slice(0, 8), 16); }

/** Keep all the authored roles tied to identities even if the squad order changes. */
function select(squad: Player[]) {
  return (number: number) => {
    const id = 'v1-premier-' + String(number).padStart(3, '0');
    const player = squad.find(p => p.catalogueId === id);
    if (!player) throw new Error('Missing Grand Final player ' + id);
    return player;
  };
}

function radioReport(response: Decision | undefined, seed: number) {
  let patience = 2, reputation = 85, morale = 50;
  let followUp = '';
  const choice = response === undefined ? undefined : RADIO.choices[response]!;
  for (const effect of choice?.effects ?? []) {
    if (effect.kind === 'reputation') reputation += effect.amount;
    if (effect.kind === 'squadMorale') morale += effect.amount;
    if (effect.kind === 'chance') {
      const hit = makeRng(seed ^ 0x544f4e47).next() < effect.p;
      if (hit) for (const risk of effect.hit) {
        if (risk.kind === 'boardPatience') patience = Math.max(1, patience + risk.amount);
      }
      followUp = (hit ? effect.hitNews[0] : effect.missNews) ?? '';
    }
  }
  return {
    patience, reputation, morale, followUp, outcome: choice?.outcome ?? '',
    callback: response === 0
      ? 'The Reapers fans have brought a pair of tongs. That snag on breakfast radio did the trick.'
      : '“Give him a trial on the tongs!” The hill heard the skipper on breakfast radio.',
  };
}

export function reapersWeek(run: Prologue) {
  const seed = weekSeed(run);
  const [monday, tuesday, wednesday, thursday, friday] = run.choices;
  const radio = radioReport(monday, seed);
  const squad = pinnedRivalSquad('rival-reapers');
  const opposition = pinnedRivalSquad('rival-stingrays');
  const pick = select(squad), rival = select(opposition);
  for (const p of squad) p.morale = radio.morale;
  const ken = pick(137), cover = pick(110), junior = pick(142), senior = pick(177);
  // The test is independent of the match seed stream. Rest guarantees a fresh
  // replacement. A failed test takes Ken out of every role, including cover.
  const passed = tuesday === 0 && makeRng(seed ^ 0x4b454e37).int(1, 3) > 1;
  const rested = tuesday === 1;
  if (!passed) ken.injuredWeeks = 1;
  const half = passed ? ken : cover;
  const centre = wednesday === 0 ? junior : senior;
  const wing = pick(140), marker = rival(105), prop = pick(149), link = pick(144);
  const nine = [pick(120), wing, pick(123), centre, link, half, pick(178), prop, pick(151)];
  const bench = [pick(148), pick(150), pick(152), pick(145)];
  const kicker = passed ? ken : link;
  const plan = PLANS[thursday ?? 0];
  // Each plan gets a signature move and a way to punish a defence that reads it.
  const playIds: [BasePlayId, BasePlayId] = thursday === 1
    ? ['inside-ball', 'block-play'] : ['second-man', 'cut-out-winger'];
  const drills = playIds.map(id => {
    const play = PLAYS_BY_ID[id];
    const fit = playFit(play, nine.map(p => ({name:p.name, footyIQ:p.stats.footyIQ})), 'left');
    return { play, roles:fit.roles, when:playWhenLine(play) };
  });
  const drill = drills[friday ?? 0]!;
  const home = withSquadMorale(teamSheetFromSquad(squad, REAPERS.id, REAPERS.name, [...REAPERS.colors], {
    starters:nine, bench, rotation:'standard', tactics:plan, captain:wing.id, kicker:kicker.id,
    plays: friday === undefined ? [] : validPlays([drill.play.id], PLAY_IDS),
  }), squad);
  home.roster = home.roster!.map(p => p.id === ken.id ? withWeeklyFatigue(p, 65) : p);
  const away = teamSheetFromSquad(opposition, RIVALS.id, RIVALS.name, [...RIVALS.colors], {
    starters:[138, 122, 105, 101, 107, 146, 111, 132, 133].map(rival),
    bench:[171, 93, 116, 143].map(rival), rotation:'standard',
    tactics:{ attack:'balanced', defence:'compressed' }, captain:rival(101).id, kicker:rival(107).id,
  });
  // Southport arrive off a bye. Their preparation affects the live players
  // through the same single-match bonuses as a career. No score adjustment.
  for (const entries of [away.roster!, away.bench!]) {
    for (const [i, p] of entries.entries()) {
      entries[i] = withMatchStatBoost(withMatchStatBoost(p, 'handling', 5), 'strength', 5);
    }
  }
  return {
    seed, radio, ken, cover, junior, senior, half, passed, rested, wing, marker, prop, link, centre,
    nine, bench, kicker, plan, drills, drill, home, away, calls:unlockedCalls(OFFICE_LEVEL),
    energy:Math.round((home.roster![5]!.startingEnergy ?? 1) * 100),
    matchUp: thursday === 1
      ? `${prop.name} up the middle while ${marker.name} stays wide.`
      : `${wing.name} against ${marker.name} on the wing.`,
  };
}
export type ReapersWeek = ReturnType<typeof reapersWeek>;
