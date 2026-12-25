// src/match/hoops/view/shotChart.ts — the shot chart (#32): a half court with every shot from the
// floor on it, a filled circle for a make and a cross for a miss, for a side or one of its men,
// and the percentages by zone. What is on it is shots.ts's; this draws it. The lab's full-time card
// and the club's match report draw the same one.
import { el } from '../../../ui/dom';
import { cornerDepth, fromBaseline, zoneOf, type Side } from '../court';
import { HOOPS } from '../knobs';
import { percent, shotMarks, zoneLines, type ShotMark } from '../shots';
import type { CardTab, Room } from './cardTab';
import { TOUCH_PX } from './layout';

// ── The drawing ──────────────────────────────────────────────────────────────

/** Who can be on it: the sides' names, and the men by the id their shots carry. */
export interface ShotChartInput {
  marks: readonly ShotMark[];
  teams: Readonly<Record<Side, string>>;
  men: readonly { id: number; side: Side; num: number; name: string }[];
  /** Whose shots it opens on. */
  first?: Side;
}

/** A mark's size across, and what the picker, the key and the zone table take, CSS px. */
const MARK = 9;
const BAR_PX = 62;
const TABLE_W = 172;
const COURT_MIN = 170;
const COURT_MAX = 340;
/** From this far out the court is not drawn: a longer heave sits on its edge. */
const SHOWN = 11.5;
/** How far apart two marks are kept, of a mark's size, and how many steps out one is moved to find room. */
const APART = 0.7;
const RINGS = 9;

/** The court's width on the page: beside the table when the space is short and wide, else above it. */
export function chartWidth(room: Room): number {
  const beside = Math.min(room.w - TABLE_W, ((room.h - BAR_PX) * HOOPS.court.width) / SHOWN);
  const across = room.w >= COURT_MIN + TABLE_W ? Math.max(COURT_MIN, beside) : room.w;
  return Math.floor(Math.max(COURT_MIN, Math.min(COURT_MAX, across)));
}

function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** The lines on the floor, in metres with the hoop's baseline along the top. */
function floor(): SVGElement[] {
  const c = HOOPS.court;
  const mid = c.width / 2;
  const corner = cornerDepth();
  return [
    svg('rect', { class: 'sc-key', x: mid - c.keyWidth / 2, y: 0, width: c.keyWidth, height: c.freeThrowLine }),
    svg('circle', { cx: mid, cy: c.freeThrowLine, r: c.centreCircle }),
    svg('path', { d: `M${mid - c.threeCorner} 0V${corner}A${c.threeArc} ${c.threeArc} 0 0 0 ${mid + c.threeCorner} ${corner}V0` }),
    svg('path', { d: `M${mid - 0.9} 1.2H${mid + 0.9}` }),
    svg('circle', { class: 'sc-hoop', cx: mid, cy: c.hoopIn, r: 0.3 }),
  ];
}

/**
 * Where each mark is drawn: where the shot was taken, or for one that would hide another, the
 * nearest spot clear of it in the same zone. Half the shots of a match come from the same few places.
 */
export function placeMarks(marks: readonly ShotMark[], size: number): { x: number; y: number; mark: ShotMark }[] {
  const mid = HOOPS.court.width / 2;
  const edge = size * 0.6;
  const at = (m: ShotMark, x: number, y: number) => ({ x: Math.max(edge, Math.min(HOOPS.court.width - edge, x)), y: Math.max(edge, Math.min(SHOWN - edge, y)), mark: m });
  const out: { x: number; y: number; mark: ShotMark }[] = [];
  for (const m of marks) {
    const own = at(m, mid + m.across, m.out);
    let put = own;
    const clear = (p: typeof own): boolean => out.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= size * APART);
    search: for (let ring = 1; !clear(put) && ring <= RINGS; ring++) {
      for (let k = 0; k < 6 * ring; k++) {
        const turn = (k * Math.PI) / (3 * ring);
        const next = at(m, own.x + (ring * size * Math.cos(turn)) / 3, own.y + (ring * size * Math.sin(turn)) / 3);
        if (clear(next) && (m.zone === 'heave' || zoneOf(fromBaseline(1, next.y, next.x - mid), 1) === m.zone)) {
          put = next;
          break search;
        }
      }
    }
    out.push(put);
  }
  return out;
}

/** A make is a filled circle and a miss a cross, `r` metres from the middle to the edge. */
function markEl({ x, y, mark }: { x: number; y: number; mark: ShotMark }, r: number): SVGElement {
  return mark.made ? svg('circle', { class: 'sc-make', 'data-shot': 'made', cx: x.toFixed(2), cy: y.toFixed(2), r: r.toFixed(2) })
    : svg('path', { class: 'sc-miss', 'data-shot': 'missed', d: `M${(x - r).toFixed(2)} ${(y - r).toFixed(2)}l${(2 * r).toFixed(2)} ${(2 * r).toFixed(2)}m0 ${(-2 * r).toFixed(2)}l${(-2 * r).toFixed(2)} ${(2 * r).toFixed(2)}` });
}

