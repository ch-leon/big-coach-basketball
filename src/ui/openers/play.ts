// src/ui/openers/play.ts — runs one match opener on a canvas: the cards up to the riff, a hold there for as long
// as the ground needs, then the burst over the live pitch. MatchScene decides when the sides run out (`open`).
import type { TeamSheet } from '../../sim/events';
import { cardAt, type IntroCard, type Opener } from './beats';
import { openCast, type Side } from './cast';
import { clash } from './clash';
import { night } from './night';
import { FIREWORKS_S } from './pixels';
import { shed } from './shed';
import type { Frame, Look, Show } from './show';
import { Stage } from './stage';

const LOOKS: Record<Opener, Look> = { shed, night, clash };
/** Held on this much before the riff while the ground is still being painted. */
const HOLD_S = 0.02;

/** The phone check holds the cards at a second to read them, however slow the machine: `window.nrlOpenerAt`. Nothing in the game sets it. */
export const heldAt = (): number | undefined => (window as { nrlOpenerAt?: number }).nrlOpenerAt;

export interface OpenerRun {
  /** The sides are running out: break into the live pitch, and take the canvas down after it. */
  open(): void;
  close(): void;
}

export interface OpenerOptions {
  look: Opener;
  show: Show;
  sheets: Record<Side, TeamSheet>;
  /** Each key man's roster id. */
  keyMen: Record<Side, string> | null;
  /** Is the ground painted behind the cards? */
  ground: () => boolean;
  onCard: (card: IntroCard) => void;
  /** The riff is due. Called once, unless `open` comes first. */
  onDue: () => void;
  /** The burst is over. */
  onOver: () => void;
}

/** One frame at `t` seconds, `u` seconds after the riff once the sides are out. */
export function drawOpener(look: Opener, f: Frame, u: number | null, last: HTMLCanvasElement | null): void {
  if (u === null || !last) LOOKS[look].cards(f);
  else LOOKS[look].burst(f, u, last);
}

/** Throws where a canvas can't be had: the caller shows the still cards. */
export function playOpener(root: HTMLElement, o: OpenerOptions): OpenerRun {
  const canvas = document.createElement('canvas');
  canvas.className = 'nrl-intro-stage'; canvas.setAttribute('aria-hidden', 'true');
  const css = getComputedStyle(document.documentElement);
  const font = (name: string, fallback: string): string => css.getPropertyValue(name).trim() || fallback;
  const stage = new Stage(canvas, { display: font('--nrl-f-display', 'sans-serif'), label: font('--nrl-f-label', 'sans-serif'), body: font('--nrl-f-body', 'sans-serif') });
  root.prepend(canvas);
  const cast = openCast(o.look, o.sheets, o.keyMen, o.show.beats.keys > o.show.beats.men);
  const { go } = o.show.beats; let began = performance.now();
  let opened: number | null = null; let last: HTMLCanvasElement | null = null;
  let due = false; let over = false; let card: IntroCard | null = null; let raf = 0;
  const fit = (): void => {
    const box = root.getBoundingClientRect(); const pad = getComputedStyle(root);
    if (box.width && box.height) stage.fit(box.width, box.height, Math.min(3, window.devicePixelRatio || 1), { left: parseFloat(pad.paddingLeft) || 0, right: parseFloat(pad.paddingRight) || 0 });
  };
  const close = (): void => {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    cast.close();
    canvas.remove();
    canvas.width = canvas.height = 0; // Safari keeps a canvas's memory until it is told
  };
  /** A frame went wrong: give up the canvas, but never the match. */
  const fail = (err: unknown): void => {
    console.warn('match opener', err);
    close();
    if (opened !== null) o.onOver();
    else if (!due) { due = true; o.onDue(); }
  };
  const frame = (): void => { try { draw(); } catch (err) { fail(err); } };
  const draw = (): void => {
    if (over) return;
    fit();
    const now = performance.now(); const held = heldAt();
    if (held !== undefined) began = now - held * 1000;
    const gone = (now - began) / 1000;
    if (opened !== null) {
      const u = (now - opened) / 1000;
      if (u > FIREWORKS_S) { close(); o.onOver(); return; }
      drawOpener(o.look, { s: stage, show: o.show, cast, t: go + u, ground: true }, u, last);
    } else {
      const t = Math.min(gone, go - HOLD_S); const up = cardAt(o.show.kind, o.show.beats, t);
      if (up !== card) o.onCard(card = up);
      drawOpener(o.look, { s: stage, show: o.show, cast, t, ground: o.ground() }, null, null);
      if (gone >= go && !due) { due = true; o.onDue(); }
    }
    if (!over) raf = requestAnimationFrame(frame);
  };
  // For the phone check: the words in the last frame.
  (canvas as HTMLCanvasElement & { nrlSaid?: () => unknown }).nrlSaid = () => stage.said;
  try { draw(); } catch (err) { close(); throw err; } // the still cards can still go up
  return {
    open: () => {
      if (over) { o.onOver(); return; }
      if (opened !== null) return;
      last = document.createElement('canvas'); last.width = canvas.width; last.height = canvas.height;
      last.getContext('2d')?.drawImage(canvas, 0, 0);
      opened = performance.now();
    },
    close,
  };
}
