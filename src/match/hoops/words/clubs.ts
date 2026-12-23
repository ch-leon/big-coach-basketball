// src/match/hoops/words/clubs.ts — the basketball league's clubs: eighteen invented ones, each
// with a town, a nickname, a home and an away kit, a stadium and a line on what they are like.
// A proposal: the names are easy to change until Stage 2 puts them in a saved career.
//
// The towns are real and the clubs are not. No club or stadium here is a real one, and no
// nickname is a real basketball club's or a well-known team's in any code: each was looked up
// before it went in (docs/specs/basketball-clubs.md), and tests/match/hoops/clubs.test.ts
// holds a list of names that must never appear. The rugby league game's clubs are its own
// (src/content/au.ts), so these share neither a town nor a nickname with them.
import { labSides, labTeamName, parseTeamId, type HoopsTeamSheet } from '../sheets';

export interface Kit {
  /** `#rrggbb`: the singlet, and the piping and numbers on it. */
  jersey: string;
  trim: string;
}

export interface Club {
  /** Stable, lower-case letters and hyphens: a lab address or a Flag code carries it. */
  id: string;
  town: string;
  nickname: string;
  /** Strong or dark at home, pale away, so an away kit stands apart from every home one. */
  home: Kit;
  away: Kit;
  stadium: string;
  /** One line on the club, in the voice of docs/hub/tone.md. */
  character: string;
}

export const CLUBS: readonly Club[] = [
  { id: 'bin-chickens', town: 'Wyong', nickname: 'Bin Chickens', home: { jersey: '#2b2b30', trim: '#ff9eb5' }, away: { jersey: '#f3efe6', trim: '#2b2b30' }, stadium: 'The Food Court', character: 'Ugly, loud and first to every scrap. Never leave your chips.' },
  { id: 'big-prawns', town: 'Ballina', nickname: 'Big Prawns', home: { jersey: '#e8552d', trim: '#ffe3cf' }, away: { jersey: '#ffdccb', trim: '#b8391a' }, stadium: 'The Esky', character: 'All legs, no neck. Best served cold in the last quarter.' },
  { id: 'road-trains', town: 'Alice Springs', nickname: 'Road Trains', home: { jersey: '#8c2f1b', trim: '#ffc23d' }, away: { jersey: '#ffe9b8', trim: '#8c2f1b' }, stadium: 'The Truck Stop', character: 'Slow to start, slower to stop. Do not stand in the way.' },
  { id: 'burrowers', town: 'Coober Pedy', nickname: 'Burrowers', home: { jersey: '#a8752e', trim: '#4ff0dc' }, away: { jersey: '#d9fff8', trim: '#7a5218' }, stadium: 'The Dugout', character: 'Play underground, defend like it. Hate a sunny day.' },
  { id: 'twangers', town: 'Tamworth', nickname: 'Twangers', home: { jersey: '#b8860b', trim: '#2a1a08' }, away: { jersey: '#fff3c4', trim: '#5c3d10' }, stadium: 'The Big Shed', character: 'Every loss becomes a song. They have a lot of songs.' },
  { id: 'blowholes', town: 'Kiama', nickname: 'Blowholes', home: { jersey: '#0f6f8c', trim: '#e6fbff' }, away: { jersey: '#dff6ff', trim: '#0f6f8c' }, stadium: 'The Spout', character: 'Quiet, quiet, quiet, then a mess all over the visitors.' },
  { id: 'bluebottles', town: 'Byron Bay', nickname: 'Bluebottles', home: { jersey: '#2f4fd0', trim: '#c9f2ff' }, away: { jersey: '#d6e0ff', trim: '#2f4fd0' }, stadium: 'The Barefoot Centre', character: 'Look relaxed. Sting like anything. Train after a surf.' },
  { id: 'pickaxes', town: 'Kalgoorlie', nickname: 'Pickaxes', home: { jersey: '#4a4e57', trim: '#ffd447' }, away: { jersey: '#e6e8ec', trim: '#8a6a00' }, stadium: 'The Pit', character: 'Will dig all day for one basket, and call it a good shift.' },
  { id: 'longnecks', town: 'Longreach', nickname: 'Longnecks', home: { jersey: '#5b3415', trim: '#f2b45a' }, away: { jersey: '#f7dfb8', trim: '#5b3415' }, stadium: 'The Woolshed', character: 'Tallest side in the league. Bump their heads on the bus.' },
  { id: 'pips', town: 'Orange', nickname: 'Pips', home: { jersey: '#ff8a1f', trim: '#1f5c2e' }, away: { jersey: '#e6f7d4', trim: '#d96a00' }, stadium: 'The Fruit Bowl', character: 'Small, bitter and very hard to get rid of.' },
  { id: 'wharfies', town: 'Warrnambool', nickname: 'Wharfies', home: { jersey: '#1c2f5c', trim: '#ff7a3d' }, away: { jersey: '#ffe6d9', trim: '#1c2f5c' }, stadium: 'The Loading Dock', character: 'Hard workers. Smoko at every quarter, on the dot.' },
  { id: 'blowflies', town: 'Burnie', nickname: 'Blowflies', home: { jersey: '#0d6b52', trim: '#d6a8ff' }, away: { jersey: '#ecdcff', trim: '#0d6b52' }, stadium: 'The Barbecue', character: 'In your face, in your ear, in your potato salad.' },
  { id: 'mozzies', town: 'Mildura', nickname: 'Mozzies', home: { jersey: '#7a1f4f', trim: '#c9e265' }, away: { jersey: '#f0f8c8', trim: '#7a1f4f' }, stadium: 'The Bug Zapper', character: 'You only hear them once it is too late. Worse at night.' },
  { id: 'oysters', town: 'Ceduna', nickname: 'Oysters', home: { jersey: '#6d6a8a', trim: '#f5eefc' }, away: { jersey: '#f5eefc', trim: '#4c4a68' }, stadium: 'The Half Shell', character: 'Shut tight on defence. An acquired taste in attack.' },
  { id: 'cassowaries', town: 'Innisfail', nickname: 'Cassowaries', home: { jersey: '#1494c4', trim: '#c81d25' }, away: { jersey: '#cdf1ff', trim: '#c81d25' }, stadium: 'The Rainforest Dome', character: 'Lovely to look at. Will absolutely kick you.' },
  { id: 'yabbies', town: 'Yeppoon', nickname: 'Yabbies', home: { jersey: '#5d7a1f', trim: '#ffe9c7' }, away: { jersey: '#e9f2c9', trim: '#4a6218' }, stadium: 'The Bucket', character: 'Come at you sideways, and always out of the mud.' },
  { id: 'paddlers', town: 'Echuca', nickname: 'Paddlers', home: { jersey: '#c2185b', trim: '#fff0f5' }, away: { jersey: '#ffdbe8', trim: '#a01049' }, stadium: 'The Boiler Room', character: 'Old boat, big wheel, plenty of steam. Rarely on time.' },
  { id: 'barrels', town: 'Bundaberg', nickname: 'Barrels', home: { jersey: '#6a2bb0', trim: '#ffcf4a' }, away: { jersey: '#e6d4ff', trim: '#6a2bb0' }, stadium: 'The Cooperage', character: 'Round, heavy and better with age. Tricky to stop on a slope.' },
];

