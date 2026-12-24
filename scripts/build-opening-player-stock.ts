/** Materialise once at authoring time. Keep v1 players unchanged after release. */
import { writeFileSync } from 'node:fs';
import type { CanonicalPlayer, OpeningCohort } from '../src/content/career/playerCatalogue';
import { AU_PACK } from '../src/content/au';
import { AU_CAREER_PROFILE } from '../src/content/career/au';
import { BIG_THREE_SQUAD_SIZE, bigThreeForProfile } from '../src/content/career/bigThree';
import type { Player, PlayerStats, Position } from '../src/core/state';
import { generatePlayerAround, overallRating, POSITIONS } from '../src/data/player';
import { finnMarlowV1 } from '../src/content/career/finnMarlow.v1';
import { createCeilings } from '../src/systems/potential';
import { RIVAL_DEPTH_GAP, RIVAL_SQUAD_SIZE } from '../src/systems/rivals';
import { makeRng } from '../src/utils/rng';

const rng = makeRng(0x1175f007);
const players: CanonicalPlayer[] = [];
const regulars: Record<string, string> = {};
const counts = new Map<OpeningCohort, number>();
const preferredNames = [
  'Nev Turnstile', 'Bazza Backchat', 'Glen Gazebo', 'Clive Cramp', 'Ronnie Rattlegun', 'Bruce Backpedal',
  'Terry Two-Touch', 'Murray Muzzell', 'Wes Wobble', 'Pat Pothole', 'Des Deadleg', 'Cam Cutback',
  'Trent Tinnies', 'Gus Gutteridge', 'Len Longneck', 'Ned Kneebone', 'Ray Ruckus', 'Col Sandbag',
  'Beau Breadknife', 'Eddie Esky', 'Mick Mudflap', 'Alfie Airball', 'Ken Kettledrum', 'Dale Docket',
];
const taken = new Set([...preferredNames, 'Mick Barrow', 'Merv Clatterbuck', 'Darryl Halfstep', 'Kel Paddock', 'John Sampson', 'Finn Marlow', 'Clancy Tacklebox', 'Reg Tie-Up']);

function signedProfile(source: Player, id: string, cohort: OpeningCohort, name: string, ceilings = createCeilings({ ...source, id })): CanonicalPlayer {
  const stats = { ...source.stats };
  const maximums = { ...stats, ...ceilings };
  return { id, cohort, name, age: source.age, position: source.position, heightCm: source.heightCm, stats, ceilings: maximums,
    injuryRisk: source.injuryRisk, traits: source.traits };
}

function generateProfile(cohort: OpeningCohort, position: Position, target: number, options: { age?: number; name?: string; tolerance?: number } = {}): CanonicalPlayer {
  const number = (counts.get(cohort) ?? 0) + 1;
  counts.set(cohort, number);
  const id = `v1-${cohort}-${String(number).padStart(3, '0')}`;
  const tolerance = options.tolerance ?? 2.75;
  let source: Player;
  do {
    source = generatePlayerAround(rng, target, { position, ...(options.age === undefined ? {} : { age: options.age }), names: AU_PACK.names });
  } while (Math.abs(overallRating(source) - target) > tolerance || (!options.name && taken.has(source.name)));
  const name = options.name ?? source.name;
  taken.add(name);
  const profile = signedProfile(source, id, cohort, name);
  players.push(profile);
  return profile;
}

function authored(cohort: OpeningCohort, name: string, position: Position, age: number, stats: PlayerStats, ceilingOverrides: Partial<PlayerStats> = {}): void {
  const id = `v1-${cohort}-${name.toLowerCase().replaceAll(' ', '-')}`;
  const source = { ...generatePlayerAround(rng, 50, { position, age, names: AU_PACK.names }), stats, traits: [] };
  players.push(signedProfile(source, id, cohort, name, { ...createCeilings({ ...source, id }), ...ceilingOverrides }));
}