export function shotChartEl(input: ShotChartInput, room: Room): HTMLElement {
  const w = chartWidth(room);
  const h = Math.round((w * SHOWN) / HOOPS.court.width);
  const body = el('div', { class: 'sc-body' });
  const first = input.first ?? 'home';
  const show = (who: string): void => {
    const man = input.men.find((m) => String(m.id) === who);
    const marks = input.marks.filter((m) => (man ? m.man === man.id : m.side === who));
    const lines = zoneLines(marks);
    const all = lines[lines.length - 1]!;
    const name = man ? man.name : input.teams[who as Side];
    const chart = svg('svg', { class: 'sc-court', width: w, height: h, viewBox: `0 0 ${HOOPS.court.width} ${SHOWN}`, role: 'img',
      'aria-label': `Shots by ${name}: ${all.made} made of ${all.taken}` });
    const r = (MARK / 2) * (HOOPS.court.width / w);
    chart.append(...floor(), ...placeMarks(marks, 2 * r).map((p) => markEl(p, r)));
    body.replaceChildren(chart as unknown as HTMLElement, el('table', { class: 'sc-zones' }, ...lines.map((l) => el('tr', {},
      el('th', { text: l.label, attrs: { scope: 'row' } }), el('td', { text: `${l.made}/${l.taken}` }), el('td', { text: percent(l) })))));
  };
  const pick = el('select', { class: 'sc-who', attrs: { 'aria-label': 'Whose shots' } },
    ...([first, first === 'home' ? 'away' : 'home'] as const).map((side) => el('optgroup', { attrs: { label: input.teams[side] } },
      el('option', { text: `${input.teams[side]}, everyone`, attrs: { value: side } }),
      ...input.men.filter((m) => m.side === side).map((m) => {
        const taken = input.marks.filter((x) => x.man === m.id).length;
        return el('option', { text: `${m.num} ${m.name} (${taken} ${taken === 1 ? 'shot' : 'shots'})`, attrs: { value: String(m.id) } });
      }))));
  pick.addEventListener('change', () => show(pick.value));
  show(first);
  const key = (kind: string, text: string): HTMLElement => el('span', {}, el('i', { class: `sc-k-${kind}`, text: kind === 'miss' ? '✕' : '', attrs: { 'aria-hidden': 'true' } }), text);
  return el('div', { class: 'sc', attrs: { 'data-shot-chart': '' } }, el('div', { class: 'sc-bar' }, pick, el('span', { class: 'sc-key-row' }, key('make', 'Made'), key('miss', 'Missed'))), body);
}

export const SHOT_CHART_CSS = `
.sc { font-variant-numeric: tabular-nums; }
.sc-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin: 4px 0; }
/* 16px: a smaller select makes a phone zoom the page. */
.sc-who { flex: 1 1 160px; min-width: 0; max-width: 300px; min-height: ${TOUCH_PX}px; padding: 0 8px; border: 1px solid #4a5680; border-radius: 9px; background: #1a2240; color: #fff; font: 600 16px sans-serif; }
.sc-key-row { display: flex; gap: 10px; font-size: 12px; white-space: nowrap; }
.sc-key-row i { display: inline-block; width: 10px; margin-right: 4px; font: 700 12px/10px sans-serif; color: #ff9d8a; }
.sc-key-row .sc-k-make { height: 10px; border-radius: 50%; background: #4fd18b; vertical-align: -1px; }
.sc-body { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px 10px; }
.sc-court { flex: 0 0 auto; display: block; border-radius: 6px; background: #141b33; }
.sc-court > * { fill: none; stroke: #5d6a96; stroke-width: 0.06; }
.sc-court .sc-key { fill: #1c2646; }
.sc-court .sc-hoop { stroke: #ffb347; stroke-width: 0.1; }
.sc-court .sc-make { fill: #4fd18b; stroke: #0b1a12; stroke-width: 0.05; }
.sc-court .sc-miss { stroke: #ff9d8a; stroke-width: 0.13; stroke-linecap: round; }
.sc-zones { flex: 1 1 150px; max-width: 340px; border-collapse: collapse; font-size: 13px; }
.sc-zones th, .sc-zones td { padding: 3px 4px; text-align: right; font-weight: 400; white-space: nowrap; }
.sc-zones th { text-align: left; }
.sc-zones tr + tr > * { border-top: 1px solid rgba(138, 150, 184, 0.35); }
.sc-zones tr:last-child > * { font-weight: 700; }`;

export const shotsTab: CardTab = {
  label: 'Shots',
  draw: (ft, room) => shotChartEl({ marks: shotMarks(ft.events), teams: ft.snap.teams, men: ft.snap.men }, room),
  css: SHOT_CHART_CSS,
};
