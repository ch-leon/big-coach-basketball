// src/match/hoops/view/flowChart.ts — the lead through the match, a tab on the full-time
// card: home's lead above the line, away's below, a mark at each quarter, the biggest run
// shaded and the last lead change ringed. What it says and where each thing goes are pure;
// only `draw` touches the page.
import { el } from '../../../ui/dom';
import { periodName } from '../clock';
import type { Side } from '../court';
import { ahead, matchFlow, type FlowPoint, type MatchFlow } from '../flow';
import { HOOPS } from '../knobs';
import type { CardTab, Room } from './cardTab';
import { SIDE_CSS, SIDE_EDGE } from './scoreboard';

// ── The words ────────────────────────────────────────────────────────────────

type Names = Readonly<Record<Side, string>>;

/** `Q3`, or `OT` past the last quarter. */
const period = (n: number): string => periodName(HOOPS.match, n);

/** `Red 24–23`: the side ahead first, or `24–24, level`. */
export function standing(p: FlowPoint, names: Names): string {
  const side = ahead(p);
  const { home, away } = p.score;
  return side ? `${names[side]} ${Math.max(home, away)}–${Math.min(home, away)}` : `${home}–${away}, level`;
}

/** What the chart shows, in words: a label and a line for each. */
export function flowFacts(f: MatchFlow, names: Names): [string, string][] {
  const run = f.biggestRun;
  const turn = f.leadChanges[f.leadChanges.length - 1];
  const spell = (r: NonNullable<typeof run>): string => (r.from.quarter === r.to.quarter ? period(r.from.quarter) : `${period(r.from.quarter)} to ${period(r.to.quarter)}`);
  const lead = (k: Side): string => `${names[k]} ${Math.abs(f.biggestLead[k]?.lead ?? 0)}`;
  return [
    ['Biggest run', run ? `${names[run.side]}, ${run.points} in a row, ${spell(run)}` : 'none'],
    ['Last lead change', turn ? `${period(turn.quarter)}, ${standing(turn, names)}` : 'none'],
    ['Lead changes', `${f.leadChanges.length}, and level ${f.level.length} ${f.level.length === 1 ? 'time' : 'times'}`],
    ['Biggest lead', `${lead('home')}, ${lead('away')}`],
  ];
}

// ── The geometry ─────────────────────────────────────────────────────────────

/** Room for the numbers down the left and the quarters along the foot, px. */
const LEFT = 22;
const FOOT = 16;
const TOP = 6;
const RIGHT = 6;

export interface FlowPlot {
  w: number;
  h: number;
  x: (at: number) => number;
  y: (lead: number) => number;
  /** The leads with a line across: 0 and even steps each way. */
  ticks: number[];
}

/** The step between lines: the smallest of these that needs no more than five of them. */
const STEPS = [2, 5, 10, 20, 50];

export function flowPlot(f: MatchFlow, room: Room): FlowPlot {
  const up = Math.max(2, ...f.points.map((p) => p.lead));
  const down = Math.min(-2, ...f.points.map((p) => p.lead));
  const step = STEPS.find((s) => (up - down) / s <= 5) ?? 100;
  const { w, h } = room;
  const ticks: number[] = [];
  for (let v = Math.ceil(down / step) * step; v <= up; v += step) ticks.push(v || 0);
  return {
    w,
    h,
    ticks,
    x: (at) => LEFT + (at / Math.max(1, f.quarters)) * (w - LEFT - RIGHT),
    y: (lead) => TOP + ((up - lead) / (up - down)) * (h - TOP - FOOT),
  };
}

/** The lead as steps: it holds until the next score. From 0–0 to the end of the match. */
export function leadPath(f: MatchFlow, p: FlowPlot): string {
  const n = (v: number): string => v.toFixed(1);
  let d = `M${n(p.x(0))} ${n(p.y(0))}`;
  for (const s of f.points) d += `H${n(p.x(s.at))}V${n(p.y(s.lead))}`;
  return `${d}H${n(p.x(f.quarters))}`;
}

/** The last score at or before a place along the match; null before the first. */
export function scoreAt(f: MatchFlow, at: number): FlowPoint | null {
  let found: FlowPoint | null = null;
  for (const p of f.points) if (p.at <= at) found = p;
  return found;
}

// ── The drawing ──────────────────────────────────────────────────────────────

/** What the lines of words and the reading over the chart take of the room, px; the chart gets the rest. */
const WORDS_PX = 96;
const CHART_MIN = 110;
const CHART_MAX = 200;

