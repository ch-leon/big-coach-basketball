// src/data/rivalClubs.ts — which basketball club each career rival is (#90). A save, its seeds
// and the opening players key on the rival's id, and those ids are older than the clubs, so
// they stay and this says who plays under each. Its name and colours are in the content pack
// (content/au.ts, content/career/au.ts); how it plays and its coach are in
// match/hoops/words/styles.ts. Each league gets a spread of styles.
import type { PlayerStats, Position } from '../core/state';
import { clubStyle, type ClubStyle } from '../match/hoops/words/styles';
import { BUILT } from '../match/hoops/sheets';

/** Career rival id → club id (match/hoops/words/clubs.ts). */
export const RIVAL_CLUB_IDS: Readonly<Record<string, string>> = {
  // Local League
  'rival-au-bellbirds': 'pips',
  'rival-larrikins': 'twangers',
  'rival-brollys': 'gumboots',
  'rival-au-cutters': 'barrels',
  'rival-scorpions': 'blowflies',
  'rival-au-saltbush': 'longnecks',
  'rival-diggers': 'burrowers',
  // Championship
  'rival-au-fireflies': 'mozzies',
  'rival-gulls': 'bluebottles',
  'rival-mariners': 'blowholes',
  'rival-au-breakers': 'wharfies',
  'rival-swagmen': 'yabbies',
  'rival-au-timberjacks': 'paddlers',
  'rival-brumbies': 'cassowaries',
  'rival-drovers': 'road-trains',
  // Premier League, the Big Three last: shooters and passers, as their few men near the top rating are
  'rival-au-sandpipers': 'bin-chickens',
  'rival-crocs': 'oysters',
  'rival-cyclones': 'sinkholes',
  'rival-au-miners': 'pickaxes',
  'rival-thunder': 'doughnuts',
  'rival-stingrays': 'mirages',
  'rival-wolves': 'peanuts',
  'rival-reapers': 'big-prawns',
};

/** How a career rival plays and who coaches it, or null for a club that is not one of ours. */
export function rivalClubStyle(rivalId: string): ClubStyle | null {
  const id = Object.prototype.hasOwnProperty.call(RIVAL_CLUB_IDS, rivalId) ? RIVAL_CLUB_IDS[rivalId] : undefined;
  return id === undefined ? null : clubStyle(id);
}

type StatWeights = Partial<Record<keyof PlayerStats, number>>;

/** What a plan asks of a squad: the stats it wants more of (+) and the ones it can do without (−). */
function wants(style: ClubStyle): StatWeights {
  const out: StatWeights = {};
  const add = (plan: keyof typeof BUILT): void => {
    const { up, down } = BUILT[plan];
    for (const [stats, sign] of [[up, 1], [down, -1]] as const) {
      for (const s of stats) {
        const key = s === 'iq' ? 'hoopsIQ' : s;
        out[key] = (out[key] ?? 0) + sign / stats.length;
      }
    }
  };
  if (style.offence !== 'balanced') add(style.offence);
  if (style.defence !== 'man') add(style.defence);
  return out;
}

const WANTS = new Map<string, StatWeights>();

/**
 * How well a player suits a rival's plans, in stat points: nought for a flat player, or for a
 * club that asks nothing special. Compare men of one position; a centre is always strong.
 */
export function styleFit(rivalId: string, player: { stats: Readonly<PlayerStats>; position: Position }): number {
  const style = rivalClubStyle(rivalId);
  if (!style) return 0;
  let w = WANTS.get(rivalId);
  if (!w) WANTS.set(rivalId, w = wants(style));
  return (Object.entries(w) as [keyof PlayerStats, number][]).reduce((sum, [k, by]) => sum + by * player.stats[k], 0);
}

/** The names and colours the rivals had before the basketball clubs moved in: a career saved then still holds them. */
export const FORMER_RIVALS: Readonly<Record<string, { names: readonly string[]; colors: readonly [string, string] }>> = {
  'rival-reapers': { names: ['Redcliffe Reapers'], colors: ['#8e1c1c', '#f2c14e'] },
  'rival-wolves': { names: ['Woolloomooloo Wolves'], colors: ['#37474f', '#b0bec5'] },
  'rival-thunder': { names: ['Toowoomba Thunder'], colors: ['#1a237e', '#ffd54f'] },
  'rival-cyclones': { names: ['Cairns Cyclones'], colors: ['#00695c', '#e0f2f1'] },
  'rival-brumbies': { names: ['Ballarat Bushrangers'], colors: ['#4e342e', '#d7a86e'] },
  'rival-mariners': { names: ['Mackay Marlins'], colors: ['#01579b', '#4fc3f7'] },
  'rival-diggers': { names: ['Dubbo Diggers'], colors: ['#5d4037', '#a1887f'] },
  'rival-scorpions': { names: ['Shellharbour Scorpions'], colors: ['#212121', '#ff7043'] },
  'rival-crocs': { names: ['Katherine Crocs'], colors: ['#33691e', '#aed581'] },
  'rival-swagmen': { names: ['Wagga Swagmen'], colors: ['#4a148c', '#ce93d8'] },
  'rival-gulls': { names: ['Geelong Gulls'], colors: ['#0d47a1', '#ffffff'] },
  'rival-brollys': { names: ['Broken Hill Brollys'], colors: ['#bf360c', '#ffcc80'] },
  'rival-stingrays': { names: ['Southport Stingrays'], colors: ['#006064', '#80deea'] },
  'rival-drovers': { names: ['Darwin Drovers'], colors: ['#3e2723', '#ffb300'] },
  'rival-larrikins': { names: ['Launceston Larrikins'], colors: ['#1b5e20', '#c5e1a5'] },
  'rival-au-bellbirds': { names: ['Bendigo Bellbirds', 'Bendigo Blow-Ins'], colors: ['#365c52', '#f1c870'] },
  'rival-au-cutters': { names: ['Bundaberg Cane Cutters'], colors: ['#375027', '#f4ce89'] },
  'rival-au-saltbush': { names: ['Port Augusta Saltbush', 'Port Augusta Dust Devils'], colors: ['#80583f', '#d7e3a8'] },
  'rival-au-fireflies': { names: ['Lismore Fireflies'], colors: ['#4d386b', '#e4ea78'] },
  'rival-au-breakers': { names: ['Warrnambool Breakers'], colors: ['#244c78', '#e3d5ae'] },
  'rival-au-timberjacks': { names: ['Tumut Timberjacks', 'Tumut Stump Jumpers'], colors: ['#5c4135', '#d8b35f'] },
  'rival-au-sandpipers': { names: ['Busselton Sandpipers', 'Busselton Bin Chickens'], colors: ['#276a68', '#ece0c4'] },
  'rival-au-miners': { names: ['Mount Isa Miners'], colors: ['#703b2c', '#b9cbd0'] },
};
