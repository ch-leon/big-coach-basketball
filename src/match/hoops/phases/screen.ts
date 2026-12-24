// src/match/hoops/phases/screen.ts — the screen (spec §5.4). A big man comes up and stands in
// the way of the ball handler's man; once he is set, one roll says what the defence does about
// it. The handler comes off it, and the screener rolls to the rim.
import { dist } from '../../core/vec';
import { screenContest, type ScreenChoice } from '../contests';
import { attackDir, distToHoop } from '../court';
import { HOOPS } from '../knobs';
import { send, toward } from '../positions';
import { attack, cover } from '../tactics';
import { attackHoop, catchFlat, emit, markOf, offenceOf, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';

const WORDS: Readonly<Record<ScreenChoice, string>> = {
  over: 'his man fights over it',
  under: 'his man goes under it',
  switch: 'they switch',
  hedge: 'the big man steps out at him',
};

/** The big man who would screen for `h`: the nearer of the two in the half court with him. */
function screenerFor(st: HoopsState, h: HoopsPlayer): HoopsPlayer | null {
  const bigs = offenceOf(st).filter((p) => p.id !== h.id && p.slot >= HOOPS.screen.bigs);
  return bigs.length ? bigs.reduce((a, b) => (dist(b.body.pos, h.body.pos) < dist(a.body.pos, h.body.pos) ? b : a)) : null;
}

/** How much the handler wants a screen now. None once this set has had one, or without the time to use it. */
export function wantsScreen(st: HoopsState, h: HoopsPlayer): number {
  const ph = st.phase;
  const s = HOOPS.screen;
  if (ph.kind !== 'half-court' || ph.screen || ph.cut || st.swap) return 0;
  if (Math.min(st.clock.shot, st.clock.game) < ticks(s.by + s.leaves) || distToHoop(h.body.pos, attackDir(st.offence)) < s.from) return 0;
  return Math.max(0, s.weight * attack(st).screen);
}

/** `who` sets it; left out, the nearer big man does. */
export function callScreen(st: HoopsState, h: HoopsPlayer, who?: HoopsPlayer): void {
  const ph = st.phase;
  const by = who ?? screenerFor(st, h);
  if (ph.kind !== 'half-court' || !by) return;
  st.phase = { ...ph, screen: { by: by.id, user: h.id, start: st.tick, choice: null, until: 0 }, nextLook: st.tick + ticks(HOOPS.screen.by) + 1 };
}

/**
 * One tick of the screen, after everyone has his place. Before it is set the screener is on his way;
 * after it, a man going under or stepping out does that until his time is up. Returns the choice on
 * the tick it is used.
 */
export function stepScreen(st: HoopsState, h: HoopsPlayer): ScreenChoice | null {
  const ph = st.phase;
  if (ph.kind !== 'half-court' || !ph.screen) return null;
  const s = HOOPS.screen;
  const sc = ph.screen;
  const by = st.players[sc.by]!;
  const hoop = attackHoop(st);
  if (sc.choice !== null) {
    if (st.tick >= sc.until || h.id !== sc.user) return null;
    if (sc.choice === 'under') send(markOf(st, h), toward(h.body.pos, hoop, s.underM), HOOPS.move.guard, 'guard');
    else if (sc.choice === 'hedge') send(markOf(st, by), toward(h.body.pos, markOf(st, by).body.pos, s.hedgeM), HOOPS.move.guard, 'help');
    return null;
  }
  const d = markOf(st, h);
  const spot = toward(d.body.pos, by.body.pos, s.stand);
  send(by, spot, s.pace, 'screen');
  if (dist(by.body.pos, spot) > s.near && st.tick - sc.start < ticks(s.by)) return null;

  const choice = screenContest(st.rng.next(), { shooting: h.sheet.stats.shooting, iq: d.sheet.stats.iq }, cover(st));
  emit(st, 'screen', by.side, `${tag(by)} screens for ${tag(h)}, ${WORDS[choice]}`, { player: by.id, to: h.id, detail: choice });
  const big = markOf(st, by);
  const lasts = choice === 'under' ? s.underFor : choice === 'hedge' ? s.hedgeFor : 0;
  if (choice === 'switch') st.swap = [d.slot, big.slot];
  // The screener rolls. With his man out at the ball he is alone; otherwise he may be a step ahead.
  else if (choice !== 'hedge' && st.rng.next() * 100 < s.rollOpen) catchFlat(st, big, HOOPS.cut.lag);
  st.phase = { ...ph, screen: { ...sc, choice, until: st.tick + ticks(lasts) }, cut: { id: by.id, there: null }, nextLook: st.tick + ticks(s.look) };
  return choice;
}