function svg(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

function draw(f: MatchFlow, names: Names, room: Room): HTMLElement {
  const p = flowPlot(f, { w: room.w, h: Math.max(CHART_MIN, Math.min(CHART_MAX, room.h - WORDS_PX)) });
  const facts = flowFacts(f, names);
  const [left, right, zero, foot] = [p.x(0), p.x(f.quarters), p.y(0), p.h - FOOT];
  const root = svg('svg', { class: 'hf-chart', width: p.w, height: p.h, viewBox: `0 0 ${p.w} ${p.h}`, role: 'img', 'aria-label': `The lead through the match. ${facts.map(([k, v]) => `${k}: ${v}`).join('. ')}.` });
  const run = f.biggestRun;
  if (run) {
    const from = p.x(run.from.at);
    root.append(svg('rect', { class: 'hf-run', x: from - 1, y: TOP, width: Math.max(4, p.x(run.to.at) - from + 2), height: foot - TOP }));
  }
  for (const v of p.ticks) {
    root.append(svg('line', { class: v ? 'hf-grid' : 'hf-zero', x1: left, x2: right, y1: p.y(v), y2: p.y(v) }));
    root.append(svg('text', { x: left - 4, y: p.y(v) + 4, 'text-anchor': 'end' }, String(Math.abs(v))));
  }
  for (let q = 0; q < f.quarters; q++) {
    if (q) root.append(svg('line', { class: 'hf-quarter', x1: p.x(q), x2: p.x(q), y1: TOP, y2: foot }));
    root.append(svg('text', { x: p.x(q + 0.5), y: p.h - 3, 'text-anchor': 'middle' }, period(q + 1)));
  }
  // The same shape twice, each showing only its own side of the line.
  const line = leadPath(f, p);
  for (const [side, y, h] of [['home', 0, zero], ['away', zero, p.h - zero]] as const) {
    const clip = svg('svg', { x: 0, y, width: p.w, height: Math.max(0, h), viewBox: `0 ${y} ${p.w} ${Math.max(1, h)}` });
    clip.append(svg('path', { class: `hf-${side}`, d: `${line}V${zero}H${left}Z` }));
    root.append(clip);
  }
  root.append(svg('path', { class: 'hf-line', d: line }));
  const turn = f.leadChanges[f.leadChanges.length - 1];
  if (turn) root.append(svg('circle', { class: 'hf-turn', cx: p.x(turn.at), cy: p.y(turn.lead), r: 5 }));
  const hair = svg('line', { class: 'hf-hair', x1: 0, x2: 0, y1: TOP, y2: foot, visibility: 'hidden' });
  root.append(hair);

  // A finger or a mouse on the chart reads the score off it; the key is there until then.
  const key = (cls: string, text: string): HTMLElement => el('span', {}, el('i', { class: cls }), text);
  const reading = el('div', { class: 'hf-reading' }, key('hf-k-home', names.home), key('hf-k-away', names.away), key('hf-k-run', 'Biggest run'), ...(turn ? [key('hf-k-turn', 'Last lead change')] : []));
  const keys = [...reading.childNodes];
  const read = (e: PointerEvent): void => {
    const x = e.clientX - root.getBoundingClientRect().left;
    const at = Math.max(0, Math.min(f.quarters, ((x - left) / (right - left)) * f.quarters));
    const s = scoreAt(f, at);
    for (const k of ['x1', 'x2']) hair.setAttribute(k, String(p.x(at)));
    hair.setAttribute('visibility', 'visible');
    reading.replaceChildren(`${period(Math.min(f.quarters, Math.floor(at) + 1))}: ${s ? standing(s, names) : '0–0, level'}`);
  };
  const done = (): void => {
    hair.setAttribute('visibility', 'hidden');
    reading.replaceChildren(...keys);
  };
  root.addEventListener('pointerdown', read as EventListener);
  root.addEventListener('pointermove', read as EventListener);
  for (const type of ['pointerleave', 'pointercancel']) root.addEventListener(type, done);
  return el('div', {}, reading, root as unknown as HTMLElement, el('table', { class: 'hf-facts' }, ...facts.map(([k, v]) => el('tr', {}, el('th', { text: k, attrs: { scope: 'row' } }), el('td', { text: v })))));
}

export const flowTab: CardTab = {
  label: 'Flow',
  draw: (ft, room) => draw(matchFlow(ft.events), ft.snap.teams, room),
  css: `
.hf-reading { display: flex; gap: 0 10px; height: 18px; white-space: nowrap; font-size: 12px; line-height: 18px; color: #c9d1ea; }
/* One line at any width: a long team name is cut before the run or the lead change is. */
.hf-reading span { flex: 0 0 auto; }
.hf-reading span:nth-child(-n + 2) { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.hf-reading i { display: inline-block; box-sizing: border-box; width: 10px; height: 10px; margin-right: 4px; border-radius: 2px; vertical-align: -1px; }
.hf-k-home { background: ${SIDE_CSS.home}; }
.hf-k-away { background: ${SIDE_CSS.away}; }
.hf-k-home, .hf-k-away { border: 1px solid ${SIDE_EDGE}; }
.hf-k-run { background: rgba(255, 225, 77, 0.35); }
.hf-reading .hf-k-turn { border: 2px solid #ffe14d; border-radius: 50%; }
.hf-chart { display: block; touch-action: pan-y; }
.hf-chart text { fill: #aab4d0; font-size: 12px; }
.hf-grid { stroke: #26304f; }
.hf-zero { stroke: #8a96b8; }
.hf-quarter { stroke: #4a5680; stroke-dasharray: 2 3; }
.hf-run { fill: #ffe14d; fill-opacity: 0.22; }
.hf-home { fill: ${SIDE_CSS.home}; }
.hf-away { fill: ${SIDE_CSS.away}; }
.hf-line { fill: none; stroke: #fff; stroke-width: 1.5; stroke-linejoin: round; }
.hf-turn { fill: #0d1222; stroke: #ffe14d; stroke-width: 2.5; }
.hf-hair { stroke: #fff; }
.hf-facts { width: 100%; border-collapse: collapse; }
.hf-facts th, .hf-facts td { padding: 0 4px; border-top: 1px solid #26304f; text-align: left; font-weight: 400; }
.hf-facts th { color: #aab4d0; white-space: nowrap; }`,
};
