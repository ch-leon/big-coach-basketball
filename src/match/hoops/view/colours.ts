// src/match/hoops/view/colours.ts — can the two sides be told apart, by anybody? The distance
// between two singlets as full colour vision sees them, and as red-green and blue-yellow
// colour-blind eyes do; when any of those is too small the visitors change. Pure.
//
// The measure, tested over every pairing: at least `KIT_GAP` apart in CIELAB to full colour
// vision, and at least `BLIND_GAP` to each of the three kinds of missing cone, simulated by
// Machado, Oliveira and Fernandes (2009) at full strength, the worst case.
import { luminance } from '../../../art/match/kit';
import { shade } from '../../../art/pixel';
import type { Side } from '../court';
import { clubById, type Club, type Kit } from '../words/clubs';
import { LAB_KITS, type SideColours } from './art/look';

/** Two singlets at least this far apart (`colourGap`) are told apart at a glance … */
export const KIT_GAP = 40;
/** … and at least this far to a colour-blind eye. Lower, as what is left there is mostly light against dark, which carries better than hue. */
export const BLIND_GAP = 30;

/** How a pair of eyes mixes red, green and blue light. Red-blind and green-blind are the two red-green kinds; blue-blind is the blue-yellow one. */
export const EYES = {
  full: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  redBlind: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  greenBlind: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  blueBlind: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
} as const;
export type Eyes = keyof typeof EYES;

/** `0xRRGGBB` to CIE L*a*b*, as `eyes` see it. */
function toLab(colour: number, eyes: Eyes): [number, number, number] {
  const m = EYES[eyes];
  const c = [colour >> 16, (colour >> 8) & 0xff, colour & 0xff].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const seen = (row: number): number => Math.max(0, Math.min(1, m[row]! * c[0]! + m[row + 1]! * c[1]! + m[row + 2]! * c[2]!));
  const [r, g, b] = [seen(0), seen(3), seen(6)];
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How far apart two colours look to `eyes`: the distance between them in CIELAB (0 the same, about 100 black to white). */
export function colourGap(a: number, b: number, eyes: Eyes = 'full'): number {
  const p = toLab(a, eyes);
  const q = toLab(b, eyes);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** How clear of the measure two singlets are, to whoever finds them hardest: 1 just passes. */
export const clearance = (a: number, b: number): number =>
  Math.min(...(Object.keys(EYES) as Eyes[]).map((e) => colourGap(a, b, e) / (e === 'full' ? KIT_GAP : BLIND_GAP)));

/** Can anybody tell these two singlets apart? */
export const apart = (a: number, b: number): boolean => clearance(a, b) >= 1;

/** What the visitors wear against `home`: the first of theirs that can be told from it, or else the one that comes nearest. */
export function visitorsWear<K extends { jersey: number }>(home: { jersey: number }, theirs: readonly [K, ...K[]]): K {
  return theirs.find((k) => apart(home.jersey, k.jersey)) ?? theirs.reduce((x, y) => (clearance(home.jersey, y.jersey) > clearance(home.jersey, x.jersey) ? y : x));
}

/** A club's kit as the art takes it, in shorts a shade under the singlet. */
export function dyed(k: Kit): SideColours {
  const jersey = parseInt(k.jersey.slice(1), 16);
  return { jersey, trim: parseInt(k.trim.slice(1), 16), shorts: shade(jersey, 0.88) };
}

/** What two clubs wear: home its own, the visitors theirs unless it is too close to that. */
export function kitsFor(home: Club, away: Club): Record<Side, SideColours> {
  const hosts = dyed(home.home);
  return { home: hosts, away: visitorsWear(hosts, [dyed(away.home), dyed(away.away)]) };
}

/** The lab's two plain sides have a kit of their own, and white to change into; any other id that is no club wears its end's. */
const WHITE: SideColours = { jersey: 0xf4f1ea, trim: 0x2b2b30, shorts: 0xdcd8cf };
export function labKits(home: string, away: string): Record<Side, SideColours> {
  const own = (id: string, side: Side): [SideColours, SideColours] => {
    const club = clubById(id);
    if (club) return [dyed(club.home), dyed(club.away)];
    return [LAB_KITS[id === 'red' ? 'home' : id === 'blue' ? 'away' : side], WHITE];
  };
  const [hosts] = own(home, 'home');
  return { home: hosts, away: visitorsWear(hosts, own(away, 'away')) };
}

/** Those colours for everything beside the court (`colourBoards`): the singlet, and what is lettered on it. */
export function boardColours(kits: Readonly<Record<Side, { jersey: number }>>): Record<Side, { jersey: string; ink: string }> {
  const css = ({ jersey }: { jersey: number }): { jersey: string; ink: string } => ({ jersey: `#${jersey.toString(16).padStart(6, '0')}`, ink: luminance(jersey) > 150 ? '#191629' : '#fff' });
  return { home: css(kits.home), away: css(kits.away) };
}
