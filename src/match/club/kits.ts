// src/match/club/kits.ts — what two clubs wear to a basketball match. The club game's own
// choice first (art/match/kitClash.ts: the kits as designed, on the whole player), then the
// match's stricter one: singlets anybody can tell apart (hoops/view/colours.ts).
import { kitFromColors, type Kit } from '../../art/match/kit';
import { CLASH_JERSEYS, clashStrip, resolveKits } from '../../art/match/kitClash';
import { visitorsWear } from '../hoops/view/colours';

interface Dressed {
  clubId: string;
  colors: readonly [string, string];
}

export function matchKits(home: Dressed, away: Dressed): { home: Kit; away: Kit } {
  const kits = resolveKits(home, away);
  const own = kitFromColors(away.colors, away.clubId);
  const spare = CLASH_JERSEYS.map((j) => clashStrip(j, away.colors, own.pattern));
  return { home: kits.home, away: visitorsWear(kits.home, [kits.away, own, kitFromColors(away.colors, away.clubId, true), ...spare]) };
}