authored('captain', 'Mick Barrow', 'C', 28, { speed: 37, strength: 52, stamina: 46, handling: 36, shooting: 31, hoopsIQ: 33 });
authored('premier', 'Merv Clatterbuck', 'C', 25, { speed: 55, strength: 88, stamina: 38, handling: 38, shooting: 35, hoopsIQ: 63 }, { stamina: 42 });
authored('premier', 'Darryl Halfstep', 'SG', 23, { speed: 85, strength: 44, stamina: 41, handling: 60, shooting: 62, hoopsIQ: 37 }, { hoopsIQ: 41 });
authored('premier', 'Kel Paddock', 'PG', 26, { speed: 52, strength: 36, stamina: 40, handling: 67, shooting: 84, hoopsIQ: 41 }, { hoopsIQ: 45 });
authored('later', 'John Sampson', 'SF', 24, { speed: 87, strength: 82, stamina: 49, handling: 48, shooting: 90, hoopsIQ: 77 });

players.push(finnMarlowV1);
authored('preset', 'Clancy Tacklebox', 'PG', 26,
  { speed: 46, strength: 38, stamina: 42, handling: 51, shooting: 50, hoopsIQ: 53 });
authored('preset', 'Reg Tie-Up', 'C', 32,
  { speed: 28, strength: 34, stamina: 25, handling: 35, shooting: 32, hoopsIQ: 33 });

const bigThree = bigThreeForProfile(AU_CAREER_PROFILE.id)!;
const tiers = ['local', 'championship', 'premier'] as const;
let regularIndex = 0;
for (const division of AU_CAREER_PROFILE.divisions) {
  const cohort = tiers[division.rank]!;
  for (const entrant of division.entrants) {
    const { clubId, strength } = entrant;
    if (clubId === 'player') continue;
    const regularPosition = POSITIONS[regularIndex % POSITIONS.length]!;
    const regular = generateProfile(cohort, regularPosition, strength - 1, { name: preferredNames[regularIndex++]! });
    regulars[clubId] = regular.id;
    for (const position of POSITIONS) {
      if (regularPosition !== position) generateProfile(cohort, position, strength - 1);
      generateProfile(cohort, position, strength - RIVAL_DEPTH_GAP);
    }
    if (Object.prototype.hasOwnProperty.call(bigThree, clubId)) continue;
    for (let index = BIG_THREE_SQUAD_SIZE; index < RIVAL_SQUAD_SIZE; index++) {
      generateProfile(cohort, POSITIONS[(regularIndex * 2 + index) % POSITIONS.length]!, strength - 1);
    }
  }
  // Give each position additional heads at nearby clubs and both squad levels.
  const rivals = division.entrants.filter(club => club.clubId !== 'player');
  for (const [clubIndex, entrant] of rivals.entries()) {
    for (let index = 0; index < 3; index++) {
      const position = POSITIONS[(regularIndex + clubIndex * 3 + index * 3) % POSITIONS.length]!;
      generateProfile(cohort, position, entrant.strength - (index === 1 ? RIVAL_DEPTH_GAP : 1));
    }
  }
}

for (const position of POSITIONS) {
  // The new club's starters and its bench, on every difficulty.
  for (const target of [33, 36, 39, 42, 45]) {
    generateProfile('local', position, target);
    generateProfile('local', position, target);
    generateProfile('local', position, target);
  }
  // The captain is the club's centre, so its standout plays somewhere else.
  if (position !== 'C') {
    for (const target of [78, 80, 81]) generateProfile('standout', position, target, { tolerance: 0.75 });
  }
  // The old ordinary market can draw every position across its rating curve.
  for (const target of [34, 39, 43, 47, 49, 51, 53, 55, 57, 60, 64, 69]) {
    generateProfile('market', position, target, { tolerance: 1.5 });
  }
}

const namedEntries = { [finnMarlowV1.id]: 'finnMarlowV1', 'v1-later-john-sampson': 'johnSampsonV1' };
const entryLines = players.map(player => `    ${namedEntries[player.id] ?? JSON.stringify(player)},`).join('\n');
const output = `// Materialised by scripts/build-opening-player-stock.ts. Frozen opening edition. Add new cohorts in separate files.\nimport type { CanonicalPlayer } from './playerCatalogue';\nimport { finnMarlowV1 } from './finnMarlow.v1';\nimport { johnSampsonV1 } from './johnSampson.v1';\n\nexport const openingPlayersV1 = {\n  regulars: ${JSON.stringify(regulars, null, 2).replaceAll('\n', '\n  ')},\n  players: [\n${entryLines}\n  ] satisfies readonly CanonicalPlayer[],\n};\n`;
writeFileSync(new URL('../src/content/career/players.v1.ts', import.meta.url), output, { flag: 'wx' });
console.log(Object.fromEntries(counts), `total ${players.length}`);