const BY_ID: ReadonlyMap<string, Club> = new Map(CLUBS.map((c) => [c.id, c]));
export const clubById = (id: string): Club | null => BY_ID.get(id) ?? null;
/** `Wyong Bin Chickens`. */
export const clubName = (c: Club): string => `${c.town} ${c.nickname}`;

// ── Telling two sides apart ──────────────────────────────────────────────────

/** Two singlets at least this far apart (`colourGap`) are told apart at a glance. */
export const KIT_GAP = 40;

function lab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 0xff, n & 0xff].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How far apart two colours look: the distance between them in CIELAB (0 the same, about 100 black to white). */
export function colourGap(a: string, b: string): number {
  const p = lab(a);
  const q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** What each side wears: the visitors change when their usual kit is too close to the home side's. */
export function kitsFor(home: Club, away: Club): { home: Kit; away: Kit; changed: boolean } {
  const changed = colourGap(home.home.jersey, away.home.jersey) < KIT_GAP;
  return { home: home.home, away: changed ? away.away : away.home, changed };
}

// ── In the lab ───────────────────────────────────────────────────────────────

/** The sides the lab offers: its two plain ones, then the clubs by nickname, which comes first so a narrow list still shows it. */
export const LAB_TEAMS: readonly { id: string; name: string }[] = [
  ...['red', 'blue'].map((id) => ({ id, name: labTeamName(id) })),
  ...CLUBS.map((c) => ({ id: c.id, name: `${c.nickname}, ${c.town}` })).sort((a, b) => a.name.localeCompare(b.name)),
];

/** `text` (a team id with its rating and options, `mozzies72.deep`) with another team in it. */
export function withTeam(text: string, id: string): string {
  return id + text.slice(parseTeamId(text).id.length);
}

/** `labSides`, with a club's side under its nickname. Only the name on the sheet is changed: the ten men are the id's. */
export function clubSides(home: string, away: string): { home: HoopsTeamSheet; away: HoopsTeamSheet } {
  const sides = labSides(home, away);
  const named = (sheet: HoopsTeamSheet, text: string): HoopsTeamSheet => {
    const { id } = parseTeamId(text);
    const club = clubById(id);
    // The sheet's name is the id's, and ` B` when it is a side's second string.
    return club ? { ...sheet, name: club.nickname + sheet.name.slice(labTeamName(id).length) } : sheet;
  };
  return { home: named(sides.home, home), away: named(sides.away, away) };
}
