// Deterministic coaching choices, separate from the random cohort. Both
// branches must be legal choices for the same three library slots.
import { bus } from '../src/core/events';
import { getState, loadState, type GameState } from '../src/core/state';
import { ROGUELITE_CARD_PREFIX } from '../src/core/storageKeys';
import { deckCards } from '../src/data/rogueliteDeck';
import { roleSlot } from '../src/match/league/plays';
import { KICKER, ROLES } from '../src/match/league/roles';
import { selectedPair } from '../src/qa/rogueliteCatalogue';
import { advanceWeekAsTapped, buildFirstFree, registerAllSystems } from '../src/qa/soak';
import { openingCardAction } from '../src/systems/cardWeek';
import { acceptLeagueEntry, previewLeagueEntry } from '../src/systems/leagueEntry';
import { prepareLeagueCareer } from '../src/systems/leagueCareerSetup';
import { placeAt, setKicker, setTactics } from '../src/systems/lineup';
import { buyPlay, takePlay } from '../src/systems/playbook';

const plans = [
  { name: 'edge', attack: 'expansive', keep: ['specialist:flying-winger', 'playmaker'],
    choose: 'widthAttackCoach', pass: 'kickingAttackCoach', play: 'cut-out-winger' },
  { name: 'offload', attack: 'grind', keep: ['specialist:support-runner', 'blueprint:coachsOffice'],
    choose: 'specialist:link-man', pass: 'propSigning' },
  { name: 'territory', attack: 'kick-chase', keep: ['kickingAttackCoach', 'jets'],
    choose: 'specialist:left-boot', pass: 'specialist:utility', play: 'kick-pass' },
  { name: 'youth', attack: 'balanced', keep: ['specialist:apprentice', 'workhorse'],
    choose: 'specialist:wonderkid', pass: 'centreSigning' },
  { name: 'veterans', attack: 'expansive', keep: ['finisher', 'widthAttackCoach'],
    choose: 'specialist:old-general', pass: 'halfbackSigning', play: 'cut-out-winger' },
] as const;
type Plan = typeof plans[number];

function choose(original: GameState, plan: Plan, decision: string) {
  const s = structuredClone(original), opening = s.roguelite!.opening;
  opening.picks = [decision, ...plan.keep];
  opening.confirmed = true;
  opening.remaining = [...opening.pack.map(c => c.cardId), ...opening.picks];
  const preview = previewLeagueEntry(s, 'au-local');
  if (!preview.ok) throw new Error(preview.message);
  const entry = acceptLeagueEntry(s, preview.preview);
  if (!entry.ok) throw new Error(entry.message);
  let state = entry.state;
  const signed: string[] = [];
  for (const id of opening.picks) {
    const slot = id === 'playmaker' ? KICKER : roleSlot('wing', 'right');
    const target = id === 'workhorse' ? signed[0] : id === 'playmaker' || id === 'jets' || id === 'finisher'
      ? state.lineup.starters[slot] ?? undefined : undefined;
    const result = openingCardAction(state, id, 'play', target);
    if (typeof result === 'string' || result.failed) return;
    state = result.state;
    if (result.joined) {
      const { position, id } = result.joined;
      signed.push(id);
      // Kick-pass starts at halfback, so play the new five-eighth there
      // with the usual related-position penalty. Also assign his goal kicks.
      const slot = plan.name === 'territory' ? KICKER : ROLES.findIndex(role => role.name === position);
      state.lineup = placeAt(state.lineup, { kind: 'starter', slot }, id);
      if (plan.name === 'territory' && state.lineup.kicker !== id) state.lineup = setKicker(state.lineup, id);
    }
  }
  state.lineup = setTactics(state.lineup, { attack: plan.attack });
  if (signed.some(id => !state.lineup.starters.includes(id))) return;
  return { state, signed };
}

export async function contrasts(version: number, reset: () => Map<string, string>, resume: (bytes: Map<string, string>) => void) {
  const result = [];
  for (const plan of plans) {
    const bytes = reset();
    for (const def of deckCards(version, 'library')) bytes.set(ROGUELITE_CARD_PREFIX + def.id, '1');
    for (let seed = 1; seed <= 500; seed++) {
      const s = await prepareLeagueCareer({ clubName: 'Study', seed, difficulty: 'normal', roguelite: true, deckVersionForQA: version });
      const ids = new Set(s.roguelite!.opening.library.map(c => c.cardId));
      if (![...plan.keep, plan.choose, plan.pass].every(id => ids.has(id))) continue;
      const taken = choose(s, plan, plan.choose), passed = choose(s, plan, plan.pass);
      if (!taken || !passed) continue;
      loadState(taken.state);
      registerAllSystems();
      if ('play' in plan) {
        if (!buyPlay(plan.play)) throw new Error('Set play purchase refused');
        takePlay(plan.play);
      } else if (plan.name === 'offload' && !buildFirstFree('coachsOffice')) throw new Error('Office build refused');
      resume(bytes);
      const before = getState();
      if (['edge', 'offload', 'veterans'].includes(plan.name) && !selectedPair(before).available)
        throw new Error('Selected pair cannot use its play');
      if ('play' in plan && !before.lineup.plays.includes(plan.play)) throw new Error('Play not equipped');
      let starters: string[] = [], attempts = 0, carries = 0;
      const league = before.competitions!.instances.find(i => i.entrantIds.includes(s.clubId) && i.definition.format.kind === 'league')!;
      bus.on('match:started', ({ home, away, fixture }) => {
        if (fixture.competitionId === league.id)
          starters = (home.clubId === s.clubId ? home : away).roster!.slice(0, ROLES.length).map(p => p.id!);
      });
      bus.on('match:finished', ({ result, fixture }) => {
        if (fixture.competitionId !== league.id) return;
        for (const event of result.events) if (event.teamId === s.clubId && event.cardWeekPlay?.matched) {
          attempts++;
          if (event.cardWeekPlay.outcome === 'carry') carries++;
        }
      });
      for (let i = 0; i < 12 && !starters.length; i++) advanceWeekAsTapped({ playerAiCoach: true });
      if (!starters.length || !taken.signed.every(id => starters.includes(id))) throw new Error('Signing missed the starting nine');
      result.push({ ...plan, seed, attempts, carries, signed: taken.signed.map(id => {
        const p = before.squad.find(p => p.id === id)!;
        return { name: p.name, age: p.age, position: p.position, traits: p.traits };
      }), remaining: before.money, afterPicks: taken.state.money, alternativeAfterPicks: passed.state.money });
      break;
    }
    if (!result.some(row => row.name === plan.name)) throw new Error('No legal contrast for ' + plan.name);
  }
  return result;
}
