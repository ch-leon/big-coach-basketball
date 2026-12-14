import { kitFromColors, kitDesignFor, setKitDesign, type KitDesign } from '../../../art/match/kit';
import { resolveKits } from '../../../art/match/kitClash';

type Side = { clubId: string; name: string; colors: readonly [string, string]; design?: KitDesign };

// The three real club palettes come from the Australian league pack.
// Keep the standalone fixture free of the league seed and career data.
const geelong: Side = { clubId: 'rival-gulls', name: 'Geelong Gulls', colors: ['#0d47a1', '#ffffff'] };
const darwin: Side = { clubId: 'rival-drovers', name: 'Darwin Drovers', colors: ['#3e2723', '#ffb300'] };
const mackay: Side = { clubId: 'rival-mariners', name: 'Mackay Marlins', colors: ['#01579b', '#4fc3f7'] };
const redcliffe: Side = { clubId: 'rival-reapers', name: 'Redcliffe Reapers', colors: ['#8e1c1c', '#f2c14e'] };

function fixture(label: string, home: Side, away: Side) {
  const a = kitDesignFor(home.clubId);
  const b = kitDesignFor(away.clubId);
  try {
    setKitDesign(home.clubId, home.design);
    setKitDesign(away.clubId, away.design);
    return {
      label, home: home.name, away: away.name,
      choice: resolveKits(home, away),
      before: kitFromColors(away.colors, away.clubId),
    };
  } finally {
    setKitDesign(home.clubId, a);
    setKitDesign(away.clubId, b);
  }
}

export function fixtureKits() {
  return [
    fixture('Home strips', redcliffe, geelong),
    fixture('Darwin clash', { clubId: 'player', name: 'Gold & navy', colors: ['#f4d03f', '#1a1a2e'] }, darwin),
    fixture('Near match',
      { clubId: 'study-home', name: 'Harbour', colors: ['#263f73', '#e43146'],
        design: { pattern: 'plain', trim: '#e43146', alt: { jersey: '#e43146', trim: '#263f73', pattern: 'v' } } },
      { clubId: 'study-away', name: 'Visitors', colors: ['#263e72', '#e33045'],
        design: { pattern: 'plain', trim: '#e33045', alt: { jersey: '#284177', trim: '#e53245', pattern: 'plain' } } }),
    fixture('Custom alternate', mackay, {
      ...geelong,
      design: { pattern: 'v', trim: '#ffffff', alt: { jersey: '#f4f1ea', trim: '#c0392b', pattern: 'hoops' } },
    }),
  ];
}
