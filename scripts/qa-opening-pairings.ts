// npx vite-node scripts/qa-opening-pairings.ts
// Compare the existing #944 recruit hints, independent of the #1291 preview.
import { execFileSync } from 'node:child_process';
import { openingCardAction, openingCardView } from '../src/systems/cardWeek';
import { prepareLeagueCareer } from '../src/systems/leagueCareerSetup';

const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const immediate: number[] = [];
const afterOne: number[] = [];
for (let seed = 1; seed <= 500; seed++) {
  const state = await prepareLeagueCareer({ clubName: 'Local', seed, difficulty: 'normal', roguelite: true, deckVersionForQA: 0 });
  const opening = state.roguelite!.opening;
  if (opening.library.length || state.roguelite!.startingClub !== 'local') throw new Error('Expected an empty Local library.');
  opening.confirmed = true;
  opening.remaining = opening.pack.map(c => c.cardId);
  const recruits = opening.pack.filter(c => c.kind === 'player');
  if (recruits.some(c => openingCardView(state, c, 0).pairingLines?.length)) {
    immediate.push(seed);
    continue;
  }
  first: for (const card of opening.pack) {
    const face = openingCardView(state, card, 0);
    for (const target of face.targets ?? [undefined]) {
      const result = openingCardAction(state, card.cardId, 'play', target?.playerId);
      if (typeof result === 'string') continue;
      if (recruits.some(c => c !== card && openingCardView(result.state, c, 0).pairingLines?.length)) {
        afterOne.push(seed);
        break first;
      }
    }
  }
}
console.log({ sha, immediate: immediate.length, afterOne: afterOne.length });
