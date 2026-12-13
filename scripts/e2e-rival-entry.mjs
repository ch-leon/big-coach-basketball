import { weeksAdvanced } from './e2e-week-count.mjs';

export function midseasonAdvanceNote(before, after) {
  const weeks = weeksAdvanced(before, after);
  return `S${before.season} W${before.week} → S${after.season} W${after.week} (${weeks} week${weeks === 1 ? '' : 's'} advanced)`;
}

/** At annual League entry, a real signing opens a spell with the owning club. */
export function rivalEntrySigningsNote({ season, clubId, league }) {
  let signings = 0;
  for (const club of league.clubs) {
    if (club.id === clubId) continue;
    for (const player of club.squad ?? []) {
      const spell = player.clubHistory?.spells.at(-1);
      if (player.junior || player.emergencyDealEndSeason != null || spell?.arrival !== 'signing' || spell.end) continue;
      if (spell.clubId === club.id && spell.start.season === season && spell.start.week === 1) signings++;
    }
  }
  return `${signings} rival signing${signings === 1 ? '' : 's'} recorded at S${season} W1`;
}
