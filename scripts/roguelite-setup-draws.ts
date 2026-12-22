// #1304. The plain five-game coach never appoints a kicker or equips Short-side raid.
// These two Local clubs do both. All offers, including the Cup deal, come from match results.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeSlot } from '../src/core/save';
import { getState, loadState } from '../src/core/state';
import { failedIntervalProblem } from '../src/core/time';
import { LATEST_DECK_VERSION } from '../src/data/rogueliteDeck';
import { KICKER } from '../src/match/league/roles';
import { advanceWeekAsTapped, registerAllSystems } from '../src/qa/soak';
import { cardOfferView, passPick, playChosenCard } from '../src/systems/cardWeek';
import { prepareLeagueCareer } from '../src/systems/leagueCareerSetup';
import { previewLeagueEntry } from '../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../src/systems/leagueEntryCommit';
import { commitLineup, setKicker } from '../src/systems/lineup';
import { chooseOpenCupEntry, previewOpenCupEntry } from '../src/systems/openCupEntry';
import { buyPlay, takePlay } from '../src/systems/playbook';
import { hireAttackCoach } from '../src/systems/staff';

export async function preparedOffers(out: string, reset: () => Map<string, string>, resume: (bytes: Map<string, string>) => void) {
  const records = [];
  for (const seed of [2, 4]) {
    const bytes = reset();
    const state = await prepareLeagueCareer({ clubName: 'Sprinters', seed, roguelite: true, startingClub: 'local', difficulty: 'normal',
      ...(LATEST_DECK_VERSION === 12 ? {} : { deckVersionForQA: 12 }) });
    const opening = state.roguelite!.opening;
    opening.confirmed = true;
    opening.remaining = opening.pack.map(card => card.cardId);
    loadState(state);
    if (!writeSlot(1, state, null, true)) throw Error('Could not save the new club');
    registerAllSystems();
    const preview = previewLeagueEntry(state, 'au-local');
    if (!preview.ok) throw Error(preview.message);
    const entry = confirmLeagueEntry(preview.preview);
    if (!entry.ok) throw Error(entry.message);
    const balance = getState().money;
    if (!hireAttackCoach('direct') || !buyPlay('short-side-raid')) throw Error('Could not fund the appointment and play');
    takePlay('short-side-raid');
    const cost = balance - getState().money;
    const wanted = new Set(seed === 2 ? ['cupNight', 'pinThemBack'] : ['shortSideSession']);
    const picks = [];
    let settled: number | undefined;
    while (getState().competitions!.leagueCareer!.phase === 'active') {
      const s = getState();
      if (s.week === s.competitions!.openCupEntry!.current.deadline - 1) {
        const cup = previewOpenCupEntry(s);
        if (!cup.ok) throw Error(cup.message);
        const accepted = chooseOpenCupEntry(s, { ...cup.preview, choice: 'enter' });
        if (!accepted.ok) throw Error(accepted.message);
        loadState(accepted.state);
      }
      const lineup = getState().lineup;
      const half = lineup.starters[KICKER];
      if (half && lineup.kicker !== half && !commitLineup(setKicker(lineup, half))) throw Error('Kicker refused');
      while (getState().cardWeek!.offers.length) {
        const offer = getState().cardWeek!.offers[0]!;
        const cards = cardOfferView(getState(), offer.grant).cards;
        const face = cards.find(c => wanted.has(c.cardId));
        if (!face) {
          const passed = passPick(offer.grant);
          if (!passed.ok) throw Error(passed.reason);
          continue;
        }
        if (face.refusal || face.source || offer.kind !== 'match' || cards.length !== 5)
          throw Error(face.refusal ?? 'Expected an ordinary five-card match offer');
        resume(bytes);
        const file = 'v12-' + face.cardId + '-offered.json';
        writeFileSync(join(out, file), JSON.stringify(getState()));
        const result = playChosenCard('pick', face.index, undefined, offer.grant, face.selectionKey);
        if (!result.ok) throw Error(result.reason);
        resume(bytes);
        const week = getState().cardWeek!;
        if (face.cardId !== (face.kind === 'sponsor' ? week.sponsorDeal : week.preparation)?.cardId)
          throw Error('Card did not survive reload');
        picks.push({ week: s.week, file, card: face.cardId, choices: cards.map(c => c.cardId),
          players: week.preparation?.playerIds });
        wanted.delete(face.cardId);
      }
      const before = getState().cardWeek!;
      advanceWeekAsTapped({ playerAiCoach: true });
      const after = getState().cardWeek!;
      if (failedIntervalProblem() || (getState().week !== s.week + 1 && getState().competitions!.leagueCareer!.phase === 'active'))
        throw Error(failedIntervalProblem() ?? 'Prepared club stalled');
      if (before.preparation && !after.preparation) {
        const plays = after.history.slice(before.history.length).filter(h => h.action === 'play' && h.cardId === before.preparation!.cardId);
        if (plays.length !== 1) throw Error('Preparation did not resolve once in the match');
        resume(bytes);
        settled = s.week;
      }
      if (!wanted.size && settled) break;
    }
    if (wanted.size || !settled) throw Error('Expected offers and match missing for seed ' + seed);
    records.push({ seed, cost, picks, settled });
  }
  return records;
}
