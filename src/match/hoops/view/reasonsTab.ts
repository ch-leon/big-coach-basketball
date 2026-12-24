// src/match/hoops/view/reasonsTab.ts — why the match went the way it did, a tab on the
// full-time card: up to three reasons in words, then the whole margin split into its parts.
// The method and the words are insight/reasons.ts; this only lays them out.
import { el } from '../../../ui/dom';
import type { Side } from '../court';
import { reasons, type PartKey, type Reason, type Reasons } from '../insight/reasons';
import type { CardTab } from './cardTab';
import { SIDE_CSS, SIDE_EDGE } from './scoreboard';

type Names = Readonly<Record<Side, string>>;

const PARTS: readonly [PartKey, string][] = [
  ['twos', 'Shooting twos'],
  ['threes', 'Shooting threes'],
  ['breaks', 'Fast breaks'],
  ['line', 'Free throws'],
  ['turnovers', 'Turnovers'],
  ['rebounds', 'Offensive rebounds'],
  ['rest', 'Everything else'],
];

/** `Blue +4.2`: who it helped and by how much; `level` for nothing. */
export function worth(v: number, names: Names, places = 1): string {
  const size = Math.abs(v).toFixed(places);
  return Number(size) === 0 ? 'level' : `${names[v > 0 ? 'home' : 'away']} +${size}`;
}

/** The parts in order, then what they add up to. */
export const splitRows = (r: Reasons, names: Names): [string, string][] => [
  ...PARTS.map(([k, label]): [string, string] => [label, worth(r.split.parts[k], names)]),
  ['The margin', worth(r.split.margin, names, 0)],
];

/** What a reader has to know to take the numbers for what they are. */
export const splitNote = (r: Reasons, names: Names): string =>
  `A shot from the floor brought ${r.split.perShot.toFixed(2)} points on average: fast breaks, free throws, turnovers and rebounds are measured against that. The lines add up to the margin, give or take rounding. ` +
  'Everything else is the mix of twos and threes, extra possessions and those with no shot. ' +
  `The bench is not in the sum, because its points are in those lines already: ${worth(r.split.bench, names)} over the same minutes.`;

/** What a reason was worth, in words. The bench's is a rate over the same minutes, not a gap in points, and its points are counted already: it says both. */
export const worthWords = (x: Reason, close: boolean, names: Names): string =>
  x.key === 'bench'
    ? `Over the same minutes that is about ${Math.round(x.points)} points more. What the benches scored is in the parts already.`
    : `Worth about ${Math.round(x.points)} points${close ? ` to ${names[x.side]}` : ''}.`;

function draw(r: Reasons, names: Names): HTMLElement {
  const line = (x: Reason, lead = ''): HTMLElement =>
    el('li', { class: `hy-${x.side}` }, `${lead}${x.text} `, el('b', { text: worthWords(x, r.close, names) }));
  return el(
    'div',
    { class: 'hy' },
    el('div', { class: 'hy-verdict', text: r.verdict }),
    el('ol', {}, ...r.top.map((x) => line(x))),
    ...(r.against ? [el('ul', {}, line(r.against, 'Against that, '))] : []),
    ...(r.bench ? [el('ul', { class: 'hy-bench' }, line(r.bench))] : []),
    el('table', {}, ...splitRows(r, names).map(([k, v]) => el('tr', {}, el('th', { text: k, attrs: { scope: 'row' } }), el('td', { text: v })))),
    el('div', { class: 'hy-note', text: splitNote(r, names) }),
  );
}

export const reasonsTab: CardTab = {
  label: 'Why',
  draw: (ft) => draw(reasons({ events: ft.events, men: ft.snap.men }, ft.snap.teams), ft.snap.teams),
  css: `
.hy-verdict { font-weight: 700; margin-top: 2px; }
.hy ol, .hy ul { list-style: none; margin: 0; padding: 0; }
.hy li { margin-top: 5px; padding-left: 8px; border-left: 4px solid; box-shadow: -1px 0 0 ${SIDE_EDGE}; margin-left: 1px; }
.hy .hy-home { border-color: ${SIDE_CSS.home}; }
.hy .hy-away { border-color: ${SIDE_CSS.away}; }
.hy .hy-bench { margin-top: 8px; border-top: 1px solid #26304f; }
.hy b { color: #ffe14d; font-weight: 400; }
.hy table { width: 100%; border-collapse: collapse; margin-top: 8px; }
.hy th, .hy td { padding: 0 4px; border-top: 1px solid #26304f; font-weight: 400; text-align: left; }
.hy td { text-align: right; }
.hy th { color: #aab4d0; }
.hy tr:last-child > * { border-top: 2px solid #8a96b8; color: #fff; font-weight: 700; }
.hy-note { margin-top: 4px; color: #aab4d0; font-size: 12px; }`,
};
